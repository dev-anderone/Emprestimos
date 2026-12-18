import ExcelJS from 'exceljs';
import { Router, type Request } from 'express';
import { z } from 'zod';
import { auditar } from '../auditoria.js';
import { exigir } from '../auth.js';
import { prisma } from '../db.js';
import { calcular, listarCalculados } from '../servicos/emprestimos.js';
import { assinaturas, caixas, campos, destaque, finalizar, marcaDeAgua, nota, novoPdf, OURO, ROXO, seccao, tabela, valorPorExtenso } from '../servicos/pdf.js';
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
  const hora = new Date().toLocaleTimeString('pt-PT', { timeZone: process.env.TZ_NEGOCIO ?? 'Africa/Maputo', hour: '2-digit', minute: '2-digit' });
  return `${fmtData(hoje())} às ${hora}`;
}

async function cabecalhoEmpresa(req: Request) {
  return prisma.empresa.findUniqueOrThrow({ where: { id: req.ctx.empresaId } });
}

const slug = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').toLowerCase();
const numDoc = (n: number) => `N.º ${String(n).padStart(6, '0')}`;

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
    documento: 'Histórico do devedor',
    detalhes: [q.de || q.ate ? `Empréstimos de ${q.de ? fmtData(q.de) : 'início'} a ${q.ate ? fmtData(q.ate) : 'hoje'}` : `Situação em ${fmtData(hoje())}`],
    titulo: d.nomeCompleto,
    subtitulo: d.grupo?.nome ?? undefined,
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
  caixas(doc, [
    { rotulo: 'Emprestado', valor: m(soma((e) => e.resumo.capital)) },
    { rotulo: 'Juros', valor: m(soma((e) => e.resumo.juros)) },
    { rotulo: 'Multas', valor: m(soma((e) => e.resumo.multa)) },
    { rotulo: 'Pago', valor: m(soma((e) => e.resumo.pago)) },
    { rotulo: 'Saldo em dívida', valor: m(contam.filter((e) => !['INCOBRAVEL', 'LIQUIDADA'].includes(e.r.estado)).reduce((s, e) => s + e.resumo.saldo, 0)), forte: true },
  ]);

  if (!emps.length) nota(doc, 'Sem empréstimos neste período.');
  emps.forEach((e, i) => {
    const r = e.resumo;
    seccao(doc, `Empréstimo ${i + 1} — ${fmtData(r.dataEmprestimo)} — ${ESTADO_LABEL[r.estado]}`);
    campos(doc, [
      ['Valor emprestado', m(r.capital)],
      ['Data de devolução', fmtData(r.dataDevolucao)],
      [`Juros (${r.taxaJuro}%)`, m(r.juros)],
      ['Dias de atraso', String(r.diasAtraso)],
      ['Multa', m(r.multa)],
      ['Total da dívida', m(r.totalDivida)],
      ['Já pago', m(r.pago)],
      ['Saldo em dívida', m(r.saldo)],
    ]);
    const pags = e.raw.pagamentos.filter((p) => p.estado !== 'ANULADO').sort((a, b) => +a.dataPagamento - +b.dataPagamento || +a.registadoEm - +b.registadoEm);
    tabela(
      doc,
      [
        { titulo: 'Data', largura: 0.14 },
        { titulo: 'Recibo', largura: 0.12 },
        { titulo: 'Meio de pagamento', largura: 0.2 },
        { titulo: 'Valor', largura: 0.15, alinhar: 'right' },
        { titulo: 'Multa', largura: 0.13, alinhar: 'right' },
        { titulo: 'Juros', largura: 0.13, alinhar: 'right' },
        { titulo: 'Capital', largura: 0.13, alinhar: 'right' },
      ],
      [
        ...pags.map((p) => [fmtData(dStr(p.dataPagamento)), numDoc(p.numeroRecibo), p.meioPagamento, m(num(p.valor)!), m(num(p.parteMulta)!), m(num(p.parteJuros)!), m(num(p.parteCapital)!)]),
        ...(pags.length ? [['Total pago', '', '', m(r.pago), m(r.pagoMulta), m(r.pagoJuros), m(r.pagoCapital)]] : []),
      ],
      { negritoUltima: pags.length > 0, vazio: 'Sem pagamentos registados.' },
    );
  });
  finalizar(doc);
  await auditar(req, { accao: 'DESCARREGAR_PDF', entidade: 'Devedor', entidadeId: d.id, detalhe: 'Histórico individual' });
});

const zFiltroLista = z.object({
  grupoId: z.string().optional(),
  estado: z.string().optional(),
  de: z.string().optional(),
  ate: z.string().optional(),
});

/** Linhas agregadas por devedor, com os filtros da lista colectiva, e a descrição desses filtros. */
async function linhasDevedores(req: Request) {
  const q = zFiltroLista.parse(req.query);
  const estados = q.estado ? q.estado.split(',') : null;
  const liquidados = !!estados?.includes('LIQUIDADA');
  let emps = await listarCalculados(req.ctx.empresaId, {
    estado: liquidados ? { not: 'CANCELADA' } : { in: ['ACTIVA', 'PARCIALMENTE_PAGA', 'EM_ATRASO', 'RENEGOCIADA'] },
    ...(q.grupoId ? { devedor: { grupoId: q.grupoId === 'sem' ? null : q.grupoId } } : {}),
  });
  if (estados) emps = emps.filter((e) => estados.includes(e.r.estado));
  if (q.de) emps = emps.filter((e) => e.resumo.dataEmprestimo >= q.de!);
  if (q.ate) emps = emps.filter((e) => e.resumo.dataEmprestimo <= q.ate!);
  if (!liquidados) emps = emps.filter((e) => e.r.saldoCents > 0);
  const porDevedor = new Map<string, { nome: string; documento: string; grupo: string; telefone: string; n: number; diasAtraso: number; capital: number; pago: number; saldo: number; estado: string }>();
  for (const e of emps) {
    const d = e.raw.devedor;
    const l = porDevedor.get(d.id) ?? { nome: d.nomeCompleto, documento: '', grupo: d.grupo?.nome ?? '—', telefone: d.telefone ?? '', n: 0, diasAtraso: 0, capital: 0, pago: 0, saldo: 0, estado: e.r.estado === 'LIQUIDADA' ? 'Liquidado' : 'Em dia' };
    l.n++;
    l.diasAtraso = Math.max(l.diasAtraso, e.r.estado === 'LIQUIDADA' ? 0 : e.r.diasAtraso);
    l.capital += e.r.capitalCents;
    l.pago += e.r.pagoCents;
    l.saldo += e.r.saldoCents;
    if (e.r.estado === 'EM_ATRASO') l.estado = 'Em atraso';
    else if (e.r.estado !== 'LIQUIDADA' && l.estado === 'Liquidado') l.estado = 'Em dia';
    porDevedor.set(d.id, l);
  }
  const grupo = q.grupoId && q.grupoId !== 'sem' ? await prisma.grupo.findFirst({ where: { id: q.grupoId, empresaId: req.ctx.empresaId } }) : null;
  const filtros = [
    grupo ? `Grupo: ${grupo.nome}` : q.grupoId === 'sem' ? 'Sem grupo' : null,
    q.estado ? `Situação: ${q.estado.split(',').map((s) => ESTADO_LABEL[s] ?? s).join(', ')}` : null,
    q.de || q.ate ? `Empréstimos de ${q.de ? fmtData(q.de) : 'início'} a ${q.ate ? fmtData(q.ate) : 'hoje'}` : null,
  ].filter((x): x is string => !!x);
  const linhas = [...porDevedor.values()].sort((a, b) => b.saldo - a.saldo || a.nome.localeCompare(b.nome, 'pt'));
  return {
    titulo: liquidados ? 'Lista de devedores' : 'Lista de devedores com dívida',
    filtros,
    linhas,
    totais: {
      emprestimos: linhas.reduce((s, l) => s + l.n, 0),
      capital: linhas.reduce((s, l) => s + l.capital, 0),
      pago: linhas.reduce((s, l) => s + l.pago, 0),
      saldo: linhas.reduce((s, l) => s + l.saldo, 0),
      emAtraso: linhas.filter((l) => l.estado === 'Em atraso').length,
    },
  };
}

/** PDF colectivo: lista de devedores (RF40). */
relatoriosRouter.get('/relatorios/devedores/pdf', exigir('PDF_DESCARREGAR'), async (req, res) => {
  const { titulo, filtros, linhas, totais } = await linhasDevedores(req);
  const empresa = await cabecalhoEmpresa(req);
  const doc = novoPdf(
    res,
    {
      empresa,
      documento: titulo,
      detalhes: [`Situação em ${fmtData(hoje())}`],
      subtitulo: filtros.length ? filtros.join('  ·  ') : undefined,
      geradoPor: req.ctx.nome,
      geradoEm: agora(),
      nomeFicheiro: `lista-devedores-${hoje()}.pdf`,
    },
    { landscape: true },
  );
  const m = (c: number) => fmtMoeda(c, empresa.moeda);
  caixas(doc, [
    { rotulo: 'Devedores', valor: String(linhas.length) },
    { rotulo: 'Empréstimos', valor: String(totais.emprestimos) },
    { rotulo: 'Em atraso', valor: String(totais.emAtraso) },
    { rotulo: 'Valor emprestado', valor: m(totais.capital) },
    { rotulo: 'Já pago', valor: m(totais.pago) },
    { rotulo: 'Saldo em dívida', valor: m(totais.saldo), forte: true },
  ]);
  tabela(
    doc,
    [
      { titulo: 'N.º', largura: 0.04, alinhar: 'center' },
      { titulo: 'Devedor', largura: 0.2 },
      { titulo: 'Grupo', largura: 0.17 },
      { titulo: 'Telefone', largura: 0.12 },
      { titulo: 'Empr.', largura: 0.05, alinhar: 'center' },
      { titulo: 'Situação', largura: 0.08 },
      { titulo: 'Atraso (dias)', largura: 0.09, alinhar: 'center' },
      { titulo: 'Emprestado', largura: 0.12, alinhar: 'right' },
      { titulo: 'Saldo em dívida', largura: 0.13, alinhar: 'right' },
    ],
    [
      ...linhas.map((l, i) => [i + 1, l.nome, l.grupo, l.telefone || '—', l.n, l.estado, l.diasAtraso || '—', m(l.capital), m(l.saldo)]),
      ...(linhas.length ? [['', 'TOTAL', '', '', totais.emprestimos, '', '', m(totais.capital), m(totais.saldo)]] : []),
    ],
    { negritoUltima: linhas.length > 0, vazio: 'Nenhum devedor com estes filtros.' },
  );
  finalizar(doc);
  await auditar(req, { accao: 'DESCARREGAR_PDF', entidade: 'Devedor', detalhe: `Lista colectiva (${linhas.length} devedores)` });
});

const argb = (hex: string) => `FF${hex.slice(1).toUpperCase()}`;

/** Lista de devedores em Excel (.xlsx), pronta a filtrar, somar e imprimir — RF42. */
relatoriosRouter.get('/relatorios/devedores/xlsx', exigir('PDF_DESCARREGAR'), async (req, res) => {
  const { titulo, filtros, linhas, totais } = await linhasDevedores(req);
  const empresa = await cabecalhoEmpresa(req);
  const wb = new ExcelJS.Workbook();
  wb.creator = empresa.nome;
  wb.created = new Date();
  const ws = wb.addWorksheet('Devedores', {
    pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.6, header: 0.3, footer: 0.3 } },
    headerFooter: { oddFooter: `&L&8${empresa.nome} — emitido em ${agora()} por ${req.ctx.nome}&R&8Página &P de &N` },
    views: [{ state: 'frozen', ySplit: 5, showGridLines: false }],
  });
  const colunas = [
    { titulo: 'N.º', largura: 6 },
    { titulo: 'Devedor', largura: 34 },
    { titulo: 'Grupo', largura: 24 },
    { titulo: 'Telefone', largura: 18 },
    { titulo: 'Empréstimos', largura: 13 },
    { titulo: 'Situação', largura: 13 },
    { titulo: 'Dias de atraso', largura: 14 },
    { titulo: `Emprestado (${empresa.moeda})`, largura: 20 },
    { titulo: `Já pago (${empresa.moeda})`, largura: 20 },
    { titulo: `Saldo em dívida (${empresa.moeda})`, largura: 22 },
  ];
  ws.columns = colunas.map((c) => ({ width: c.largura }));
  const ultimaCol = 'J';

  // Cabeçalho do documento.
  ws.mergeCells(`A1:${ultimaCol}1`);
  ws.getCell('A1').value = empresa.nome;
  ws.getCell('A1').font = { bold: true, size: 16, color: { argb: argb(ROXO) } };
  ws.getRow(1).height = 24;
  ws.mergeCells(`A2:${ultimaCol}2`);
  ws.getCell('A2').value = [empresa.nuit && `NUIT ${empresa.nuit}`, empresa.endereco, empresa.telefone && `Tel. ${empresa.telefone}`, empresa.email].filter(Boolean).join('  ·  ');
  ws.getCell('A2').font = { size: 9, color: { argb: 'FF666666' } };
  ws.mergeCells(`A3:${ultimaCol}3`);
  ws.getCell('A3').value = `${titulo} — situação em ${fmtData(hoje())}${filtros.length ? `  ·  ${filtros.join('  ·  ')}` : ''}`;
  ws.getCell('A3').font = { bold: true, size: 11 };
  ws.getCell('A3').border = { bottom: { style: 'medium', color: { argb: argb(OURO) } } };
  for (const c of 'BCDEFGHIJ') ws.getCell(`${c}3`).border = { bottom: { style: 'medium', color: { argb: argb(OURO) } } };
  ws.getRow(3).height = 20;

  // Cabeçalho da tabela.
  const cab = ws.getRow(5);
  cab.values = colunas.map((c) => c.titulo);
  cab.height = 22;
  cab.eachCell((cell, col) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: argb(ROXO) } };
    cell.alignment = { vertical: 'middle', horizontal: col >= 8 ? 'right' : col === 1 || col === 5 || col === 7 ? 'center' : 'left', wrapText: true };
  });

  const fina = { style: 'thin' as const, color: { argb: 'FFD9CCE6' } };
  linhas.forEach((l, i) => {
    const r = ws.addRow([i + 1, l.nome, l.grupo, l.telefone, l.n, l.estado, l.diasAtraso || null, l.capital / 100, l.pago / 100, l.saldo / 100]);
    r.eachCell({ includeEmpty: true }, (cell, col) => {
      cell.border = { bottom: fina };
      if (col >= 8) cell.numFmt = '#,##0.00';
      if (col === 1 || col === 5 || col === 7) cell.alignment = { horizontal: 'center' };
      if (i % 2 === 1) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFBF9FD' } };
    });
    if (l.estado === 'Em atraso') r.getCell(6).font = { bold: true, color: { argb: 'FFB00020' } };
    r.getCell(10).font = { bold: true };
  });

  const primeira = 6;
  const ultima = primeira + linhas.length - 1;
  if (linhas.length) {
    ws.autoFilter = { from: { row: 5, column: 1 }, to: { row: ultima, column: colunas.length } };
    const soma = (col: string, resultado: number) => ({ formula: `SUBTOTAL(109,${col}${primeira}:${col}${ultima})`, result: resultado });
    const t = ws.addRow(['', 'TOTAL', '', '', soma('E', totais.emprestimos), '', '', soma('H', totais.capital / 100), soma('I', totais.pago / 100), soma('J', totais.saldo / 100)]);
    t.height = 20;
    t.eachCell({ includeEmpty: true }, (cell, col) => {
      cell.font = { bold: true, color: { argb: argb(ROXO) } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF6F2FA' } };
      cell.border = { top: { style: 'medium', color: { argb: argb(ROXO) } } };
      if (col >= 8) cell.numFmt = '#,##0.00';
      if (col === 5) cell.alignment = { horizontal: 'center' };
    });
  } else {
    ws.mergeCells(`A6:${ultimaCol}6`);
    ws.getCell('A6').value = 'Nenhum devedor com estes filtros.';
    ws.getCell('A6').font = { italic: true, color: { argb: 'FF666666' } };
    ws.getCell('A6').alignment = { horizontal: 'center' };
  }
  ws.pageSetup.printTitlesRow = '5:5';

  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="lista-devedores-${hoje()}.xlsx"`);
  await wb.xlsx.write(res);
  res.end();
  await auditar(req, { accao: 'EXPORTAR_EXCEL', entidade: 'Devedor', detalhe: `Lista (${linhas.length} devedores)` });
});

/** Recibo de pagamento (RF27). */
relatoriosRouter.get('/pagamentos/:id/recibo', exigir('CONSULTAR'), async (req, res) => {
  const p = await prisma.pagamento.findFirst({
    where: { id: String(req.params.id), empresaId: req.ctx.empresaId },
    include: { registadoPor: true, emprestimo: { include: { devedor: true, pagamentos: true, perdoes: true } } },
  });
  if (!p) throw notFound('Pagamento');
  const empresa = await cabecalhoEmpresa(req);
  const e = p.emprestimo;
  // Situação do empréstimo imediatamente após este pagamento.
  const ate = e.pagamentos.filter(
    (x) => x.estado !== 'ANULADO' && (+x.dataPagamento < +p.dataPagamento || (+x.dataPagamento === +p.dataPagamento && +x.registadoEm <= +p.registadoEm)),
  );
  const perdoesAte = e.perdoes.filter((x) => +x.data < +p.dataPagamento || (+x.data === +p.dataPagamento && +x.criadoEm <= +p.registadoEm));
  const r = calcular({ ...e, pagamentos: ate, perdoes: perdoesAte }, dStr(p.dataPagamento));
  const m = (c: number) => fmtMoeda(c, empresa.moeda);
  const anulado = p.estado === 'ANULADO';
  const doc = novoPdf(res, {
    empresa,
    documento: 'Recibo',
    numero: numDoc(p.numeroRecibo),
    detalhes: [`Data: ${fmtData(dStr(p.dataPagamento))}`],
    geradoPor: req.ctx.nome,
    geradoEm: agora(),
    nomeFicheiro: `recibo-${String(p.numeroRecibo).padStart(6, '0')}.pdf`,
  });

  seccao(doc, 'Recebemos de');
  campos(doc, [
    ['Nome', e.devedor.nomeCompleto],
    ['Documento', e.devedor.documentoIdentificacao ?? ''],
    ['Telefone', e.devedor.telefone ?? ''],
    ['Morada', e.devedor.morada ?? ''],
  ]);

  destaque(doc, 'A quantia de', m(cents(p.valor)), valorPorExtenso(cents(p.valor), empresa.moeda));

  seccao(doc, 'Referente a');
  campos(doc, [
    ['Empréstimo de', fmtData(dStr(e.dataEmprestimo))],
    ['Valor emprestado', m(cents(e.capital))],
    ['Data de devolução', fmtData(dStr(e.dataDevolucao))],
    ['Meio de pagamento', p.meioPagamento],
    ['Referência', p.referencia ?? ''],
    ['Data do pagamento', fmtData(dStr(p.dataPagamento))],
  ]);

  seccao(doc, 'Aplicação do pagamento');
  tabela(
    doc,
    [
      { titulo: 'Descrição', largura: 0.65 },
      { titulo: 'Valor', largura: 0.35, alinhar: 'right' },
    ],
    [
      ['Multa por atraso', m(cents(p.parteMulta))],
      ['Juros', m(cents(p.parteJuros))],
      ['Capital', m(cents(p.parteCapital))],
      ['Total recebido', m(cents(p.valor))],
    ],
    { negritoUltima: true },
  );

  if (!anulado) {
    seccao(doc, 'Situação do empréstimo após este pagamento');
    caixas(doc, [
      { rotulo: 'Total da dívida', valor: m(r.totalDividaCents) },
      { rotulo: 'Total já pago', valor: m(r.pagoCents) },
      { rotulo: r.saldoCents === 0 ? 'Empréstimo liquidado' : 'Saldo em dívida', valor: m(r.saldoCents), forte: true },
    ]);
  } else if (p.motivoAnulacao) {
    nota(doc, `Pagamento anulado: ${p.motivoAnulacao}`);
  }

  assinaturas(doc, [{ rotulo: 'Recebido por', nome: p.registadoPor.nome }, { rotulo: 'O cliente', nome: e.devedor.nomeCompleto }]);
  if (anulado) marcaDeAgua(doc, 'ANULADO');
  finalizar(doc);
});
