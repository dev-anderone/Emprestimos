/**
 * Motor de cálculo do SGCD (secção 6 da documentação).
 *
 * Funções puras, sem base de dados. Todos os valores monetários são tratados
 * em CÊNTIMOS inteiros; as multiplicações por percentagens usam decimal.js e
 * arredondamento único ROUND_HALF_UP a 2 casas (RNF03).
 *
 * Datas são strings 'YYYY-MM-DD' (dia de calendário, sem hora).
 */
import { Decimal } from 'decimal.js';

export type TipoMulta = 'NENHUMA' | 'PERCENTAGEM_PERIODO' | 'VALOR_FIXO_UNICO' | 'PERCENTAGEM_UNICA' | 'PERCENTAGEM_MES_DIARIA';
export type PeriodoMulta = 'DIA' | 'SEMANA' | 'MES';
export type EstadoEmprestimo =
  | 'ACTIVA'
  | 'PARCIALMENTE_PAGA'
  | 'EM_ATRASO'
  | 'RENEGOCIADA'
  | 'LIQUIDADA'
  | 'INCOBRAVEL'
  | 'CANCELADA';

export interface RegraMulta {
  tipo: TipoMulta;
  periodo: PeriodoMulta;
  /** Percentagem (PERCENTAGEM_*) ou valor em moeda (VALOR_FIXO_UNICO). */
  valor: number;
  /** Tecto da multa em % do capital (RN09); null = sem tecto. */
  tectoPct: number | null;
  /** Dias de tolerância após a data de devolução (RN05). */
  tolerancia: number;
}

export interface EmprestimoCalc {
  capitalCents: number;
  /** Taxa de juro em percentagem, ex.: 20 para 20%. */
  taxaJuro: number;
  dataEmprestimo: string;
  dataDevolucao: string;
  multa: RegraMulta;
  multaPerdoadaCents: number;
  /** Estado definido manualmente (CANCELADA, INCOBRAVEL) — prevalece sobre o calculado. */
  estadoManual?: EstadoEmprestimo | null;
}

export interface PagamentoCalc {
  id: string;
  valorCents: number;
  data: string;
}

export interface Imputacao {
  id: string;
  multaCents: number;
  jurosCents: number;
  capitalCents: number;
  /** Valor que excede o que estava em dívida nessa data (deve ser 0). */
  excessoCents: number;
}

export interface ResultadoEmprestimo {
  capitalCents: number;
  jurosCents: number;
  totalNoPrazoCents: number;
  diasAtraso: number;
  multaCents: number;
  totalDividaCents: number;
  pagoCents: number;
  pagoMultaCents: number;
  pagoJurosCents: number;
  pagoCapitalCents: number;
  saldoCents: number;
  estado: EstadoEmprestimo;
  liquidadoEm: string | null;
  imputacoes: Imputacao[];
  excessoCents: number;
}

const DAY_MS = 86_400_000;

function toUTC(d: string): number {
  const [y, m, day] = d.split('-').map(Number);
  return Date.UTC(y, m - 1, day);
}

/** Número de dias de calendário de `a` até `b` (b − a). */
export function diasEntre(a: string, b: string): number {
  return Math.round((toUTC(b) - toUTC(a)) / DAY_MS);
}

export function somarDias(d: string, n: number): string {
  return new Date(toUTC(d) + n * DAY_MS).toISOString().slice(0, 10);
}

/** Percentagem de um valor em cêntimos, com arredondamento único. */
export function pctDe(cents: number, pct: number): number {
  return new Decimal(cents).mul(pct).div(100).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toNumber();
}

/** Converte um valor em moeda (ex.: 10000.5) para cêntimos. */
export function paraCents(v: number | string | { toString(): string }): number {
  return new Decimal(v.toString()).mul(100).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toNumber();
}

export function deCents(c: number): string {
  return new Decimal(c).div(100).toFixed(2);
}

/** Juros = Capital × Taxa (aplicados uma só vez — secção 12). */
export function calcularJuros(capitalCents: number, taxaJuro: number): number {
  return pctDe(capitalCents, taxaJuro);
}

/** Dias de atraso = Data − Data de devolução − Tolerância (mínimo zero). */
export function diasDeAtraso(dataDevolucao: string, data: string, tolerancia: number): number {
  return Math.max(0, diasEntre(dataDevolucao, data) - tolerancia);
}

/** Multa bruta acumulada numa data (antes de perdões). */
export function multaNaData(capitalCents: number, dataDevolucao: string, regra: RegraMulta, data: string): number {
  const dias = diasDeAtraso(dataDevolucao, data, regra.tolerancia);
  if (dias <= 0 || regra.tipo === 'NENHUMA') return 0;
  let multa = 0;
  switch (regra.tipo) {
    case 'PERCENTAGEM_PERIODO': {
      // Qualquer período iniciado conta como um período completo.
      const periodos = regra.periodo === 'DIA' ? dias : regra.periodo === 'SEMANA' ? Math.ceil(dias / 7) : Math.ceil(dias / 30);
      multa = new Decimal(capitalCents)
        .mul(regra.valor)
        .div(100)
        .mul(periodos)
        .toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
        .toNumber();
      break;
    }
    case 'PERCENTAGEM_MES_DIARIA':
      // Percentagem mensal repartida pelos dias: capital × (valor ÷ 30) × dias de atraso.
      // Ex.: 30% ao mês = 1% por dia; 12 dias de atraso sobre 10 000 = 1 200.
      multa = new Decimal(capitalCents)
        .mul(regra.valor)
        .div(100)
        .mul(dias)
        .div(30)
        .toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
        .toNumber();
      break;
    case 'VALOR_FIXO_UNICO':
      multa = paraCents(regra.valor);
      break;
    case 'PERCENTAGEM_UNICA':
      multa = pctDe(capitalCents, regra.valor);
      break;
  }
  if (regra.tectoPct !== null && regra.tectoPct !== undefined) {
    multa = Math.min(multa, pctDe(capitalCents, regra.tectoPct));
  }
  return multa;
}

/**
 * Calcula o estado completo de um empréstimo numa data, reaplicando todos os
 * pagamentos válidos por ordem cronológica. Cada pagamento é imputado
 * primeiro à multa acumulada até à sua data, depois aos juros e por fim ao
 * capital (RN06). Quando o saldo chega a zero a multa deixa de crescer.
 */
export function calcularEmprestimo(e: EmprestimoCalc, pagamentos: PagamentoCalc[], hoje: string): ResultadoEmprestimo {
  const capital = e.capitalCents;
  const juros = calcularJuros(capital, e.taxaJuro);
  const multaLiquida = (d: string) =>
    Math.max(0, multaNaData(capital, e.dataDevolucao, e.multa, d) - e.multaPerdoadaCents);

  const ordenados = [...pagamentos].sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0));
  let pagoMulta = 0;
  let pagoJuros = 0;
  let pagoCapital = 0;
  let excessoTotal = 0;
  let liquidadoEm: string | null = null;
  const imputacoes: Imputacao[] = [];

  for (const p of ordenados) {
    let resto = p.valorCents;
    const devidoMulta = liquidadoEm ? 0 : Math.max(0, multaLiquida(p.data) - pagoMulta);
    const m = Math.min(resto, devidoMulta);
    resto -= m;
    const j = Math.min(resto, juros - pagoJuros);
    resto -= j;
    const c = Math.min(resto, capital - pagoCapital);
    resto -= c;
    pagoMulta += m;
    pagoJuros += j;
    pagoCapital += c;
    excessoTotal += resto;
    imputacoes.push({ id: p.id, multaCents: m, jurosCents: j, capitalCents: c, excessoCents: resto });
    if (!liquidadoEm && pagoCapital === capital && pagoJuros === juros && pagoMulta >= multaLiquida(p.data)) {
      liquidadoEm = p.data;
    }
  }

  const dataRef = liquidadoEm ?? hoje;
  const multa = liquidadoEm ? pagoMulta : Math.max(pagoMulta, multaLiquida(hoje));
  const total = capital + juros + multa;
  const pago = pagoMulta + pagoJuros + pagoCapital;
  // Empréstimo anulado (registo por erro) não tem saldo em dívida.
  const saldo = e.estadoManual === 'CANCELADA' ? 0 : Math.max(0, total - pago);
  const diasAtraso = diasDeAtraso(e.dataDevolucao, dataRef, e.multa.tolerancia);

  let estado: EstadoEmprestimo;
  if (e.estadoManual === 'CANCELADA' || e.estadoManual === 'INCOBRAVEL') estado = e.estadoManual;
  else if (saldo === 0) estado = 'LIQUIDADA';
  else if (diasAtraso > 0) estado = 'EM_ATRASO';
  else if (pago > 0) estado = 'PARCIALMENTE_PAGA';
  else estado = 'ACTIVA';

  return {
    capitalCents: capital,
    jurosCents: juros,
    totalNoPrazoCents: capital + juros,
    diasAtraso,
    multaCents: multa,
    totalDividaCents: total,
    pagoCents: pago,
    pagoMultaCents: pagoMulta,
    pagoJurosCents: pagoJuros,
    pagoCapitalCents: pagoCapital,
    saldoCents: saldo,
    estado,
    liquidadoEm,
    imputacoes,
    excessoCents: excessoTotal,
  };
}

/** Crescimento (%) = (actual − anterior) ÷ anterior × 100. null se anterior = 0. */
export function crescimento(actual: number, anterior: number): number | null {
  if (anterior === 0) return null;
  return new Decimal(actual - anterior).div(anterior).mul(100).toDecimalPlaces(1).toNumber();
}
