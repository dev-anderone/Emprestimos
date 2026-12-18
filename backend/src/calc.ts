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
/** Sobre que valor incide a multa: todo o valor emprestado ou só o capital que falta devolver. */
export type BaseMulta = 'CAPITAL_INICIAL' | 'CAPITAL_EM_DIVIDA';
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
  /** Por omissão, o valor emprestado. */
  base?: BaseMulta;
}

export interface EmprestimoCalc {
  capitalCents: number;
  /** Taxa de juro em percentagem, ex.: 20 para 20%. */
  taxaJuro: number;
  dataEmprestimo: string;
  dataDevolucao: string;
  multa: RegraMulta;
  /** Perdões de multa, cada um com a sua data: só valem daí em diante. */
  perdoes: PerdaoCalc[];
  /** Estado definido manualmente (CANCELADA, INCOBRAVEL) — prevalece sobre o calculado. */
  estadoManual?: EstadoEmprestimo | null;
}

export interface PagamentoCalc {
  id: string;
  valorCents: number;
  data: string;
  /** Desempate dentro do mesmo dia (instante do registo, em ms). */
  ordem?: number;
}

export interface PerdaoCalc {
  valorCents: number;
  data: string;
  /** Desempate dentro do mesmo dia (instante do registo, em ms). */
  ordem?: number;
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
 * Multa bruta quando incide só sobre o capital que falta devolver.
 * Cada período de atraso (dia, semana, mês) é cobrado sobre o capital em dívida no dia em
 * que começa: o que o devedor devolve num dia só baixa a multa dos períodos seguintes.
 * `devolvido` é o capital devolvido acumulado, por ordem de data.
 */
export function multaSobreEmDivida(capitalCents: number, dataDevolucao: string, regra: RegraMulta, data: string, devolvido: { data: string; totalCents: number }[]): number {
  if (regra.tipo === 'NENHUMA' || regra.tipo === 'VALOR_FIXO_UNICO') return multaNaData(capitalCents, dataDevolucao, regra, data);
  const duracao = regra.tipo === 'PERCENTAGEM_UNICA' ? Infinity : regra.tipo === 'PERCENTAGEM_MES_DIARIA' || regra.periodo === 'DIA' ? 1 : regra.periodo === 'SEMANA' ? 7 : 30;
  // Períodos de atraso já começados numa data.
  const periodosAte = (d: string) => {
    const dias = diasDeAtraso(dataDevolucao, d, regra.tolerancia);
    return dias <= 0 ? 0 : duracao === Infinity ? 1 : Math.ceil(dias / duracao);
  };
  const taxa = new Decimal(regra.valor).div(100).div(regra.tipo === 'PERCENTAGEM_MES_DIARIA' ? 30 : 1);
  let total = new Decimal(0);
  let emDivida = capitalCents;
  let cobrados = 0;
  for (const d of devolvido) {
    if (d.data >= data) break;
    const ate = periodosAte(d.data);
    total = total.plus(taxa.mul(emDivida).mul(ate - cobrados));
    cobrados = ate;
    emDivida = capitalCents - d.totalCents;
  }
  total = total.plus(taxa.mul(emDivida).mul(periodosAte(data) - cobrados));
  let multa = total.toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toNumber();
  if (regra.tectoPct !== null && regra.tectoPct !== undefined) multa = Math.min(multa, pctDe(capitalCents, regra.tectoPct));
  return multa;
}

/**
 * Calcula o estado completo de um empréstimo numa data, reaplicando todos os
 * pagamentos válidos por ordem cronológica. Cada pagamento é imputado
 * primeiro à multa acumulada até à sua data, depois aos juros e por fim ao
 * capital (RN06). Quando o saldo chega a zero a multa deixa de crescer.
 *
 * Um perdão de multa só conta a partir da sua data: não mexe na imputação dos
 * pagamentos anteriores (o que já foi pago como multa continua pago como multa).
 */
export function calcularEmprestimo(e: EmprestimoCalc, pagamentos: PagamentoCalc[], hoje: string): ResultadoEmprestimo {
  const capital = e.capitalCents;
  const juros = calcularJuros(capital, e.taxaJuro);
  // Capital devolvido acumulado (só interessa quando a multa incide sobre o que falta devolver).
  const devolvido: { data: string; totalCents: number }[] = [];
  const multaBruta = (d: string) =>
    e.multa.base === 'CAPITAL_EM_DIVIDA' ? multaSobreEmDivida(capital, e.dataDevolucao, e.multa, d, devolvido) : multaNaData(capital, e.dataDevolucao, e.multa, d);

  // Pagamentos e perdões numa só linha do tempo: por data e, no mesmo dia, pela ordem de registo.
  type Evento = { data: string; ordem: number; pagamento?: PagamentoCalc; perdao?: PerdaoCalc };
  const eventos: Evento[] = [
    ...pagamentos.map((p) => ({ data: p.data, ordem: p.ordem ?? 0, pagamento: p })),
    ...e.perdoes.map((p) => ({ data: p.data, ordem: p.ordem ?? 0, perdao: p })),
  ].sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : a.ordem - b.ordem));

  let perdoado = 0;
  let pagoMulta = 0;
  let pagoJuros = 0;
  let pagoCapital = 0;
  let excessoTotal = 0;
  let liquidadoEm: string | null = null;
  const imputacoes: Imputacao[] = [];
  const multaLiquida = (d: string) => Math.max(0, multaBruta(d) - perdoado);

  for (const ev of eventos) {
    if (ev.perdao) {
      perdoado += ev.perdao.valorCents;
    } else {
      const p = ev.pagamento!;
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
      if (c > 0) devolvido.push({ data: p.data, totalCents: pagoCapital });
      excessoTotal += resto;
      imputacoes.push({ id: p.id, multaCents: m, jurosCents: j, capitalCents: c, excessoCents: resto });
    }
    // Fica liquidado no dia em que nada sobra por pagar (por um pagamento ou por um perdão).
    if (!liquidadoEm && pagoCapital === capital && pagoJuros === juros && pagoMulta >= multaLiquida(ev.data)) {
      liquidadoEm = ev.data;
    }
  }

  // Situação na data pedida: só contam os perdões concedidos até essa data.
  perdoado = e.perdoes.filter((p) => p.data <= hoje).reduce((s, p) => s + p.valorCents, 0);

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
