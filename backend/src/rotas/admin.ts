import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { z } from 'zod';
import { auditar } from '../auditoria.js';
import { exigirSuperAdmin, novoInicioDeSessoes } from '../auth.js';
import { prisma } from '../db.js';
import { criarEmpresa } from '../servicos/empresas.js';
import { HttpError, notFound } from '../util.js';

/** Super Administrador: gere empresas (tenants). Não vê empréstimos. */
export const adminRouter = Router();
adminRouter.use(exigirSuperAdmin);

adminRouter.get('/empresas', async (_req, res) => {
  const empresas = await prisma.empresa.findMany({
    orderBy: { criadoEm: 'desc' },
    include: {
      _count: { select: { utilizadores: true, devedores: true, emprestimos: true } },
      // Proprietários: é a eles que o Super Administrador pode redefinir a senha.
      utilizadores: { where: { perfil: { sistema: true } }, select: { id: true, nome: true, email: true, activo: true }, orderBy: { criadoEm: 'asc' } },
    },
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
      proprietarios: e.utilizadores,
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

/** Recuperação de acesso: redefine a senha de um Proprietário (e reactiva a conta). */
adminRouter.post('/empresas/:id/proprietarios/:utilizadorId/senha', async (req, res) => {
  const { novaSenha } = z.object({ novaSenha: z.string().min(8, 'mínimo 8 caracteres') }).parse(req.body);
  const u = await prisma.utilizador.findFirst({
    where: { id: String(req.params.utilizadorId), empresaId: String(req.params.id) },
    include: { perfil: { select: { sistema: true } } },
  });
  if (!u) throw notFound('Utilizador');
  if (!u.perfil?.sistema) throw new HttpError(400, 'Só a senha de um Proprietário pode ser redefinida aqui. Os restantes pedem ao Proprietário.');
  await prisma.utilizador.update({ where: { id: u.id }, data: { senhaHash: await bcrypt.hash(novaSenha, 10), activo: true, sessoesDesde: novoInicioDeSessoes() } });
  await auditar(req, {
    accao: 'REDEFINIR_SENHA',
    entidade: 'Utilizador',
    entidadeId: u.id,
    empresaId: u.empresaId,
    detalhe: 'Pelo Super Administrador',
    antes: { activo: u.activo },
    depois: { activo: true, senhaRedefinida: true },
  });
  res.json({ ok: true });
});
