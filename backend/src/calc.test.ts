import { describe, expect, it } from 'vitest';
import { calcularEmprestimo, crescimento, multaNaData, somarDias, type EmprestimoCalc, type RegraMulta } from './calc.js';

const regra1pctDia: RegraMulta = { tipo: 'PERCENTAGEM_PERIODO', periodo: 'DIA', valor: 1, tectoPct: null, tolerancia: 0 };

const base: EmprestimoCalc = {
  capitalCents: 1_000_000, // 10 000,00
  taxaJuro: 20,
  dataEmprestimo: '2026-01-01',
  dataDevolucao: '2026-01-31', // 30 dias
  multa: regra1pctDia,
  multaPerdoadaCents: 0,
};

describe('Exemplo da secção 6.3 da documentação', () => {
  it('juros, multa, imputação e saldo', () => {
    const dia5 = somarDias(base.dataDevolucao, 5);
    const r = calcularEmprestimo(base, [{ id: 'p1', valorCents: 500_000, data: dia5 }], dia5);
    expect(r.jurosCents).toBe(200_000); // 2 000,00
    expect(r.totalNoPrazoCents).toBe(1_200_000); // 12 000,00
    expect(r.multaCents).toBe(50_000); // 500,00
    expect(r.totalDividaCents).toBe(1_250_000); // 12 500,00
    expect(r.imputacoes[0]).toMatchObject({ multaCents: 50_000, jurosCents: 200_000, capitalCents: 250_000, excessoCents: 0 });
    expect(r.saldoCents).toBe(750_000); // 7 500,00
    expect(r.estado).toBe('EM_ATRASO');
  });

  it('a multa continua a acumular depois do pagamento parcial', () => {
    const dia5 = somarDias(base.dataDevolucao, 5);
    const dia7 = somarDias(base.dataDevolucao, 7);
    const r = calcularEmprestimo(base, [{ id: 'p1', valorCents: 500_000, data: dia5 }], dia7);
    expect(r.multaCents).toBe(70_000);
    expect(r.saldoCents).toBe(770_000);
  });
});

describe('Estados', () => {
  it('activa, parcialmente paga, liquidada', () => {
    expect(calcularEmprestimo(base, [], '2026-01-10').estado).toBe('ACTIVA');
    expect(calcularEmprestimo(base, [{ id: 'a', valorCents: 100, data: '2026-01-10' }], '2026-01-11').estado).toBe('PARCIALMENTE_PAGA');
    const liq = calcularEmprestimo(base, [{ id: 'a', valorCents: 1_200_000, data: '2026-01-20' }], '2026-03-01');
    expect(liq.estado).toBe('LIQUIDADA');
    expect(liq.saldoCents).toBe(0);
    expect(liq.multaCents).toBe(0); // liquidou dentro do prazo: não há multa depois
  });

  it('no dia da devolução ainda não está em atraso (RN05)', () => {
    expect(calcularEmprestimo(base, [], '2026-01-31').estado).toBe('ACTIVA');
    expect(calcularEmprestimo(base, [], '2026-02-01').estado).toBe('EM_ATRASO');
  });

  it('dias de tolerância', () => {
    const e = { ...base, multa: { ...regra1pctDia, tolerancia: 3 } };
    expect(calcularEmprestimo(e, [], '2026-02-03').estado).toBe('ACTIVA');
    const r = calcularEmprestimo(e, [], '2026-02-04');
    expect(r.diasAtraso).toBe(1);
    expect(r.multaCents).toBe(10_000);
  });

  it('empréstimo cancelado não tem saldo', () => {
    const r = calcularEmprestimo({ ...base, estadoManual: 'CANCELADA' }, [], '2026-05-01');
    expect(r.estado).toBe('CANCELADA');
    expect(r.saldoCents).toBe(0);
  });

  it('estado manual prevalece', () => {
    expect(calcularEmprestimo({ ...base, estadoManual: 'INCOBRAVEL' }, [], '2026-05-01').estado).toBe('INCOBRAVEL');
  });
});

describe('Regras de multa', () => {
  it('tecto em % do capital (RN09)', () => {
    expect(multaNaData(1_000_000, '2026-01-31', { ...regra1pctDia, tectoPct: 10 }, '2026-03-31')).toBe(100_000);
  });
  it('por semana: semana iniciada conta', () => {
    const r: RegraMulta = { ...regra1pctDia, periodo: 'SEMANA', valor: 5 };
    expect(multaNaData(1_000_000, '2026-01-31', r, '2026-02-01')).toBe(50_000);
    expect(multaNaData(1_000_000, '2026-01-31', r, '2026-02-08')).toBe(100_000);
  });
  it('valor fixo único e percentagem única', () => {
    expect(multaNaData(1_000_000, '2026-01-31', { ...regra1pctDia, tipo: 'VALOR_FIXO_UNICO', valor: 750 }, '2026-02-20')).toBe(75_000);
    expect(multaNaData(1_000_000, '2026-01-31', { ...regra1pctDia, tipo: 'PERCENTAGEM_UNICA', valor: 15 }, '2026-02-20')).toBe(150_000);
  });
  it('perdão de multa', () => {
    const r = calcularEmprestimo({ ...base, multaPerdoadaCents: 30_000 }, [], '2026-02-05');
    expect(r.multaCents).toBe(20_000);
  });
});

describe('Pagamento superior ao saldo', () => {
  it('é detectado como excesso', () => {
    const r = calcularEmprestimo(base, [{ id: 'a', valorCents: 1_300_000, data: '2026-01-10' }], '2026-01-10');
    expect(r.excessoCents).toBe(100_000);
  });
});

describe('Crescimento', () => {
  it('80 000 → 100 000 = 25%', () => {
    expect(crescimento(10_000_000, 8_000_000)).toBe(25);
    expect(crescimento(5, 0)).toBeNull();
  });
});

describe('Multa mensal cobrada por dia', () => {
  const regra: RegraMulta = { tipo: 'PERCENTAGEM_MES_DIARIA', periodo: 'DIA', valor: 30, tectoPct: null, tolerancia: 0 };
  it('30% ao mês = 1% do capital por dia de atraso', () => {
    expect(multaNaData(1_000_000, '2026-01-31', regra, '2026-02-12')).toBe(120_000); // 12 dias
    expect(multaNaData(1_000_000, '2026-01-31', regra, '2026-03-02')).toBe(300_000); // 30 dias = 30%
    expect(multaNaData(1_000_000, '2026-01-31', regra, '2026-01-31')).toBe(0);
  });
  it('a percentagem é a que a empresa definir', () => {
    expect(multaNaData(1_000_000, '2026-01-31', { ...regra, valor: 15 }, '2026-02-10')).toBe(50_000); // 15% ÷ 30 × 10 dias
  });
});
