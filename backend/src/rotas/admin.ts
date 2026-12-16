import { Router } from 'express';
import { z } from 'zod';
import { auditar } from '../auditoria.js';
import { exigirSuperAdmin } from '../auth.js';
import { prisma } from '../db.js';
import { criarEmpresa } from '../servicos/empresas.js';
import { notFound } from '../util.js';

/** Super Administrador: gere empresas (tenants). Não vê empréstimos. */
export const adminRouter = Router();
adminRouter.use(exigirSuperAdmin);

adminRouter.get('/empresas', async (_req, res) => {
  const empresas = await prisma.empresa.findMany({
    orderBy: { criadoEm: 'desc' },
    include: { _count: { select: { utilizadores: true, devedores: true, emprestimos: true } } },
  });
  res.json(
    empresas.map((e) => ({
      id: e.id,
      nome: e.nome,
      nuit: e.nuit,
      email: e.email,
      telefone: e.telefone,
      estado: e.estado,
      criadoEm: e.criadoEm,
      utilizadores: e._count.utilizadores,
      devedores: e._count.devedores,
      emprestimos: e._count.emprestimos,
    })),
  );
});

adminRouter.post('/empresas', async (req, res) => {
  const d = z
    .object({
      nome: z.string().min(2),
      nuit: z.string().optional().nullable(),
      email: z.string().email().optional().nullable().or(z.literal('')),
      telefone: z.string().optional().nullable(),
      endereco: z.string().optional().nullable(),
      moeda: z.string().default('MT'),
      proprietario: z.object({
        nome: z.string().min(2),
        email: z.string().email(),
        senha: z.string().min(8, 'mínimo 8 caracteres'),
        telefone: z.string().optional().nullable(),
      }),
    })
    .parse(req.body);
  const { empresa } = await prisma.$transaction((tx) => criarEmpresa(tx, { ...d, email: d.email || null }));
  await auditar(req, { accao: 'CRIAR', entidade: 'Empresa', entidadeId: empresa.id, empresaId: empresa.id, depois: { nome: empresa.nome } });
  res.status(201).json({ id: empresa.id });
});

adminRouter.patch('/empresas/:id/estado', async (req, res) => {
  const { estado } = z.object({ estado: z.enum(['ACTIVA', 'SUSPENSA']) }).parse(req.body);
  const e = await prisma.empresa.findUnique({ where: { id: String(req.params.id) } });
  if (!e) throw notFound('Empresa');
  await prisma.empresa.update({ where: { id: e.id }, data: { estado } });
  await auditar(req, {
    accao: estado === 'SUSPENSA' ? 'SUSPENDER' : 'REACTIVAR',
    entidade: 'Empresa',
    entidadeId: e.id,
    empresaId: e.id,
    antes: { estado: e.estado },
    depois: { estado },
  });
  res.json({ ok: true });
});
