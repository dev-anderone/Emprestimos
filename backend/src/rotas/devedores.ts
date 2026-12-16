import { Router } from 'express';
import { z } from 'zod';
import { auditar } from '../auditoria.js';
import { exigir, tem } from '../auth.js';
import { prisma } from '../db.js';
import { listarCalculados } from '../servicos/emprestimos.js';
import { HttpError, notFound, num } from '../util.js';

export const devedoresRouter = Router();

const opt = z.string().trim().nullable().optional().transform((v) => (v ? v : null));

// ---------- Grupos ----------

const zGrupo = z.object({
  nome: z.string().trim().min(2),
  tipo: z.enum(['EMPRESA', 'ASSOCIACAO', 'MERCADO', 'FAMILIA', 'OUTRO']),
  contacto: opt,
  telefone: opt,
});

/** Totais por grupo: emprestado, saldo em dívida, em atraso, nº devedores. */
devedoresRouter.get('/grupos', exigir('CONSULTAR'), async (req, res) => {
  const grupos = await prisma.grupo.findMany({
    where: { empresaId: req.ctx.empresaId },
    orderBy: { nome: 'asc' },
    include: { _count: { select: { devedores: true } }, criadoPor: { select: { nome: true } } },
  });
  const emps = await listarCalculados(req.ctx.empresaId, { estado: { not: 'CANCELADA' } });
  res.json(
    grupos.map((g) => {
      const doGrupo = emps.filter((e) => e.raw.devedor.grupo?.id === g.id);
      return {
        id: g.id,
        nome: g.nome,
        tipo: g.tipo,
        contacto: g.contacto,
        telefone: g.telefone,
        criadoPor: g.criadoPor.nome,
        criadoEm: g.criadoEm,
        devedores: g._count.devedores,
        totalEmprestado: doGrupo.reduce((s, e) => s + e.resumo.capital, 0),
        saldo: doGrupo.filter((e) => e.r.estado !== 'INCOBRAVEL').reduce((s, e) => s + e.resumo.saldo, 0),
        emAtraso: doGrupo.filter((e) => e.r.estado === 'EM_ATRASO').reduce((s, e) => s + e.resumo.saldo, 0),
      };
    }),
  );
});

devedoresRouter.post('/grupos', exigir('GRUPOS_GERIR'), async (req, res) => {
  const d = zGrupo.parse(req.body);
  const g = await prisma.grupo.create({ data: { ...d, empresaId: req.ctx.empresaId, criadoPorId: req.ctx.userId } });
  await auditar(req, { accao: 'CRIAR', entidade: 'Grupo', entidadeId: g.id, depois: d });
  res.status(201).json(g);
});

devedoresRouter.put('/grupos/:id', exigir('GRUPOS_GERIR'), async (req, res) => {
  const d = zGrupo.parse(req.body);
  const g = await prisma.grupo.findFirst({ where: { id: String(req.params.id), empresaId: req.ctx.empresaId } });
  if (!g) throw notFound('Grupo');
  const novo = await prisma.grupo.update({ where: { id: g.id }, data: d });
  await auditar(req, { accao: 'ALTERAR', entidade: 'Grupo', entidadeId: g.id, antes: g, depois: novo });
  res.json(novo);
});

// ---------- Devedores ----------

const zDevedor = z.object({
  nomeCompleto: z.string().trim().min(2),
  documentoIdentificacao: opt,
  telefone: opt,
  email: z.string().trim().email().nullable().optional().or(z.literal('')).transform((v) => (v ? v : null)),
  morada: opt,
  observacoes: opt,
  grupoId: opt,
  taxaJuroIndividual: z.number().min(0).max(1000).nullable().optional(),
  lembretesActivos: z.boolean().optional(),
  /** Confirma o registo mesmo com documento repetido (RF15). */
  confirmarDuplicado: z.boolean().optional(),
});

async function validarGrupo(empresaId: string, grupoId: string | null) {
  if (!grupoId) return;
  const g = await prisma.grupo.findFirst({ where: { id: grupoId, empresaId } });
  if (!g) throw new HttpError(400, 'Grupo inválido.');
}

devedoresRouter.get('/devedores', exigir('CONSULTAR'), async (req, res) => {
  const q = z.object({ busca: z.string().optional(), grupoId: z.string().optional() }).parse(req.query);
  const devs = await prisma.devedor.findMany({
    where: {
      empresaId: req.ctx.empresaId,
      ...(q.grupoId ? { grupoId: q.grupoId === 'sem' ? null : q.grupoId } : {}),
      ...(q.busca
        ? {
            OR: [
              { nomeCompleto: { contains: q.busca, mode: 'insensitive' } },
              { documentoIdentificacao: { contains: q.busca, mode: 'insensitive' } },
              { telefone: { contains: q.busca } },
            ],
          }
        : {}),
    },
    include: { grupo: { select: { id: true, nome: true } }, criadoPor: { select: { nome: true } } },
    orderBy: { nomeCompleto: 'asc' },
  });
  const emps = await listarCalculados(req.ctx.empresaId, { devedorId: { in: devs.map((d) => d.id) }, estado: { not: 'CANCELADA' } });
  res.json(
    devs.map((d) => {
      const seus = emps.filter((e) => e.raw.devedorId === d.id);
      const abertos = seus.filter((e) => !['LIQUIDADA', 'INCOBRAVEL', 'CANCELADA'].includes(e.r.estado));
      return {
        id: d.id,
        nomeCompleto: d.nomeCompleto,
        documentoIdentificacao: d.documentoIdentificacao,
        telefone: d.telefone,
        email: d.email,
        grupo: d.grupo,
        criadoPor: d.criadoPor.nome,
        criadoEm: d.criadoEm,
        emprestimosAbertos: abertos.length,
        // Dos empréstimos em aberto: o que devia devolver no prazo, as multas e o que já pagou.
        deviaPagar: abertos.reduce((s, e) => s + e.resumo.totalNoPrazo, 0),
        multas: abertos.reduce((s, e) => s + e.resumo.multa, 0),
        pago: abertos.reduce((s, e) => s + e.resumo.pago, 0),
        saldo: abertos.reduce((s, e) => s + e.resumo.saldo, 0),
        emAtraso: abertos.some((e) => e.r.estado === 'EM_ATRASO'),
        maxDiasAtraso: Math.max(0, ...abertos.map((e) => e.r.diasAtraso)),
      };
    }),
  );
});

/** Ficha do devedor: dados, empréstimos calculados, pagamentos e totais (RF14). */
devedoresRouter.get('/devedores/:id', exigir('CONSULTAR'), async (req, res) => {
  const d = await prisma.devedor.findFirst({
    where: { id: String(req.params.id), empresaId: req.ctx.empresaId },
    include: { grupo: { select: { id: true, nome: true } }, criadoPor: { select: { nome: true } } },
  });
  if (!d) throw notFound('Devedor');
  const emps = await listarCalculados(req.ctx.empresaId, { devedorId: d.id });
  emps.sort((a, b) => +b.raw.dataEmprestimo - +a.raw.dataEmprestimo);
  const contam = emps.filter((e) => e.r.estado !== 'CANCELADA');
  const abertos = contam.filter((e) => !['LIQUIDADA', 'INCOBRAVEL'].includes(e.r.estado));
  res.json({
    ...d,
    taxaJuroIndividual: num(d.taxaJuroIndividual),
    criadoPor: d.criadoPor.nome,
    emprestimos: emps.map((e) => e.resumo),
    totais: {
      emprestado: contam.reduce((s, e) => s + e.resumo.capital, 0),
      juros: contam.reduce((s, e) => s + e.resumo.juros, 0),
      multas: contam.reduce((s, e) => s + e.resumo.multa, 0),
      pago: contam.reduce((s, e) => s + e.resumo.pago, 0),
      saldo: abertos.reduce((s, e) => s + e.resumo.saldo, 0),
    },
  });
});

devedoresRouter.post('/devedores', exigir('DEVEDORES_GERIR'), async (req, res) => {
  const d = zDevedor.parse(req.body);
  if (d.taxaJuroIndividual != null && !tem(req, 'TAXA_INDIVIDUAL')) {
    throw new HttpError(403, 'Não tem permissão para definir taxa de juro individual.');
  }
  await validarGrupo(req.ctx.empresaId, d.grupoId);
  if (d.documentoIdentificacao && !d.confirmarDuplicado) {
    const existente = await prisma.devedor.findFirst({
      where: { empresaId: req.ctx.empresaId, documentoIdentificacao: { equals: d.documentoIdentificacao, mode: 'insensitive' } },
      select: { id: true, nomeCompleto: true },
    });
    if (existente) {
      throw new HttpError(409, `Já existe um devedor com este documento: ${existente.nomeCompleto}.`, { duplicado: existente });
    }
  }
  const { confirmarDuplicado: _c, ...dados } = d;
  const dev = await prisma.devedor.create({ data: { ...dados, empresaId: req.ctx.empresaId, criadoPorId: req.ctx.userId } });
  await auditar(req, { accao: 'CRIAR', entidade: 'Devedor', entidadeId: dev.id, depois: dados });
  res.status(201).json({ id: dev.id });
});

devedoresRouter.put('/devedores/:id', exigir('DEVEDORES_GERIR'), async (req, res) => {
  const d = zDevedor.parse(req.body);
  const antes = await prisma.devedor.findFirst({ where: { id: String(req.params.id), empresaId: req.ctx.empresaId } });
  if (!antes) throw notFound('Devedor');
  const taxaMudou = d.taxaJuroIndividual !== undefined && d.taxaJuroIndividual !== num(antes.taxaJuroIndividual);
  if (d.documentoIdentificacao && !d.confirmarDuplicado) {
    const outro = await prisma.devedor.findFirst({
      where: { empresaId: req.ctx.empresaId, id: { not: antes.id }, documentoIdentificacao: { equals: d.documentoIdentificacao, mode: 'insensitive' } },
      select: { id: true, nomeCompleto: true },
    });
    if (outro) throw new HttpError(409, `Já existe um devedor com este documento: ${outro.nomeCompleto}.`, { duplicado: outro });
  }
  if (taxaMudou && !tem(req, 'TAXA_INDIVIDUAL')) throw new HttpError(403, 'Não tem permissão para alterar a taxa de juro individual.');
  await validarGrupo(req.ctx.empresaId, d.grupoId);
  const { confirmarDuplicado: _c, ...dados } = d;
  const depois = await prisma.devedor.update({ where: { id: antes.id }, data: dados });
  await auditar(req, { accao: 'ALTERAR', entidade: 'Devedor', entidadeId: antes.id, antes, depois });
  res.json({ ok: true });
});
