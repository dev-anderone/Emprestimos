import { Prisma, type Emprestimo, type Pagamento, type PerdaoMulta } from '@prisma/client';
import { calcularEmprestimo, type EmprestimoCalc, type ResultadoEmprestimo } from '../calc.js';
import { prisma } from '../db.js';
import { cents, dStr, hoje, money, num } from '../util.js';

type Tx = Prisma.TransactionClient | typeof prisma;

/** Empréstimo com o que o cálculo precisa: pagamentos e perdões de multa. */
export type EmprestimoCompleto = Emprestimo & { pagamentos: Pagamento[]; perdoes: PerdaoMulta[] };

export function paraCalc(e: Emprestimo & { perdoes: PerdaoMulta[] }): EmprestimoCalc {
  return {
    capitalCents: cents(e.capital),
    taxaJuro: Number(e.taxaJuro.toString()),
    dataEmprestimo: dStr(e.dataEmprestimo),
    dataDevolucao: dStr(e.dataDevolucao),
    multa: {
      tipo: e.tipoMulta,
      periodo: e.periodoMulta,
      valor: Number(e.valorMulta.toString()),
      tectoPct: num(e.tectoMultaPct),
      tolerancia: e.diasTolerancia,
      base: e.baseMulta,
    },
    perdoes: e.perdoes.map((p) => ({ valorCents: cents(p.valor), data: dStr(p.data), ordem: +p.criadoEm })),
    estadoManual: e.estado === 'CANCELADA' || e.estado === 'INCOBRAVEL' ? e.estado : null,
  };
}

const validos = (ps: Pagamento[]) => ps.filter((p) => p.estado !== 'ANULADO');

export function calcular(e: EmprestimoCompleto, data = hoje()): ResultadoEmprestimo {
  return calcularEmprestimo(
    paraCalc(e),
    validos(e.pagamentos).map((p) => ({ id: p.id, valorCents: cents(p.valor), data: dStr(p.dataPagamento), ordem: +p.registadoEm })),
    data,
  );
}

const u = (c: number) => c / 100;

/** Representação de um empréstimo para a API (valores em unidades da moeda). */
export function resumo(
  e: EmprestimoCompleto & {
    devedor?: { id: string; nomeCompleto: string; telefone: string | null; email: string | null; grupo?: { id: string; nome: string } | null } | null;
    criadoPor?: { nome: string } | null;
  },
  r: ResultadoEmprestimo = calcular(e),
) {
  return {
    id: e.id,
    devedorId: e.devedorId,
    devedor: e.devedor
      ? { id: e.devedor.id, nomeCompleto: e.devedor.nomeCompleto, telefone: e.devedor.telefone, email: e.devedor.email, grupo: e.devedor.grupo ?? null }
      : undefined,
    capital: u(r.capitalCents),
    taxaJuro: Number(e.taxaJuro.toString()),
    juros: u(r.jurosCents),
    totalNoPrazo: u(r.totalNoPrazoCents),
    dataEmprestimo: dStr(e.dataEmprestimo),
    dataDevolucao: dStr(e.dataDevolucao),
    diasAtraso: r.diasAtraso,
    multa: u(r.multaCents),
    multaPerdoada: u(cents(e.multaPerdoada)),
    totalDivida: u(r.totalDividaCents),
    pago: u(r.pagoCents),
    pagoMulta: u(r.pagoMultaCents),
    pagoJuros: u(r.pagoJurosCents),
    pagoCapital: u(r.pagoCapitalCents),
    saldo: u(r.saldoCents),
    estado: r.estado,
    liquidadoEm: r.liquidadoEm,
    regraMulta: {
      tipo: e.tipoMulta,
      periodo: e.periodoMulta,
      valor: Number(e.valorMulta.toString()),
      tectoPct: num(e.tectoMultaPct),
      diasTolerancia: e.diasTolerancia,
      base: e.baseMulta,
    },
    lembretesActivos: e.lembretesActivos,
    observacoes: e.observacoes,
    motivoEstado: e.motivoEstado,
    criadoPor: e.criadoPor?.nome ?? null,
    criadoEm: e.criadoEm,
  };
}

export type ResumoEmprestimo = ReturnType<typeof resumo>;

/**
 * Recalcula o empréstimo, guarda a imputação de cada pagamento
 * (multa/juros/capital) e actualiza os valores em cache.
 */
export async function recalcularEPersistir(tx: Tx, empresaId: string, emprestimoId: string) {
  const e = await tx.emprestimo.findFirstOrThrow({ where: { id: emprestimoId, empresaId }, include: { pagamentos: true, perdoes: true } });
  const r = calcular(e);
  for (const imp of r.imputacoes) {
    const p = e.pagamentos.find((x) => x.id === imp.id)!;
    const novo = { parteMulta: money(imp.multaCents), parteJuros: money(imp.jurosCents), parteCapital: money(imp.capitalCents) };
    if (
      p.parteMulta.toFixed(2) !== novo.parteMulta ||
      p.parteJuros.toFixed(2) !== novo.parteJuros ||
      p.parteCapital.toFixed(2) !== novo.parteCapital
    ) {
      await tx.pagamento.update({ where: { id: p.id }, data: novo });
    }
  }
  await tx.emprestimo.update({
    where: { id: e.id },
    data: { estado: r.estado, multaAcumulada: money(r.multaCents), saldo: money(r.saldoCents) },
  });
  return { emprestimo: e, resultado: r };
}

export const includeLista = {
  pagamentos: true,
  perdoes: true,
  devedor: { select: { id: true, nomeCompleto: true, telefone: true, email: true, grupo: { select: { id: true, nome: true } } } },
  criadoPor: { select: { nome: true } },
} satisfies Prisma.EmprestimoInclude;

/** Todos os empréstimos da empresa, calculados para hoje. */
export async function listarCalculados(empresaId: string, where: Prisma.EmprestimoWhereInput = {}) {
  const lista = await prisma.emprestimo.findMany({
    where: { ...where, empresaId },
    include: includeLista,
    orderBy: { dataDevolucao: 'asc' },
  });
  const h = hoje();
  return lista.map((e) => {
    const r = calcular(e, h);
    return { raw: e, r, resumo: resumo(e, r) };
  });
}

export const ESTADOS_ABERTOS = ['ACTIVA', 'PARCIALMENTE_PAGA', 'EM_ATRASO', 'RENEGOCIADA'] as const;

/**
 * Capital social da empresa e quanto ainda tem para emprestar.
 * Cada empréstimo (não anulado) tira do disponível; o capital que os devedores
 * devolvem volta a ficar disponível. Juros e multas não contam: são rendimento.
 */
export async function capitalDaEmpresa(empresaId: string, db: Tx = prisma) {
  const [emp, emprestado, recuperado] = await Promise.all([
    db.empresa.findUniqueOrThrow({ where: { id: empresaId }, select: { capitalSocial: true } }),
    db.emprestimo.aggregate({ where: { empresaId, estado: { not: 'CANCELADA' } }, _sum: { capital: true } }),
    db.pagamento.aggregate({ where: { empresaId, estado: { not: 'ANULADO' } }, _sum: { parteCapital: true } }),
  ]);
  const zero = new Prisma.Decimal(0);
  const socialCents = cents(emp.capitalSocial);
  const emCirculacaoCents = cents(emprestado._sum.capital ?? zero) - cents(recuperado._sum.parteCapital ?? zero);
  return { socialCents, emCirculacaoCents, disponivelCents: socialCents - emCirculacaoCents };
}
