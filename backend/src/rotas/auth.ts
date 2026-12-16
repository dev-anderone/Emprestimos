import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { z } from 'zod';
import { auditar } from '../auditoria.js';
import { autenticar, COOKIE, emitirToken } from '../auth.js';
import { prisma } from '../db.js';
import { HttpError } from '../util.js';

export const authRouter = Router();

// Limite simples de tentativas por IP+email (protecção contra força bruta).
const tentativas = new Map<string, { n: number; ate: number }>();

authRouter.post('/login', async (req, res) => {
  const { email, senha } = z.object({ email: z.string().email(), senha: z.string().min(1) }).parse(req.body);
  const chave = `${req.ip}|${email.toLowerCase()}`;
  const t = tentativas.get(chave);
  if (t && t.n >= 5 && t.ate > Date.now()) throw new HttpError(429, 'Demasiadas tentativas. Aguarde 10 minutos.');

  const u = await prisma.utilizador.findUnique({ where: { email: email.toLowerCase().trim() }, include: { empresa: true } });
  const ok = u && (await bcrypt.compare(senha, u.senhaHash));
  if (!u || !ok) {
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

authRouter.post('/logout', (_req, res) => {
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
  await prisma.utilizador.update({ where: { id: u.id }, data: { senhaHash: await bcrypt.hash(nova, 10) } });
  await auditar(req, { accao: 'ALTERAR_SENHA', entidade: 'Utilizador', entidadeId: u.id });
  res.json({ ok: true });
});
