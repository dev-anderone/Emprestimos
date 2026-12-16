import { Router } from 'express';
import { z } from 'zod';
import { auditar } from '../auditoria.js';
import { exigir } from '../auth.js';
import { prisma } from '../db.js';
import { processarLembretes } from '../servicos/lembretes.js';
import { notFound } from '../util.js';

export const lembretesRouter = Router();

const zModelo = z.object({
  nome: z.string().trim().min(2),
  gatilho: z.enum(['ANTES_VENCIMENTO', 'NO_VENCIMENTO', 'ENTRADA_ATRASO']),
  diasAntes: z.number().int().min(1).max(60),
  horaEnvio: z.number().int().min(0).max(23),
  assunto: z.string().trim().min(3),
  corpo: z.string().trim().min(10),
  copiaColaborador: z.boolean(),
  activo: z.boolean(),
});

lembretesRouter.get('/lembretes/modelos', exigir('CONSULTAR'), async (req, res) => {
  res.json(await prisma.modeloLembrete.findMany({ where: { empresaId: req.ctx.empresaId }, orderBy: { criadoEm: 'asc' } }));
});

lembretesRouter.post('/lembretes/modelos', exigir('LEMBRETES_CONFIG'), async (req, res) => {
  const d = zModelo.parse(req.body);
  const m = await prisma.modeloLembrete.create({ data: { ...d, empresaId: req.ctx.empresaId } });
  await auditar(req, { accao: 'CRIAR', entidade: 'ModeloLembrete', entidadeId: m.id, depois: d });
  res.status(201).json(m);
});

lembretesRouter.put('/lembretes/modelos/:id', exigir('LEMBRETES_CONFIG'), async (req, res) => {
  const d = zModelo.parse(req.body);
  const antes = await prisma.modeloLembrete.findFirst({ where: { id: String(req.params.id), empresaId: req.ctx.empresaId } });
  if (!antes) throw notFound('Modelo');
  const m = await prisma.modeloLembrete.update({ where: { id: antes.id }, data: d });
  await auditar(req, { accao: 'ALTERAR', entidade: 'ModeloLembrete', entidadeId: m.id, antes, depois: m });
  res.json(m);
});

lembretesRouter.delete('/lembretes/modelos/:id', exigir('LEMBRETES_CONFIG'), async (req, res) => {
  const m = await prisma.modeloLembrete.findFirst({ where: { id: String(req.params.id), empresaId: req.ctx.empresaId } });
  if (!m) throw notFound('Modelo');
  // Mantém o histórico: desactiva em vez de apagar se já houve envios.
  const usados = await prisma.notificacao.count({ where: { modeloId: m.id } });
  if (usados) await prisma.modeloLembrete.update({ where: { id: m.id }, data: { activo: false } });
  else await prisma.modeloLembrete.delete({ where: { id: m.id } });
  await auditar(req, { accao: usados ? 'DESACTIVAR' : 'APAGAR', entidade: 'ModeloLembrete', entidadeId: m.id, antes: m });
  res.json({ ok: true, desactivado: !!usados });
});

lembretesRouter.get('/lembretes/historico', exigir('CONSULTAR'), async (req, res) => {
  const { pagina } = z.object({ pagina: z.coerce.number().int().min(1).default(1) }).parse(req.query);
  const where = { empresaId: req.ctx.empresaId };
  const [total, registos] = await Promise.all([
    prisma.notificacao.count({ where }),
    prisma.notificacao.findMany({
      where,
      orderBy: { enviadoEm: 'desc' },
      skip: (pagina - 1) * 50,
      take: 50,
      include: { modelo: { select: { nome: true } }, emprestimo: { select: { id: true, devedor: { select: { id: true, nomeCompleto: true } } } } },
    }),
  ]);
  res.json({ total, pagina, paginas: Math.ceil(total / 50), registos });
});

/** Executa já os lembretes devidos desta empresa (sem esperar pela hora). */
lembretesRouter.post('/lembretes/executar', exigir('LEMBRETES_CONFIG'), async (req, res) => {
  const r = await processarLembretes(req.ctx.empresaId, { ignorarHora: true });
  await auditar(req, { accao: 'EXECUTAR_LEMBRETES', entidade: 'ModeloLembrete', detalhe: `${r.enviados} envio(s)` });
  res.json(r);
});
