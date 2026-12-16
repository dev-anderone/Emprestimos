import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { z } from 'zod';
import { auditar } from '../auditoria.js';
import { exigir } from '../auth.js';
import { prisma } from '../db.js';
import { PERMISSOES, TODAS } from '../permissoes.js';
import { capitalDaEmpresa } from '../servicos/emprestimos.js';
import { HttpError, notFound, num } from '../util.js';

export const empresaRouter = Router();

const zTipoMulta = z.enum(['NENHUMA', 'PERCENTAGEM_PERIODO', 'VALOR_FIXO_UNICO', 'PERCENTAGEM_UNICA', 'PERCENTAGEM_MES_DIARIA']);
const zPeriodo = z.enum(['DIA', 'SEMANA', 'MES']);

function empresaJson(e: Awaited<ReturnType<typeof prisma.empresa.findUniqueOrThrow>>) {
  return {
    id: e.id,
    nome: e.nome,
    nuit: e.nuit,
    email: e.email,
    telefone: e.telefone,
    endereco: e.endereco,
    moeda: e.moeda,
    taxaJuroPadrao: num(e.taxaJuroPadrao),
    tipoMultaPadrao: e.tipoMultaPadrao,
    periodoMultaPadrao: e.periodoMultaPadrao,
    valorMultaPadrao: num(e.valorMultaPadrao),
    tectoMultaPct: num(e.tectoMultaPct),
    diasTolerancia: e.diasTolerancia,
    comprovativoObrigatorio: e.comprovativoObrigatorio,
    capitalSocial: num(e.capitalSocial)!,
    estado: e.estado,
  };
}

/** Dados da empresa + situação do capital social (emprestado e disponível). */
async function empresaComCapital(e: Awaited<ReturnType<typeof prisma.empresa.findUniqueOrThrow>>) {
  const c = await capitalDaEmpresa(e.id);
  return { ...empresaJson(e), capitalEmCirculacao: c.emCirculacaoCents / 100, capitalDisponivel: c.disponivelCents / 100 };
}

empresaRouter.get('/empresa', async (req, res) => {
  const e = await prisma.empresa.findUniqueOrThrow({ where: { id: req.ctx.empresaId } });
  res.json(await empresaComCapital(e));
});

empresaRouter.put('/empresa', exigir('EMPRESA_CONFIG'), async (req, res) => {
  const d = z
    .object({
      nome: z.string().min(2),
      nuit: z.string().nullable().optional(),
      email: z.string().nullable().optional(),
      telefone: z.string().nullable().optional(),
      endereco: z.string().nullable().optional(),
      moeda: z.string().min(1).max(5),
      taxaJuroPadrao: z.number().min(0).max(1000),
      tipoMultaPadrao: zTipoMulta,
      periodoMultaPadrao: zPeriodo,
      valorMultaPadrao: z.number().min(0),
      tectoMultaPct: z.number().min(0).nullable(),
      diasTolerancia: z.number().int().min(0).max(365),
      comprovativoObrigatorio: z.boolean(),
      capitalSocial: z.number().min(0).max(999_999_999_999).optional(),
    })
    .parse(req.body);
  const antes = await prisma.empresa.findUniqueOrThrow({ where: { id: req.ctx.empresaId } });
  const depois = await prisma.empresa.update({ where: { id: req.ctx.empresaId }, data: d });
  await auditar(req, { accao: 'ALTERAR', entidade: 'Empresa', entidadeId: antes.id, antes: empresaJson(antes), depois: empresaJson(depois) });
  res.json(await empresaComCapital(depois));
});

// ---------- Permissões e perfis ----------

empresaRouter.get('/permissoes', (_req, res) => {
  res.json(TODAS.map((codigo) => ({ codigo, descricao: PERMISSOES[codigo] })));
});

empresaRouter.get('/perfis', async (req, res) => {
  const perfis = await prisma.perfil.findMany({
    where: { empresaId: req.ctx.empresaId },
    orderBy: { criadoEm: 'asc' },
    include: { _count: { select: { utilizadores: true } } },
  });
  res.json(perfis.map(({ _count, ...p }) => ({ ...p, utilizadores: _count.utilizadores })));
});

const zPerfil = z.object({
  nome: z.string().min(2),
  descricao: z.string().nullable().optional(),
  permissoes: z.array(z.enum(TODAS as [string, ...string[]])),
});

empresaRouter.post('/perfis', exigir('UTILIZADORES_GERIR'), async (req, res) => {
  const d = zPerfil.parse(req.body);
  const p = await prisma.perfil.create({ data: { ...d, empresaId: req.ctx.empresaId } });
  await auditar(req, { accao: 'CRIAR', entidade: 'Perfil', entidadeId: p.id, depois: d });
  res.status(201).json(p);
});

empresaRouter.put('/perfis/:id', exigir('UTILIZADORES_GERIR'), async (req, res) => {
  const d = zPerfil.parse(req.body);
  const p = await prisma.perfil.findFirst({ where: { id: String(req.params.id), empresaId: req.ctx.empresaId } });
  if (!p) throw notFound('Perfil');
  if (p.sistema) throw new HttpError(400, 'O perfil Proprietário não pode ser alterado.');
  const novo = await prisma.perfil.update({ where: { id: p.id }, data: d });
  await auditar(req, { accao: 'ALTERAR', entidade: 'Perfil', entidadeId: p.id, antes: p, depois: novo });
  res.json(novo);
});

empresaRouter.delete('/perfis/:id', exigir('UTILIZADORES_GERIR'), async (req, res) => {
  const p = await prisma.perfil.findFirst({
    where: { id: String(req.params.id), empresaId: req.ctx.empresaId },
    include: { _count: { select: { utilizadores: true } } },
  });
  if (!p) throw notFound('Perfil');
  if (p.sistema) throw new HttpError(400, 'O perfil Proprietário não pode ser apagado.');
  if (p._count.utilizadores > 0) throw new HttpError(400, 'Há utilizadores com este perfil. Mude-os de perfil primeiro.');
  await prisma.perfil.delete({ where: { id: p.id } });
  await auditar(req, { accao: 'APAGAR', entidade: 'Perfil', entidadeId: p.id, antes: { nome: p.nome } });
  res.json({ ok: true });
});

// ---------- Utilizadores (colaboradores) ----------

const selUtil = {
  id: true,
  nome: true,
  email: true,
  telefone: true,
  activo: true,
  ultimoAcesso: true,
  criadoEm: true,
  perfil: { select: { id: true, nome: true } },
} as const;

empresaRouter.get('/utilizadores', async (req, res) => {
  res.json(await prisma.utilizador.findMany({ where: { empresaId: req.ctx.empresaId }, select: selUtil, orderBy: { nome: 'asc' } }));
});

async function perfilDaEmpresa(empresaId: string, perfilId: string) {
  const p = await prisma.perfil.findFirst({ where: { id: perfilId, empresaId } });
  if (!p) throw new HttpError(400, 'Perfil inválido.');
  return p;
}

empresaRouter.post('/utilizadores', exigir('UTILIZADORES_GERIR'), async (req, res) => {
  const d = z
    .object({
      nome: z.string().min(2),
      email: z.string().email(),
      telefone: z.string().nullable().optional(),
      perfilId: z.string(),
      senha: z.string().min(8, 'mínimo 8 caracteres'),
    })
    .parse(req.body);
  await perfilDaEmpresa(req.ctx.empresaId, d.perfilId);
  const u = await prisma.utilizador.create({
    data: {
      empresaId: req.ctx.empresaId,
      nome: d.nome,
      email: d.email.toLowerCase().trim(),
      telefone: d.telefone ?? null,
      perfilId: d.perfilId,
      senhaHash: await bcrypt.hash(d.senha, 10),
    },
    select: selUtil,
  });
  await auditar(req, { accao: 'CRIAR', entidade: 'Utilizador', entidadeId: u.id, depois: { nome: u.nome, email: u.email, perfil: u.perfil?.nome } });
  res.status(201).json(u);
});

empresaRouter.put('/utilizadores/:id', exigir('UTILIZADORES_GERIR'), async (req, res) => {
  const d = z
    .object({
      nome: z.string().min(2),
      telefone: z.string().nullable().optional(),
      perfilId: z.string(),
      activo: z.boolean(),
      novaSenha: z.string().min(8, 'mínimo 8 caracteres').optional().or(z.literal('')),
    })
    .parse(req.body);
  const antes = await prisma.utilizador.findFirst({ where: { id: String(req.params.id), empresaId: req.ctx.empresaId }, select: selUtil });
  if (!antes) throw notFound('Utilizador');
  await perfilDaEmpresa(req.ctx.empresaId, d.perfilId);
  if (antes.id === req.ctx.userId && (!d.activo || d.perfilId !== antes.perfil?.id)) {
    throw new HttpError(400, 'Não pode desactivar nem mudar o perfil da sua própria conta.');
  }
  const depois = await prisma.utilizador.update({
    where: { id: antes.id },
    data: {
      nome: d.nome,
      telefone: d.telefone ?? null,
      perfilId: d.perfilId,
      activo: d.activo,
      ...(d.novaSenha ? { senhaHash: await bcrypt.hash(d.novaSenha, 10) } : {}),
    },
    select: selUtil,
  });
  await auditar(req, {
    accao: antes.activo && !depois.activo ? 'DESACTIVAR' : 'ALTERAR',
    entidade: 'Utilizador',
    entidadeId: antes.id,
    antes: { nome: antes.nome, perfil: antes.perfil?.nome, activo: antes.activo },
    depois: { nome: depois.nome, perfil: depois.perfil?.nome, activo: depois.activo, senhaRedefinida: !!d.novaSenha },
  });
  res.json(depois);
});
