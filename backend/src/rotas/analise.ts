import { Router } from 'express';
import { z } from 'zod';
import { exigir, tem } from '../auth.js';
import { crescimento, diasEntre, somarDias } from '../calc.js';
import { prisma } from '../db.js';
import { capitalDaEmpresa, listarCalculados } from '../servicos/emprestimos.js';
import { cents, dDate, dStr, hoje, zData } from '../util.js';

export const analiseRouter = Router();

const ABERTOS = ['ACTIVA', 'PARCIALMENTE_PAGA', 'EM_ATRASO', 'RENEGOCIADA'];

/** Painel (RF29) + alertas resumidos. */
analiseRouter.get('/painel', exigir('CONSULTAR'), async (req, res) => {
  const h = hoje();
  const inicioMes = `${h.slice(0, 7)}-01`;
  const emps = await listarCalculados(req.ctx.empresaId, { estado: { not: 'CANCELADA' } });
  const abertos = emps.filter((e) => ABERTOS.includes(e.r.estado));
  const atraso = abertos.filter((e) => e.r.estado === 'EM_ATRASO');
  const aVencer = abertos.filter((e) => e.r.estado !== 'EM_ATRASO' && diasEntre(h, e.resumo.dataDevolucao) >= 0 && diasEntre(h, e.resumo.dataDevolucao) <= 7);
  const pagMes = await prisma.pagamento.findMany({
    where: { empresaId: req.ctx.empresaId, estado: { not: 'ANULADO' }, dataPagamento: { gte: dDate(inicioMes), lte: dDate(h) } },
    select: { valor: true, parteJuros: true, parteMulta: true },
  });
  const soma = (xs: number[]) => Math.round(xs.reduce((a, b) => a + b, 0) * 100) / 100;
  const cap = await capitalDaEmpresa(req.ctx.empresaId);
  // Líquido do mês = rendimento (juros + multas recebidos) − despesas do mês.
  const desp = await prisma.despesa.aggregate({ where: { empresaId: req.ctx.empresaId, data: { gte: dDate(inicioMes), lte: dDate(h) } }, _sum: { valor: true } });
  const despesasMes = desp._sum.valor ? cents(desp._sum.valor) / 100 : 0;
  const rendimentoMes = soma(pagMes.map((p) => (cents(p.parteJuros) + cents(p.parteMulta)) / 100));
  // As contas da empresa (rendimento, despesas, capital) só para quem pode ver a análise.
  const fin = tem(req, 'ANALISE_VER');
  const so = (v: number) => (fin ? v : null);
  res.json({
    hoje: h,
    capitalSocial: so(cap.socialCents / 100),
    capitalEmCirculacao: so(cap.emCirculacaoCents / 100),
    capitalDisponivel: so(cap.disponivelCents / 100),
    totalEmprestado: soma(emps.map((e) => e.resumo.capital)),
    aReceber: soma(abertos.map((e) => e.resumo.saldo)),
    emAtraso: soma(atraso.map((e) => e.resumo.saldo)),
    recebidoMes: so(soma(pagMes.map((p) => cents(p.valor) / 100))),
    rendimentoMes: so(rendimentoMes),
    despesasMes: so(despesasMes),
    liquidoMes: so(soma([rendimentoMes, -despesasMes])),
    emprestimosAbertos: abertos.length,
    devedoresEmAtraso: new Set(atraso.map((e) => e.raw.devedorId)).size,
    atrasos: atraso.sort((a, b) => b.r.diasAtraso - a.r.diasAtraso).slice(0, 8).map((e) => e.resumo),
    aVencer: aVencer.slice(0, 8).map((e) => e.resumo),
  });
});

/** Alertas: quem não pagou e o que vence nos próximos dias (RF33, RF34). */
analiseRouter.get('/alertas', exigir('CONSULTAR'), async (req, res) => {
  const { dias } = z.object({ dias: z.coerce.number().int().min(1).max(90).default(7) }).parse(req.query);
  const h = hoje();
  const emps = await listarCalculados(req.ctx.empresaId, { estado: { in: ABERTOS as never } });
  res.json({
    hoje: h,
    emAtraso: emps.filter((e) => e.r.estado === 'EM_ATRASO').sort((a, b) => b.r.diasAtraso - a.r.diasAtraso).map((e) => e.resumo),
    aVencer: emps
      .filter((e) => e.r.estado !== 'EM_ATRASO' && e.r.saldoCents > 0)
      .filter((e) => {
        const falta = diasEntre(h, e.resumo.dataDevolucao);
        return falta >= 0 && falta <= dias;
      })
      .map((e) => ({ ...e.resumo, diasRestantes: diasEntre(h, e.resumo.dataDevolucao) })),
  });
});

function mesesEntre(de: string, ate: string): string[] {
  const out: string[] = [];
  let [y, m] = de.slice(0, 7).split('-').map(Number);
  const [y2, m2] = ate.slice(0, 7).split('-').map(Number);
  while (y < y2 || (y === y2 && m <= m2)) {
    out.push(`${y}-${String(m).padStart(2, '0')}`);
    m++;
    if (m > 12) {
      m = 1;
      y++;
    }
  }
  return out;
}

/** Análise e facturação (RF30–RF32). */
analiseRouter.get('/analise', exigir('ANALISE_VER'), async (req, res) => {
  const h = hoje();
  const q = z
    .object({
      de: zData.default(`${h.slice(0, 4)}-01-01`),
      ate: zData.default(h),
      grupoId: z.string().optional(),
      utilizadorId: z.string().optional(),
    })
    .parse(req.query);
  const dur = diasEntre(q.de, q.ate) + 1;
  const antAte = somarDias(q.de, -1);
  const antDe = somarDias(antAte, -(dur - 1));
  const empresaId = req.ctx.empresaId;

  const filtroDevedor = q.grupoId ? { devedor: { grupoId: q.grupoId === 'sem' ? null : q.grupoId } } : {};
  const [pagamentos, emprestimos] = await Promise.all([
    prisma.pagamento.findMany({
      where: {
        empresaId,
        estado: { not: 'ANULADO' },
        dataPagamento: { gte: dDate(antDe), lte: dDate(q.ate) },
        ...(q.utilizadorId ? { registadoPorId: q.utilizadorId } : {}),
        emprestimo: filtroDevedor,
      },
      select: {
        dataPagamento: true,
        valor: true,
        parteCapital: true,
        parteJuros: true,
        parteMulta: true,
        registadoPor: { select: { id: true, nome: true } },
        emprestimo: { select: { devedor: { select: { grupo: { select: { id: true, nome: true } } } } } },
      },
    }),
    prisma.emprestimo.findMany({
      where: {
        empresaId,
        estado: { not: 'CANCELADA' },
        dataEmprestimo: { gte: dDate(antDe), lte: dDate(q.ate) },
        ...(q.utilizadorId ? { criadoPorId: q.utilizadorId } : {}),
        ...filtroDevedor,
      },
      select: {
        dataEmprestimo: true,
        capital: true,
        devedorId: true,
        criadoPor: { select: { id: true, nome: true } },
        devedor: { select: { criadoEm: true, grupo: { select: { id: true, nome: true } } } },
      },
    }),
  ]);

  const noPeriodo = (d: Date, de: string, ate: string) => {
    const s = dStr(d);
    return s >= de && s <= ate;
  };
  const somaPag = (lista: typeof pagamentos) => {
    const t = { total: 0, capital: 0, juros: 0, multas: 0 };
    for (const p of lista) {
      t.total += cents(p.valor);
      t.capital += cents(p.parteCapital);
      t.juros += cents(p.parteJuros);
      t.multas += cents(p.parteMulta);
    }
    return t;
  };
  const pagAct = pagamentos.filter((p) => noPeriodo(p.dataPagamento, q.de, q.ate));
  const pagAnt = pagamentos.filter((p) => noPeriodo(p.dataPagamento, antDe, antAte));
  const empAct = emprestimos.filter((e) => noPeriodo(e.dataEmprestimo, q.de, q.ate));
  const empAnt = emprestimos.filter((e) => noPeriodo(e.dataEmprestimo, antDe, antAte));
  const fAct = somaPag(pagAct);
  const fAnt = somaPag(pagAnt);
  const capAct = empAct.reduce((s, e) => s + cents(e.capital), 0);
  const capAnt = empAnt.reduce((s, e) => s + cents(e.capital), 0);
  const novosAct = new Set(empAct.filter((e) => noPeriodo(new Date(e.devedor.criadoEm.toISOString().slice(0, 10)), q.de, q.ate)).map((e) => e.devedorId)).size;

  // Fotografia actual da carteira (valor a receber, em atraso, incumprimento)
  const carteira = await listarCalculados(empresaId, {
    estado: { in: ABERTOS as never },
    ...(q.utilizadorId ? { criadoPorId: q.utilizadorId } : {}),
    ...filtroDevedor,
  });
  const aReceber = carteira.reduce((s, e) => s + e.r.saldoCents, 0);
  const emAtraso = carteira.filter((e) => e.r.estado === 'EM_ATRASO').reduce((s, e) => s + e.r.saldoCents, 0);

  const u = (c: number) => c / 100;
  const meses = mesesEntre(q.de, q.ate).map((mes) => {
    const pm = somaPag(pagAct.filter((p) => dStr(p.dataPagamento).startsWith(mes)));
    return {
      mes,
      emprestado: u(empAct.filter((e) => dStr(e.dataEmprestimo).startsWith(mes)).reduce((s, e) => s + cents(e.capital), 0)),
      facturacao: u(pm.total),
      capital: u(pm.capital),
      juros: u(pm.juros),
      multas: u(pm.multas),
    };
  });
  const mesesComCrescimento = meses.map((m, i) => ({
    ...m,
    crescimento: i === 0 ? null : crescimento(Math.round(m.facturacao * 100), Math.round(meses[i - 1].facturacao * 100)),
  }));

  const agrupar = <K extends string>(chave: (x: { grupo: string; colab: string }) => K) => {
    const mapa = new Map<string, { nome: string; emprestado: number; facturacao: number; rendimento: number }>();
    const obter = (k: string) => mapa.get(k) ?? mapa.set(k, { nome: k, emprestado: 0, facturacao: 0, rendimento: 0 }).get(k)!;
    for (const e of empAct) obter(chave({ grupo: e.devedor.grupo?.nome ?? 'Sem grupo', colab: e.criadoPor.nome })).emprestado += cents(e.capital);
    for (const p of pagAct) {
      const o = obter(chave({ grupo: p.emprestimo.devedor.grupo?.nome ?? 'Sem grupo', colab: p.registadoPor.nome }));
      o.facturacao += cents(p.valor);
      o.rendimento += cents(p.parteJuros) + cents(p.parteMulta);
    }
    return [...mapa.values()].map((x) => ({ ...x, emprestado: u(x.emprestado), facturacao: u(x.facturacao), rendimento: u(x.rendimento) })).sort((a, b) => b.facturacao - a.facturacao);
  };

  res.json({
    periodo: { de: q.de, ate: q.ate },
    anterior: { de: antDe, ate: antAte },
    kpis: {
      capitalEmprestado: { valor: u(capAct), anterior: u(capAnt), crescimento: crescimento(capAct, capAnt) },
      facturacao: { valor: u(fAct.total), anterior: u(fAnt.total), crescimento: crescimento(fAct.total, fAnt.total) },
      capitalRecuperado: { valor: u(fAct.capital), anterior: u(fAnt.capital), crescimento: crescimento(fAct.capital, fAnt.capital) },
      juros: { valor: u(fAct.juros), anterior: u(fAnt.juros), crescimento: crescimento(fAct.juros, fAnt.juros) },
      multas: { valor: u(fAct.multas), anterior: u(fAnt.multas), crescimento: crescimento(fAct.multas, fAnt.multas) },
      rendimento: {
        valor: u(fAct.juros + fAct.multas),
        anterior: u(fAnt.juros + fAnt.multas),
        crescimento: crescimento(fAct.juros + fAct.multas, fAnt.juros + fAnt.multas),
      },
      aReceber: u(aReceber),
      emAtraso: u(emAtraso),
      taxaIncumprimento: aReceber > 0 ? Math.round((emAtraso / aReceber) * 1000) / 10 : 0,
      devedoresActivos: new Set(carteira.map((e) => e.raw.devedorId)).size,
      novosDevedores: novosAct,
      emprestimosConcedidos: empAct.length,
    },
    meses: mesesComCrescimento,
    porGrupo: agrupar((x) => x.grupo),
    porColaborador: agrupar((x) => x.colab),
  });
});

analiseRouter.get('/auditoria', exigir('AUDITORIA_VER'), async (req, res) => {
  const q = z
    .object({
      pagina: z.coerce.number().int().min(1).default(1),
      entidade: z.string().optional(),
      entidadeId: z.string().optional(),
      utilizadorId: z.string().optional(),
    })
    .parse(req.query);
  const where = {
    empresaId: req.ctx.empresaId,
    ...(q.entidade ? { entidade: q.entidade } : {}),
    ...(q.entidadeId ? { entidadeId: q.entidadeId } : {}),
    ...(q.utilizadorId ? { utilizadorId: q.utilizadorId } : {}),
  };
  const [total, registos] = await Promise.all([
    prisma.auditoria.count({ where }),
    prisma.auditoria.findMany({
      where,
      orderBy: { dataHora: 'desc' },
      skip: (q.pagina - 1) * 50,
      take: 50,
      include: { utilizador: { select: { nome: true } } },
    }),
  ]);
  res.json({ total, pagina: q.pagina, paginas: Math.ceil(total / 50), registos: registos.map((r) => ({ ...r, utilizador: r.utilizador?.nome ?? 'Sistema' })) });
});
