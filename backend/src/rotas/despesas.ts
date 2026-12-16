import { Router } from 'express';
import { z } from 'zod';
import { auditar } from '../auditoria.js';
import { exigir } from '../auth.js';
import { prisma } from '../db.js';
import { cents, dDate, dStr, notFound, num } from '../util.js';

export const despesasRouter = Router();

const zData = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'data no formato AAAA-MM-DD');
const zDespesa = z.object({
  descricao: z.string().trim().min(2, 'indique a descrição'),
  categoria: z.string().trim().max(60).nullable().optional(),
  valor: z.number().positive('o valor deve ser maior que zero').max(999_999_999_999),
  data: zData,
});

/** Despesas num período (por omissão, todas), mais recentes primeiro. */
despesasRouter.get('/despesas', exigir('CONSULTAR'), async (req, res) => {
  const q = z.object({ de: zData.optional(), ate: zData.optional() }).parse(req.query);
  const lista = await prisma.despesa.findMany({
    where: { empresaId: req.ctx.empresaId, data: { ...(q.de ? { gte: dDate(q.de) } : {}), ...(q.ate ? { lte: dDate(q.ate) } : {}) } },
    include: { criadoPor: { select: { nome: true } } },
    orderBy: [{ data: 'desc' }, { criadoEm: 'desc' }],
  });
  res.json({
    total: lista.reduce((s, d) => s + cents(d.valor), 0) / 100,
    despesas: lista.map((d) => ({ id: d.id, descricao: d.descricao, categoria: d.categoria, valor: num(d.valor)!, data: dStr(d.data), criadoPor: d.criadoPor.nome, criadoEm: d.criadoEm })),
  });
});

despesasRouter.post('/despesas', exigir('DESPESAS_GERIR'), async (req, res) => {
  const d = zDespesa.parse(req.body);
  const criada = await prisma.despesa.create({
    data: { empresaId: req.ctx.empresaId, descricao: d.descricao, categoria: d.categoria || null, valor: d.valor, data: dDate(d.data), criadoPorId: req.ctx.userId },
  });
  await auditar(req, { accao: 'CRIAR', entidade: 'Despesa', entidadeId: criada.id, depois: d });
  res.status(201).json({ id: criada.id });
});

despesasRouter.put('/despesas/:id', exigir('DESPESAS_GERIR'), async (req, res) => {
  const d = zDespesa.parse(req.body);
  const antes = await prisma.despesa.findFirst({ where: { id: String(req.params.id), empresaId: req.ctx.empresaId } });
  if (!antes) throw notFound('Despesa');
  await prisma.despesa.update({ where: { id: antes.id }, data: { descricao: d.descricao, categoria: d.categoria || null, valor: d.valor, data: dDate(d.data) } });
  await auditar(req, { accao: 'ALTERAR', entidade: 'Despesa', entidadeId: antes.id, antes: { descricao: antes.descricao, categoria: antes.categoria, valor: num(antes.valor), data: dStr(antes.data) }, depois: d });
  res.json({ ok: true });
});

despesasRouter.delete('/despesas/:id', exigir('DESPESAS_GERIR'), async (req, res) => {
  const antes = await prisma.despesa.findFirst({ where: { id: String(req.params.id), empresaId: req.ctx.empresaId } });
  if (!antes) throw notFound('Despesa');
  await prisma.despesa.delete({ where: { id: antes.id } });
  await auditar(req, { accao: 'APAGAR', entidade: 'Despesa', entidadeId: antes.id, antes: { descricao: antes.descricao, categoria: antes.categoria, valor: num(antes.valor), data: dStr(antes.data) } });
  res.json({ ok: true });
});
