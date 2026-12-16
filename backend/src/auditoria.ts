import type { Request } from 'express';
import { Prisma } from '@prisma/client';
import { prisma } from './db.js';

type Tx = Prisma.TransactionClient | typeof prisma;

/** Regista uma acção no histórico de auditoria (só de leitura — RF43). */
export async function auditar(
  req: Request | null,
  dados: {
    accao: string;
    entidade: string;
    entidadeId?: string | null;
    antes?: unknown;
    depois?: unknown;
    detalhe?: string;
    empresaId?: string | null;
    utilizadorId?: string | null;
  },
  tx: Tx = prisma,
) {
  const json = (v: unknown) => (v === undefined || v === null ? Prisma.JsonNull : (JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue));
  await tx.auditoria.create({
    data: {
      empresaId: dados.empresaId ?? (req?.ctx.empresaId || null),
      utilizadorId: dados.utilizadorId ?? req?.ctx.userId ?? null,
      accao: dados.accao,
      entidade: dados.entidade,
      entidadeId: dados.entidadeId ?? null,
      antes: json(dados.antes),
      depois: json(dados.depois),
      detalhe: dados.detalhe ?? null,
    },
  });
}
