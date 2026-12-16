import { Router, type Request } from 'express';
import { z } from 'zod';
import { auditar } from '../auditoria.js';
import { exigir } from '../auth.js';
import { prisma } from '../db.js';
import { calcular, listarCalculados } from '../servicos/emprestimos.js';
import { campos, finalizar, novoPdf, seccao, tabela } from '../servicos/pdf.js';
import { cents, dStr, fmtData, fmtMoeda, hoje, notFound, num } from '../util.js';

export const relatoriosRouter = Router();

export const ESTADO_LABEL: Record<string, string> = {
  ACTIVA: 'Activa',
  PARCIALMENTE_PAGA: 'Parcialmente paga',
  EM_ATRASO: 'Em atraso',
  RENEGOCIADA: 'Renegociada',
  LIQUIDADA: 'Liquidada',
  INCOBRAVEL: 'Incobrável',
  CANCELADA: 'Cancelada',
};

function agora() {
  return new Date().toLocaleString('pt-PT', { timeZone: process.env.TZ_NEGOCIO ?? 'Africa/Maputo' });
}

async function cabecalhoEmpresa(req: Request) {
  return prisma.empresa.findUniqueOrThrow({ where: { id: req.ctx.empresaId } });
}

const slug = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').toLowerCase();

/** PDF individual: histórico completo de um devedor (RF39). */
relatoriosRouter.get('/devedores/:id/pdf', exigir('PDF_DESCARREGAR'), async (req, res) => {
  const q = z.object({ de: z.string().optional(), ate: z.string().optional() }).parse(req.query);
  const d = await prisma.devedor.findFirst({ where: { id: String(req.params.id), empresaId: req.ctx.empresaId }, include: { grupo: true } });
  if (!d) throw notFound('Devedor');
  const empresa = await cabecalhoEmpresa(req);
  const m = (v: number) => fmtMoeda(Math.round(v * 100), empresa.moeda);
  let emps = await listarCalculados(req.ctx.empresaId, { devedorId: d.id });
  if (q.de) emps = emps.filter((e) => e.resumo.dataEmprestimo >= q.de!);
  if (q.ate) emps = emps.filter((e) => e.resumo.dataEmprestimo <= q.ate!);
  emps.sort((a, b) => (a.resumo.dataEmprestimo < b.resumo.dataEmprestimo ? -1 : 1));

  const doc = novoPdf(res, {
    empresa,
    titulo: `Histórico do devedor — ${d.nomeCompleto}`,
    subtitulo: q.de || q.ate ? `Período: ${q.de ? fmtData(q.de) : 'início'} a ${q.ate ? fmtData(q.ate) : 'hoje'}` : `Situação em ${fmtData(hoje())}`,
    geradoPor: req.ctx.nome,
    geradoEm: agora(),
    nomeFicheiro: `historico-${slug(d.nomeCompleto)}.pdf`,
  });

  seccao(doc, 'Identificação');
  campos(doc, [
    ['Nome', d.nomeCompleto],
    ['Documento', d.documentoIdentificacao ?? ''],
    ['Telefone', d.telefone ?? ''],
    ['Email', d.email ?? ''],
    ['Morada', d.morada ?? ''],
    ['Grupo', d.grupo?.nome ?? 'Sem grupo'],
  ]);

  const contam = emps.filter((e) => e.r.estado !== 'CANCELADA');
  const soma = (f: (x: (typeof emps)[number]) => number) => contam.reduce((s, e) => s + f(e), 0);
  seccao(doc, 'Resumo');
  tabela(
    doc,
    [
      { titulo: 'Emprestado', largura: 0.2, alinhar: 'right' },
      { titulo: 'Juros', largura: 0.2, alinhar: 'right' },
      { titulo: 'Multas', largura: 0.2, alinhar: 'right' },
      { titulo: 'Pago', largura: 0.2, alinhar: 'right' },
      { titulo: 'Saldo em dívida', largura: 0.2, alinhar: 'right' },
    ],
    [[
      m(soma((e) => e.resumo.capital)),
      m(soma((e) => e.resumo.juros)),
      m(soma((e) => e.resumo.multa)),
      m(soma((e) => e.resumo.pago)),
      m(contam.filter((e) => e.r.estado !== 'INCOBRAVEL').reduce((s, e) => s + e.resumo.saldo, 0)),
    ]],
  );

  for (const e of emps) {
    const r = e.resumo;
    seccao(doc, `Empréstimo de ${fmtData(r.dataEmprestimo)} — ${ESTADO_LABEL[r.estado]}`);
    campos(doc, [
      ['Valor emprestado', m(r.capital)],
      ['Taxa de juro', `${r.taxaJuro}%`],
      ['Juros', m(r.juros)],
      ['Data de devolução', fmtData(r.dataDevolucao)],
      ['Dias de atraso', String(r.diasAtraso)],
      ['Aumento pela demora', m(r.multa)],
      ['Total da dívida', m(r.totalDivida)],
      ['Já pago', m(r.pago)],
      ['Saldo em dívida', m(r.saldo)],
      ['Registado por', `${r.criadoPor ?? ''}`],
    ]);
    const pags = e.raw.pagamentos.filter((p) => p.estado !== 'ANULADO').sort((a, b) => +a.dataPagamento - +b.dataPagamento);
    if (pags.length) {
      tabela(
        doc,
        [
          { titulo: 'Data', largura: 0.14 },
          { titulo: 'Recibo', largura: 0.1 },
          { titulo: 'Meio', largura: 0.16 },
          { titulo: 'Valor', largura: 0.15, alinhar: 'right' },
          { titulo: 'Multa', largura: 0.15, alinhar: 'right' },
          { titulo: 'Juros', largura: 0.15, alinhar: 'right' },
          { titulo: 'Capital', largura: 0.15, alinhar: 'right' },
        ],
        pags.map((p) => [
          fmtData(dStr(p.dataPagamento)),
          `#${p.numeroRecibo}`,
          p.meioPagamento,
          m(num(p.valor)!),
          m(num(p.parteMulta)!),
          m(num(p.parteJuros)!),
          m(num(p.parteCapital)!),
        ]),
      );
    } else {
      doc.font('Helvetica-Oblique').fontSize(8.5).fillColor('#666').text('Sem pagamentos registados.').fillColor('#000').moveDown(0.6);
    }
  }
  finalizar(doc);
  await auditar(req, { accao: 'DESCARREGAR_PDF', entidade: 'Devedor', entidadeId: d.id, detalhe: 'Histórico individual' });
});

const zFiltroLista = z.object({
  grupoId: z.string().optional(),
  estado: z.string().optional(),
  de: z.string().optional(),
  ate: z.string().optional(),
});

/** Linhas agregadas por devedor com dívida, com os filtros da lista colectiva. */
async function linhasDevedores(req: Request) {
  const q = zFiltroLista.parse(req.query);
  let emps = await listarCalculados(req.ctx.empresaId, {
    estado: { in: ['ACTIVA', 'PARCIALMENTE_PAGA', 'EM_ATRASO', 'RENEGOCIADA'] },
    ...(q.grupoId ? { devedor: { grupoId: q.grupoId === 'sem' ? null : q.grupoId } } : {}),
  });
  const estados = q.estado ? q.estado.split(',') : null;
  if (estados) emps = emps.filter((e) => estados.includes(e.r.estado));
  if (q.de) emps = emps.filter((e) => e.resumo.dataEmprestimo >= q.de!);
  if (q.ate) emps = emps.filter((e) => e.resumo.dataEmprestimo <= q.ate!);
  emps = emps.filter((e) => e.r.saldoCents > 0);
  const porDevedor = new Map<string, { nome: string; grupo: string; telefone: string; n: number; diasAtraso: number; capital: number; saldo: number; estado: string }>();
  for (const e of emps) {
    const d = e.raw.devedor;
    const l = porDevedor.get(d.id) ?? { nome: d.nomeCompleto, grupo: d.grupo?.nome ?? '—', telefone: d.telefone ?? '', n: 0, diasAtraso: 0, capital: 0, saldo: 0, estado: 'Em dia' };
    l.n++;
    l.diasAtraso = Math.max(l.diasAtraso, e.r.diasAtraso);
    l.capital += e.r.capitalCents;
    l.saldo += e.r.saldoCents;
    if (e.r.estado === 'EM_ATRASO') l.estado = 'Em atraso';
    porDevedor.set(d.id, l);
  }
  return { q, linhas: [...porDevedor.values()].sort((a, b) => b.saldo - a.saldo) };
}

/** PDF colectivo: lista de devedores com dívida (RF40). */
relatoriosRouter.get('/relatorios/devedores/pdf', exigir('PDF_DESCARREGAR'), async (req, res) => {
  const { q, linhas } = await linhasDevedores(req);
  const empresa = await cabecalhoEmpresa(req);
  const grupo = q.grupoId && q.grupoId !== 'sem' ? await prisma.grupo.findFirst({ where: { id: q.grupoId, empresaId: req.ctx.empresaId } }) : null;
  const filtros = [
    grupo ? `Grupo: ${grupo.nome}` : q.grupoId === 'sem' ? 'Sem grupo' : null,
    q.estado ? `Estado: ${q.estado.split(',').map((s) => ESTADO_LABEL[s] ?? s).join(', ')}` : null,
    q.de || q.ate ? `Empréstimos de ${q.de ? fmtData(q.de) : 'início'} a ${q.ate ? fmtData(q.ate) : 'hoje'}` : null,
  ].filter(Boolean);
  const doc = novoPdf(
    res,
    {
      empresa,
      titulo: 'Lista de devedores com dívida',
      subtitulo: `Situação em ${fmtData(hoje())}${filtros.length ? ' · ' + filtros.join(' · ') : ''}`,
      geradoPor: req.ctx.nome,
      geradoEm: agora(),
      nomeFicheiro: `lista-devedores-${hoje()}.pdf`,
    },
    { landscape: true },
  );
  const m = (c: number) => fmtMoeda(c, empresa.moeda);
  tabela(
    doc,
    [
      { titulo: 'Devedor', largura: 0.25 },
      { titulo: 'Grupo', largura: 0.15 },
      { titulo: 'Telefone', largura: 0.12 },
      { titulo: 'Empréstimos', largura: 0.08, alinhar: 'center' },
      { titulo: 'Situação', largura: 0.1 },
      { titulo: 'Dias atraso', largura: 0.08, alinhar: 'center' },
      { titulo: 'Saldo em dívida', largura: 0.22, alinhar: 'right' },
    ],
    [
      ...linhas.map((l) => [l.nome, l.grupo, l.telefone, l.n, l.estado, l.diasAtraso || '—', m(l.saldo)]),
      ['TOTAL', '', '', linhas.reduce((s, l) => s + l.n, 0), '', '', m(linhas.reduce((s, l) => s + l.saldo, 0))],
    ],
    { negritoUltima: true },
  );
  finalizar(doc);
  await auditar(req, { accao: 'DESCARREGAR_PDF', entidade: 'Devedor', detalhe: `Lista colectiva (${linhas.length} devedores)` });
});

/** Exportação da lista em folha de cálculo (CSV, abre no Excel) — RF42. */
relatoriosRouter.get('/relatorios/devedores/csv', exigir('PDF_DESCARREGAR'), async (req, res) => {
  const { linhas } = await linhasDevedores(req);
  const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  const csv = [
    ['Devedor', 'Grupo', 'Telefone', 'Empréstimos', 'Situação', 'Dias de atraso', 'Capital', 'Saldo em dívida'].map(esc).join(';'),
    ...linhas.map((l) => [l.nome, l.grupo, l.telefone, l.n, l.estado, l.diasAtraso, (l.capital / 100).toFixed(2).replace('.', ','), (l.saldo / 100).toFixed(2).replace('.', ',')].map(esc).join(';')),
  ].join('\r\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="devedores-${hoje()}.csv"`);
  res.send('﻿' + csv);
  await auditar(req, { accao: 'EXPORTAR_CSV', entidade: 'Devedor', detalhe: `Lista (${linhas.length} devedores)` });
});

/** Recibo de pagamento (RF27). */
relatoriosRouter.get('/pagamentos/:id/recibo', exigir('CONSULTAR'), async (req, res) => {
  const p = await prisma.pagamento.findFirst({
    where: { id: String(req.params.id), empresaId: req.ctx.empresaId },
    include: { registadoPor: true, emprestimo: { include: { devedor: true, pagamentos: true } } },
  });
  if (!p) throw notFound('Pagamento');
  const empresa = await cabecalhoEmpresa(req);
  const e = p.emprestimo;
  // Saldo imediatamente após este pagamento
  const ate = e.pagamentos.filter(
    (x) => x.estado !== 'ANULADO' && (+x.dataPagamento < +p.dataPagamento || (+x.dataPagamento === +p.dataPagamento && +x.registadoEm <= +p.registadoEm)),
  );
  const r = calcular({ ...e, pagamentos: ate }, dStr(p.dataPagamento));
  const m = (c: number) => fmtMoeda(c, empresa.moeda);
  const doc = novoPdf(res, {
    empresa,
    titulo: `Recibo de pagamento n.º ${p.numeroRecibo}${p.estado === 'ANULADO' ? ' — ANULADO' : ''}`,
    subtitulo: `Data do pagamento: ${fmtData(dStr(p.dataPagamento))}`,
    geradoPor: req.ctx.nome,
    geradoEm: agora(),
    nomeFicheiro: `recibo-${p.numeroRecibo}.pdf`,
  });
  campos(doc, [
    ['Recebemos de', e.devedor.nomeCompleto],
    ['Documento', e.devedor.documentoIdentificacao ?? ''],
    ['Valor recebido', m(cents(p.valor))],
    ['Meio de pagamento', `${p.meioPagamento}${p.referencia ? ` (ref. ${p.referencia})` : ''}`],
    ['Empréstimo de', fmtData(dStr(e.dataEmprestimo))],
    ['Valor emprestado', m(cents(e.capital))],
  ]);
  tabela(
    doc,
    [
      { titulo: 'Imputação do pagamento', largura: 0.6 },
      { titulo: 'Valor', largura: 0.4, alinhar: 'right' },
    ],
    [
      ['Multa', m(cents(p.parteMulta))],
      ['Juros', m(cents(p.parteJuros))],
      ['Capital', m(cents(p.parteCapital))],
      ['Saldo em dívida após este pagamento', m(r.saldoCents)],
    ],
    { negritoUltima: true },
  );
  doc.moveDown(2);
  doc.font('Helvetica').fontSize(9).text(`Recebido por: ${p.registadoPor.nome}`);
  doc.moveDown(3);
  doc.text('_______________________________', { align: 'right' });
  doc.text('Assinatura', { align: 'right' });
  finalizar(doc);
});
