import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { config } from './config.js';
import { prisma } from './db.js';
import type { Permissao } from './permissoes.js';
import { HttpError } from './util.js';

export interface Ctx {
  userId: string;
  nome: string;
  email: string;
  superAdmin: boolean;
  /** Empresa do utilizador autenticado. É a ÚNICA fonte de empresaId nas consultas (RNF02). */
  empresaId: string;
  perfil: string | null;
  permissoes: Set<string>;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      ctx: Ctx;
    }
  }
}

export const COOKIE = 'sgcd_token';

export function emitirToken(res: Response, userId: string) {
  const token = jwt.sign({ uid: userId }, config.jwtSecret, { expiresIn: `${config.sessionHours}h` });
  res.cookie(COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.cookieSecure,
    maxAge: config.sessionHours * 3600 * 1000,
  });
}

async function carregar(req: Request): Promise<Ctx | null> {
  const token = req.cookies?.[COOKIE] ?? req.headers.authorization?.replace(/^Bearer /, '');
  if (!token) return null;
  let uid: string;
  try {
    uid = (jwt.verify(token, config.jwtSecret) as { uid: string }).uid;
  } catch {
    return null;
  }
  const u = await prisma.utilizador.findUnique({ where: { id: uid }, include: { perfil: true, empresa: true } });
  if (!u || !u.activo) return null;
  if (!u.superAdmin && (!u.empresa || u.empresa.estado !== 'ACTIVA')) {
    throw new HttpError(403, 'A sua empresa está suspensa. Contacte o administrador da plataforma.');
  }
  return {
    userId: u.id,
    nome: u.nome,
    email: u.email,
    superAdmin: u.superAdmin,
    empresaId: u.empresaId ?? '',
    perfil: u.perfil?.nome ?? null,
    permissoes: new Set(u.perfil?.permissoes ?? []),
  };
}

/** Exige sessão válida de um utilizador de empresa. */
export async function autenticar(req: Request, _res: Response, next: NextFunction) {
  const ctx = await carregar(req);
  if (!ctx) throw new HttpError(401, 'Sessão expirada. Entre novamente.');
  req.ctx = ctx;
  next();
}

export function exigirEmpresa(req: Request, _res: Response, next: NextFunction) {
  if (!req.ctx.empresaId) throw new HttpError(403, 'Esta área é reservada a utilizadores de uma empresa.');
  next();
}

export function exigirSuperAdmin(req: Request, _res: Response, next: NextFunction) {
  if (!req.ctx.superAdmin) throw new HttpError(403, 'Reservado ao Super Administrador.');
  next();
}

/** Verifica a permissão no servidor (secção 11). */
export const exigir =
  (...perms: Permissao[]) =>
  (req: Request, _res: Response, next: NextFunction) => {
    if (!perms.every((p) => req.ctx.permissoes.has(p))) {
      throw new HttpError(403, 'Não tem permissão para esta operação.');
    }
    next();
  };

export const tem = (req: Request, p: Permissao) => req.ctx.permissoes.has(p);
