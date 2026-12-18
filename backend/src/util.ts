import type { NextFunction, Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import { z, ZodError } from 'zod';
import { config } from './config.js';
import { deCents, paraCents } from './calc.js';

export class HttpError extends Error {
  constructor(public status: number, message: string, public extra?: Record<string, unknown>) {
    super(message);
  }
}

/** Data 'AAAA-MM-DD' que existe mesmo no calendário. */
export const zData = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'data no formato AAAA-MM-DD')
  .refine((s) => {
    const d = new Date(`${s}T00:00:00.000Z`);
    return !Number.isNaN(+d) && d.toISOString().slice(0, 10) === s;
  }, 'data inválida');

export const notFound = (what = 'Registo') => new HttpError(404, `${what} não encontrado.`);

/** Data de hoje ('YYYY-MM-DD') no fuso horário do negócio. */
export function hoje(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: config.tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

/** Hora actual (0–23) no fuso horário do negócio. */
export function horaActual(): number {
  return Number(new Intl.DateTimeFormat('en-GB', { timeZone: config.tz, hour: '2-digit', hourCycle: 'h23' }).format(new Date()));
}

/** Coluna @db.Date (Date em UTC à meia-noite) → 'YYYY-MM-DD'. */
export function dStr(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** 'YYYY-MM-DD' → Date para colunas @db.Date. */
export function dDate(s: string): Date {
  return new Date(`${s}T00:00:00.000Z`);
}

export const num = (d: Prisma.Decimal | null | undefined): number | null => (d == null ? null : Number(d.toString()));
export const cents = (d: Prisma.Decimal | number | string): number => paraCents(d);
export const money = (c: number): string => deCents(c);

export function fmtMoeda(c: number, moeda = 'MT'): string {
  const neg = c < 0;
  const abs = Math.abs(Math.round(c));
  const inteiro = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return `${neg ? '−' : ''}${inteiro},${String(abs % 100).padStart(2, '0')} ${moeda}`;
}

export function fmtData(s: string): string {
  const [y, m, d] = s.split('-');
  return `${d}/${m}/${y}`;
}

type Handler = (req: Request, res: Response, next: NextFunction) => Promise<unknown> | unknown;
/** Express 5 já trata promessas rejeitadas; mantido para clareza. */
export const h = (fn: Handler): Handler => fn;

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (res.headersSent) {
    console.error(err);
    res.end();
    return;
  }
  if (err instanceof HttpError) {
    res.status(err.status).json({ erro: err.message, ...err.extra });
    return;
  }
  if (err instanceof ZodError) {
    const issue = err.issues[0];
    res.status(400).json({ erro: `Dados inválidos: ${issue.path.join('.')} — ${issue.message}`, detalhes: err.issues });
    return;
  }
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
    res.status(409).json({ erro: 'Já existe um registo com estes dados.' });
    return;
  }
  if (err && typeof err === 'object' && 'code' in err && (err as { code: string }).code === 'LIMIT_FILE_SIZE') {
    res.status(400).json({ erro: 'Ficheiro demasiado grande (máximo 5 MB).' });
    return;
  }
  console.error(err);
  res.status(500).json({ erro: 'Erro interno do servidor.' });
}
