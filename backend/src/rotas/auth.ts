import bcrypt from 'bcryptjs';
import { createHash, randomBytes } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { auditar } from '../auditoria.js';
import { autenticar, COOKIE, emitirToken, lerToken, novoInicioDeSessoes } from '../auth.js';
import { config } from '../config.js';
import { prisma } from '../db.js';
import { enviarEmail } from '../servicos/lembretes.js';
import { HttpError } from '../util.js';

export const authRouter = Router();

// Limite simples de tentativas por IP+email (protecção contra força bruta).
const tentativas = new Map<string, { n: number; ate: number }>();
// Comparado quando o email não existe, para a resposta demorar o mesmo.
const HASH_FALSO = bcrypt.hashSync('sgcd-sem-utilizador', 10);

authRouter.post('/login', async (req, res) => {
  const { email, senha } = z.object({ email: z.string().email(), senha: z.string().min(1) }).parse(req.body);
  const chave = `${req.ip}|${email.toLowerCase()}`;
  const t = tentativas.get(chave);
  if (t && t.n >= 5 && t.ate > Date.now()) throw new HttpError(429, 'Demasiadas tentativas. Aguarde 10 minutos.');

  const u = await prisma.utilizador.findUnique({ where: { email: email.toLowerCase().trim() }, include: { empresa: true } });
  const ok = (await bcrypt.compare(senha, u?.senhaHash ?? HASH_FALSO)) && !!u;
  if (!u || !ok) {
    // O mapa não cresce sem limite: de vez em quando deitam-se fora os bloqueios já vencidos.
    if (tentativas.size > 5000) for (const [k, v] of tentativas) if (v.ate <= Date.now()) tentativas.delete(k);
    const n = (t && t.ate > Date.now() ? t.n : 0) + 1;
    tentativas.set(chave, { n, ate: Date.now() + 10 * 60_000 });
    throw new HttpError(401, 'Email ou palavra-passe incorrectos.');
  }
  if (!u.activo) throw new HttpError(403, 'Este acesso foi desactivado.');
  if (!u.superAdmin && u.empresa?.estado !== 'ACTIVA') throw new HttpError(403, 'A sua empresa está suspensa.');
  tentativas.delete(chave);

  await prisma.utilizador.update({ where: { id: u.id }, data: { ultimoAcesso: new Date() } });
  await auditar(null, { accao: 'ENTRADA', entidade: 'Utilizador', entidadeId: u.id, empresaId: u.empresaId, utilizadorId: u.id });
  emitirToken(res, u.id);
  res.json({ ok: true });
});

authRouter.post('/logout', async (req, res) => {
  // Terminar sessão invalida o token no servidor (em todos os dispositivos deste utilizador).
  const t = lerToken(req);
  if (t) await prisma.utilizador.updateMany({ where: { id: t.uid }, data: { sessoesDesde: novoInicioDeSessoes() } });
  res.clearCookie(COOKIE);
  res.json({ ok: true });
});

authRouter.get('/me', autenticar, async (req, res) => {
  const empresa = req.ctx.empresaId
    ? await prisma.empresa.findUnique({ where: { id: req.ctx.empresaId }, select: { id: true, nome: true, moeda: true } })
    : null;
  res.json({
    utilizador: { id: req.ctx.userId, nome: req.ctx.nome, email: req.ctx.email, superAdmin: req.ctx.superAdmin, perfil: req.ctx.perfil },
    permissoes: [...req.ctx.permissoes],
    empresa,
  });
});

authRouter.post('/senha', autenticar, async (req, res) => {
  const { actual, nova } = z.object({ actual: z.string(), nova: z.string().min(8, 'mínimo 8 caracteres') }).parse(req.body);
  const u = await prisma.utilizador.findUniqueOrThrow({ where: { id: req.ctx.userId } });
  if (!(await bcrypt.compare(actual, u.senhaHash))) throw new HttpError(400, 'A palavra-passe actual está incorrecta.');
  // As outras sessões abertas deixam de valer; esta recebe um token novo.
  await prisma.utilizador.update({ where: { id: u.id }, data: { senhaHash: await bcrypt.hash(nova, 10), sessoesDesde: novoInicioDeSessoes() } });
  emitirToken(res, u.id);
  await auditar(req, { accao: 'ALTERAR_SENHA', entidade: 'Utilizador', entidadeId: u.id });
  res.json({ ok: true });
});

const resumo = (codigo: string) => createHash('sha256').update(codigo).digest('hex');
// Pedidos de nova palavra-passe por IP: no máximo 5 por hora.
const pedidos = new Map<string, { n: number; ate: number }>();

/** Qualquer utilizador pede uma palavra-passe nova: recebe por email uma ligação que vale 1 hora. */
authRouter.post('/recuperar', async (req, res) => {
  const { email } = z.object({ email: z.string().email() }).parse(req.body);
  const ip = req.ip ?? '';
  const p = pedidos.get(ip);
  if (p && p.ate > Date.now() && p.n >= 5) throw new HttpError(429, 'Demasiados pedidos. Tente mais tarde.');
  if (pedidos.size > 5000) for (const [k, v] of pedidos) if (v.ate <= Date.now()) pedidos.delete(k);
  pedidos.set(ip, p && p.ate > Date.now() ? { n: p.n + 1, ate: p.ate } : { n: 1, ate: Date.now() + 3_600_000 });

  const u = await prisma.utilizador.findUnique({ where: { email: email.toLowerCase().trim() } });
  if (u?.activo) {
    const codigo = randomBytes(32).toString('hex');
    await prisma.utilizador.update({ where: { id: u.id }, data: { recuperacaoHash: resumo(codigo), recuperacaoAte: new Date(Date.now() + 3_600_000) } });
    const base = config.isProd ? config.appUrl : `${req.protocol}://${req.get('host')}`;
    const ligacao = `${base}/redefinir?codigo=${codigo}`;
    const estado = await enviarEmail({
      to: u.email,
      subject: 'Nova palavra-passe do SGCD',
      text: `Olá ${u.nome},\n\nPara escolher uma nova palavra-passe abra esta ligação (vale 1 hora):\n${ligacao}\n\nSe não foi você a pedir, ignore este email.`,
    }).catch((e) => {
      console.error('Falha ao enviar o email de recuperação:', (e as Error).message);
      return 'FALHADO' as const;
    });
    // Sem servidor de email (ambiente de testes) a ligação fica no registo da API.
    if (estado === 'SIMULADO' && !config.isProd) console.log(`[recuperação] ${u.email}: ${ligacao}`);
    await auditar(null, { accao: 'PEDIR_SENHA', entidade: 'Utilizador', entidadeId: u.id, empresaId: u.empresaId, utilizadorId: u.id });
  }
  // A resposta é sempre a mesma, para não revelar que emails existem.
  res.json({ ok: true });
});

authRouter.post('/redefinir', async (req, res) => {
  const { codigo, nova } = z.object({ codigo: z.string().min(20), nova: z.string().min(8, 'mínimo 8 caracteres') }).parse(req.body);
  const u = await prisma.utilizador.findFirst({ where: { recuperacaoHash: resumo(codigo), recuperacaoAte: { gt: new Date() }, activo: true } });
  if (!u) throw new HttpError(400, 'Esta ligação já não é válida. Peça uma nova.');
  await prisma.utilizador.update({
    where: { id: u.id },
    data: { senhaHash: await bcrypt.hash(nova, 10), recuperacaoHash: null, recuperacaoAte: null, sessoesDesde: novoInicioDeSessoes() },
  });
  await auditar(null, { accao: 'REDEFINIR_SENHA', entidade: 'Utilizador', entidadeId: u.id, empresaId: u.empresaId, utilizadorId: u.id, detalhe: 'Pelo próprio, por email' });
  res.json({ ok: true });
});
