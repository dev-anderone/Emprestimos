import type { BaseMulta, Estado, PeriodoMulta, TipoMulta } from './api';

let moedaActual = 'MT';
export const definirMoeda = (m: string) => (moedaActual = m);

/** 10 000,00 MT */
export function mt(v: number | null | undefined, moeda = moedaActual): string {
  if (v == null || Number.isNaN(v)) return '—';
  const c = Math.round(Math.abs(v) * 100);
  const inteiro = String(Math.floor(c / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return `${v < 0 ? '−' : ''}${inteiro},${String(c % 100).padStart(2, '0')} ${moeda}`;
}

/**
 * Lê um valor em dinheiro escrito à mão: «1 500,50», «1.500,50», «1500.5» e «1.500» (mil e quinhentos).
 * Dinheiro tem no máximo 2 casas, por isso um ponto seguido de 3 algarismos separa milhares.
 */
export function lerValor(texto: string): number {
  let s = String(texto).replace(/\s/g, '');
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  return Number(s);
}

/** Mostra por baixo do campo o valor tal como foi entendido. */
export function valorLido(texto: string, moeda = moedaActual): string | undefined {
  if (!texto.trim()) return undefined;
  const v = lerValor(texto);
  return Number.isFinite(v) ? mt(v, moeda) : 'Valor inválido';
}

/** Versão curta para gráficos: 12,5 mil */
export function mtCurto(v: number): string {
  if (Math.abs(v) >= 1_000_000) return `${(v / 1_000_000).toLocaleString('pt-PT', { maximumFractionDigits: 1 })} M`;
  if (Math.abs(v) >= 1000) return `${(v / 1000).toLocaleString('pt-PT', { maximumFractionDigits: 1 })} mil`;
  return v.toLocaleString('pt-PT');
}

export function data(s: string | null | undefined): string {
  if (!s) return '—';
  const [y, m, d] = s.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}

export function dataHora(s: string | null | undefined): string {
  if (!s) return '—';
  return new Date(s).toLocaleString('pt-PT', { dateStyle: 'short', timeStyle: 'short' });
}

export function pct(v: number | null | undefined, casas = 1): string {
  if (v == null) return '—';
  return `${v.toLocaleString('pt-PT', { maximumFractionDigits: casas })}%`;
}

export function hojeISO(): string {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

export function somarDias(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export const ESTADOS: Record<Estado, { label: string; cor: string }> = {
  ACTIVA: { label: 'Activa', cor: 'border text-foreground' },
  PARCIALMENTE_PAGA: { label: 'Parcialmente paga', cor: 'bg-secondary text-secondary-foreground' },
  EM_ATRASO: { label: 'Em atraso', cor: 'bg-primary text-primary-foreground' },
  RENEGOCIADA: { label: 'Renegociada', cor: 'border border-dashed text-foreground' },
  LIQUIDADA: { label: 'Liquidada', cor: 'bg-secondary text-muted-foreground' },
  INCOBRAVEL: { label: 'Incobrável', cor: 'bg-gray-200 text-foreground' },
  CANCELADA: { label: 'Cancelada', cor: 'bg-muted text-muted-foreground line-through' },
};

export const TIPOS_MULTA: Record<TipoMulta, string> = {
  NENHUMA: 'Sem multa',
  PERCENTAGEM_MES_DIARIA: '% do capital ao mês, cobrada por dia de atraso',
  PERCENTAGEM_PERIODO: '% do capital por período de atraso',
  VALOR_FIXO_UNICO: 'Valor fixo (uma só vez)',
  PERCENTAGEM_UNICA: '% do capital (uma só vez)',
};

export const PERIODOS: Record<PeriodoMulta, string> = { DIA: 'dia', SEMANA: 'semana', MES: 'mês' };

export const BASES_MULTA: Record<BaseMulta, string> = { CAPITAL_INICIAL: 'Valor emprestado', CAPITAL_EM_DIVIDA: 'O que falta devolver' };

export function descreverMulta(r: { tipo: TipoMulta; periodo: PeriodoMulta; valor: number; tectoPct: number | null; diasTolerancia: number; base?: BaseMulta }, moeda = moedaActual) {
  let s =
    r.tipo === 'NENHUMA'
      ? 'Sem multa'
      : r.tipo === 'PERCENTAGEM_MES_DIARIA'
        ? `${pct(r.valor, 4)} do capital ao mês, cobrada por dia de atraso (${pct(r.valor / 30, 4)} por dia)`
        : r.tipo === 'PERCENTAGEM_PERIODO'
        ? `${pct(r.valor, 4)} do capital por ${PERIODOS[r.periodo]} de atraso`
        : r.tipo === 'VALOR_FIXO_UNICO'
          ? `${mt(r.valor, moeda)} uma só vez`
          : `${pct(r.valor, 4)} do capital, uma só vez`;
  if (r.tipo !== 'NENHUMA' && r.tectoPct != null) s += ` · tecto ${pct(r.tectoPct, 2)} do capital`;
  if (r.diasTolerancia) s += ` · ${r.diasTolerancia} dia(s) de tolerância`;
  if (r.base === 'CAPITAL_EM_DIVIDA' && r.tipo !== 'NENHUMA' && r.tipo !== 'VALOR_FIXO_UNICO') s += ' · só sobre o capital que falta devolver';
  return s;
}

export const MEIOS_PAGAMENTO = ['Numerário', 'M-Pesa', 'e-Mola', 'mKesh', 'Transferência bancária', 'Depósito bancário', 'Outro'];

export const TIPOS_GRUPO = { EMPRESA: 'Empresa', ASSOCIACAO: 'Associação', MERCADO: 'Mercado', FAMILIA: 'Família', OUTRO: 'Outro' } as const;
