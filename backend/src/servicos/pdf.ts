import PDFDocument from 'pdfkit';
import type { Response } from 'express';

/** Cores dos documentos da empresa (roxo e dourado). */
export const ROXO = '#3b1159';
export const OURO = '#b8902a';
const CINZA = '#666666';
const LILAS = '#f6f2fa';
const LINHA = '#d9cce6';
const PRETO = '#1a1a1a';

export interface Cabecalho {
  empresa: { nome: string; nuit?: string | null; telefone?: string | null; email?: string | null; endereco?: string | null };
  /** Nome do documento, no canto superior direito (ex.: RECIBO). */
  documento: string;
  /** Número do documento (ex.: N.º 000123). */
  numero?: string;
  /** Linhas pequenas por baixo do nome do documento (ex.: a data). */
  detalhes?: string[];
  /** Título por baixo do cabeçalho; opcional. */
  titulo?: string;
  subtitulo?: string;
  geradoPor: string;
  geradoEm: string;
  nomeFicheiro: string;
}

export type Doc = InstanceType<typeof PDFDocument>;

/** O que o PDF precisa do destino: a resposta HTTP ou, nos testes, um ficheiro. */
type Destino = Pick<Response, 'setHeader'> & NodeJS.WritableStream;

const esq = (doc: Doc) => doc.page.margins.left;
const util = (doc: Doc) => doc.page.width - doc.page.margins.left - doc.page.margins.right;
const fundo = (doc: Doc) => doc.page.height - doc.page.margins.bottom;

/** Garante espaço para um bloco; se não couber, passa para a página seguinte. */
function caber(doc: Doc, altura: number) {
  if (doc.y + altura > fundo(doc)) doc.addPage();
}

function iniciais(nome: string) {
  const p = nome.split(/\s+/).filter((x) => /^[A-Za-zÀ-ÿ]/.test(x));
  return ((p[0]?.[0] ?? 'S') + (p[1]?.[0] ?? '')).toUpperCase();
}

/** Cria o PDF com o papel timbrado da empresa: identificação à esquerda, documento à direita. */
export function novoPdf(res: Destino, c: Cabecalho, opts: { landscape?: boolean } = {}): Doc {
  const doc = new PDFDocument({
    size: 'A4',
    layout: opts.landscape ? 'landscape' : 'portrait',
    margins: { top: 40, bottom: 54, left: 40, right: 40 },
    bufferPages: true,
    info: { Title: [c.documento, c.numero].filter(Boolean).join(' '), Author: c.empresa.nome },
  });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${c.nomeFicheiro}"`);
  doc.pipe(res);

  const x0 = esq(doc);
  const w = util(doc);
  const y0 = doc.page.margins.top;
  const wDir = Math.min(320, w * 0.42);

  // Monograma com as iniciais da empresa.
  doc.roundedRect(x0, y0, 46, 46, 6).fill(ROXO);
  doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(18).text(iniciais(c.empresa.nome), x0, y0 + 15, { width: 46, align: 'center', lineBreak: false });

  // Identificação da empresa.
  const xNome = x0 + 58;
  const wNome = w - 58 - wDir - 10;
  doc.fillColor(ROXO).font('Helvetica-Bold').fontSize(15).text(c.empresa.nome, xNome, y0 + 1, { width: wNome });
  doc.font('Helvetica').fontSize(8.5).fillColor(CINZA);
  const l1 = [c.empresa.nuit && `NUIT ${c.empresa.nuit}`, c.empresa.endereco].filter(Boolean).join('  ·  ');
  const l2 = [c.empresa.telefone && `Tel. ${c.empresa.telefone}`, c.empresa.email].filter(Boolean).join('  ·  ');
  if (l1) doc.text(l1, xNome, doc.y + 2, { width: wNome });
  if (l2) doc.text(l2, xNome, doc.y + 1, { width: wNome });
  const yEsq = doc.y;

  // Nome e número do documento.
  const xDir = x0 + w - wDir;
  doc.fillColor(ROXO).font('Helvetica-Bold').fontSize(15).text(c.documento.toUpperCase(), xDir, y0 + 1, { width: wDir, align: 'right' });
  if (c.numero) doc.fillColor(PRETO).fontSize(11).text(c.numero, xDir, doc.y + 2, { width: wDir, align: 'right' });
  doc.font('Helvetica').fontSize(8.5).fillColor(CINZA);
  for (const d of c.detalhes ?? []) doc.text(d, xDir, doc.y + 2, { width: wDir, align: 'right' });
  const yDir = doc.y;

  const y = Math.max(yEsq, yDir, y0 + 46) + 10;
  doc.moveTo(x0, y).lineTo(x0 + w, y).lineWidth(2).strokeColor(OURO).stroke();
  doc.x = x0;
  doc.y = y + 14;
  if (c.titulo) doc.fillColor(PRETO).font('Helvetica-Bold').fontSize(13).text(c.titulo, x0, doc.y, { width: w });
  if (c.subtitulo) doc.font('Helvetica').fontSize(9).fillColor(CINZA).text(c.subtitulo, x0, doc.y + 2, { width: w });
  if (c.titulo || c.subtitulo) doc.y += 10;
  doc.fillColor(PRETO);
  (doc as Doc & { _rodape?: string })._rodape = `Emitido em ${c.geradoEm} por ${c.geradoPor}`;
  return doc;
}

/** Rodapé em todas as páginas (quem emitiu, quando, e a página) e fecho do documento. */
export function finalizar(doc: Doc) {
  const rodape = (doc as Doc & { _rodape?: string })._rodape ?? '';
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    const x0 = esq(doc);
    const w = util(doc);
    const y = doc.page.height - 36;
    const bottom = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    doc.moveTo(x0, y - 7).lineTo(x0 + w, y - 7).lineWidth(0.5).strokeColor(LINHA).stroke();
    doc.font('Helvetica').fontSize(7.5).fillColor(CINZA);
    doc.text(rodape, x0, y, { lineBreak: false });
    doc.text(`Página ${i - range.start + 1} de ${range.count}`, x0, y, { width: w, align: 'right', lineBreak: false });
    doc.page.margins.bottom = bottom;
  }
  doc.end();
}

export interface Coluna {
  titulo: string;
  largura: number; // fracção da largura útil
  alinhar?: 'left' | 'right' | 'center';
}

/** Tabela com cabeçalho roxo (repetido em cada página), riscas alternadas e linha de total opcional. */
export function tabela(doc: Doc, colunas: Coluna[], linhas: (string | number)[][], opts: { negritoUltima?: boolean; vazio?: string } = {}) {
  const x0 = esq(doc);
  const largura = util(doc);
  const ws = colunas.map((c) => c.largura * largura);
  const padX = 6;
  const padY = 5;

  const altura = (cells: string[], bold: boolean) => {
    doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(8.5);
    return Math.max(...cells.map((t, i) => doc.heightOfString(t, { width: ws[i] - padX * 2 }))) + padY * 2;
  };

  const desenhar = (cells: string[], tipo: 'cab' | 'linha' | 'total', zebra: boolean, reserva = 0) => {
    const bold = tipo !== 'linha';
    const h = altura(cells, bold);
    if (doc.y + h + reserva > fundo(doc)) {
      doc.addPage();
      if (tipo !== 'cab') desenhar(colunas.map((c) => c.titulo), 'cab', false);
    }
    const y = doc.y;
    if (tipo === 'cab') doc.rect(x0, y, largura, h).fill(ROXO);
    else if (tipo === 'total') doc.rect(x0, y, largura, h).fill(LILAS);
    else if (zebra) doc.rect(x0, y, largura, h).fill('#fbf9fd');
    let x = x0;
    cells.forEach((t, i) => {
      doc
        .font(bold ? 'Helvetica-Bold' : 'Helvetica')
        .fontSize(8.5)
        .fillColor(tipo === 'cab' ? '#ffffff' : tipo === 'total' ? ROXO : PRETO)
        .text(t, x + padX, y + padY, { width: ws[i] - padX * 2, align: colunas[i].alinhar ?? 'left' });
      x += ws[i];
    });
    if (tipo === 'total') doc.moveTo(x0, y).lineTo(x0 + largura, y).lineWidth(1).strokeColor(ROXO).stroke();
    else if (tipo === 'linha') doc.moveTo(x0, y + h).lineTo(x0 + largura, y + h).lineWidth(0.5).strokeColor(LINHA).stroke();
    doc.x = x0;
    doc.y = y + h;
  };

  desenhar(colunas.map((c) => c.titulo), 'cab', false);
  if (!linhas.length && opts.vazio) {
    const y = doc.y;
    doc.font('Helvetica-Oblique').fontSize(8.5).fillColor(CINZA).text(opts.vazio, x0, y + 8, { width: largura, align: 'center' });
    doc.y = y + 28;
  }
  linhas.forEach((l, i) => {
    const ultima = i === linhas.length - 1 && opts.negritoUltima;
    // A linha de total nunca fica sozinha numa página: a anterior vai com ela.
    const reserva = opts.negritoUltima && i === linhas.length - 2 ? altura(linhas[i + 1].map(String), true) : 0;
    desenhar(l.map(String), ultima ? 'total' : 'linha', i % 2 === 1, reserva);
  });
  doc.fillColor(PRETO);
  doc.x = x0;
  doc.y += 12;
}

/** Pares «rótulo / valor» em duas colunas alinhadas, dentro de uma moldura. */
export function campos(doc: Doc, pares: [string, string][]) {
  const x0 = esq(doc);
  const largura = util(doc);
  const metade = largura / 2;
  const wRotulo = 112;
  const pad = 10;
  const linhasAlt: number[] = [];
  doc.fontSize(9);
  for (let i = 0; i < pares.length; i += 2) {
    const hs = [pares[i], pares[i + 1]].map((p) => (p ? doc.font('Helvetica-Bold').heightOfString(p[1] || '—', { width: metade - wRotulo - pad * 2 }) : 0));
    linhasAlt.push(Math.max(...hs, 11) + 6);
  }
  const total = linhasAlt.reduce((a, b) => a + b, 0) + pad * 2 - 6;
  caber(doc, total);
  const y0 = doc.y;
  doc.roundedRect(x0, y0, largura, total, 4).lineWidth(0.75).strokeColor(LINHA).stroke();
  let y = y0 + pad;
  for (let i = 0; i < pares.length; i += 2) {
    [pares[i], pares[i + 1]].forEach((p, j) => {
      if (!p) return;
      const x = x0 + pad + j * metade;
      doc.font('Helvetica').fontSize(8).fillColor(CINZA).text(p[0].toUpperCase(), x, y + 1, { width: wRotulo - 6, lineBreak: false, characterSpacing: 0.3 });
      doc.font('Helvetica-Bold').fontSize(9).fillColor(PRETO).text(p[1] || '—', x + wRotulo, y, { width: metade - wRotulo - pad * 2 });
    });
    y += linhasAlt[i / 2];
  }
  doc.x = x0;
  doc.y = y0 + total + 12;
}

/** Título de secção, com um traço dourado à esquerda. */
export function seccao(doc: Doc, t: string) {
  caber(doc, 90);
  const x0 = esq(doc);
  const y = doc.y;
  doc.rect(x0, y, 3, 12).fill(OURO);
  doc.font('Helvetica-Bold').fontSize(10.5).fillColor(ROXO).text(t, x0 + 9, y + 1, { width: util(doc) - 9 });
  doc.fillColor(PRETO);
  doc.x = x0;
  doc.y += 6;
}

/** Fila de caixas com os números principais do documento. */
export function caixas(doc: Doc, itens: { rotulo: string; valor: string; forte?: boolean }[]) {
  const x0 = esq(doc);
  const gap = 8;
  const w = (util(doc) - gap * (itens.length - 1)) / itens.length;
  const h = 44;
  caber(doc, h + 12);
  const y = doc.y;
  itens.forEach((it, i) => {
    const x = x0 + i * (w + gap);
    doc.roundedRect(x, y, w, h, 4).fill(it.forte ? ROXO : LILAS);
    doc.font('Helvetica').fontSize(7.5).fillColor(it.forte ? '#e5d9f0' : CINZA).text(it.rotulo.toUpperCase(), x + 10, y + 9, { width: w - 20, lineBreak: false, characterSpacing: 0.3 });
    let tam = 12.5;
    doc.font('Helvetica-Bold').fontSize(tam);
    while (tam > 7 && doc.widthOfString(it.valor) > w - 20) doc.fontSize((tam -= 0.5));
    doc.fillColor(it.forte ? '#ffffff' : ROXO).text(it.valor, x + 10, y + 22 + (12.5 - tam) / 2, { lineBreak: false });
  });
  doc.fillColor(PRETO);
  doc.x = x0;
  doc.y = y + h + 14;
}

/** Caixa de destaque: o valor do recibo em grande, com o valor por extenso por baixo. */
export function destaque(doc: Doc, rotulo: string, valor: string, extenso?: string) {
  const x0 = esq(doc);
  const w = util(doc);
  doc.font('Helvetica-Oblique').fontSize(9);
  const hExt = extenso ? doc.heightOfString(extenso, { width: w - 32 }) + 6 : 0;
  const h = 52 + hExt;
  caber(doc, h + 12);
  const y = doc.y;
  doc.roundedRect(x0, y, w, h, 5).fill(LILAS);
  doc.rect(x0, y, 4, h).fill(OURO);
  doc.font('Helvetica').fontSize(8).fillColor(CINZA).text(rotulo.toUpperCase(), x0 + 16, y + 12, { lineBreak: false, characterSpacing: 0.3 });
  doc.font('Helvetica-Bold').fontSize(20).fillColor(ROXO).text(valor, x0 + 16, y + 24, { width: w - 32, lineBreak: false });
  if (extenso) doc.font('Helvetica-Oblique').fontSize(9).fillColor(PRETO).text(extenso, x0 + 16, y + 50, { width: w - 32 });
  doc.fillColor(PRETO);
  doc.x = x0;
  doc.y = y + h + 14;
}

/** Linhas de assinatura lado a lado, no fim do documento. */
export function assinaturas(doc: Doc, quem: { rotulo: string; nome?: string }[]) {
  const x0 = esq(doc);
  const gap = 40;
  const w = (util(doc) - gap * (quem.length - 1)) / quem.length;
  caber(doc, 90);
  const y = doc.y + 46;
  quem.forEach((q, i) => {
    const x = x0 + i * (w + gap);
    doc.moveTo(x, y).lineTo(x + w, y).lineWidth(0.75).strokeColor(PRETO).stroke();
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor(PRETO).text(q.rotulo, x, y + 5, { width: w, align: 'center' });
    if (q.nome) doc.font('Helvetica').fontSize(8.5).fillColor(CINZA).text(q.nome, x, doc.y + 1, { width: w, align: 'center' });
  });
  doc.fillColor(PRETO);
  doc.x = x0;
  doc.y = y + 34;
}

/** Texto pequeno e discreto (notas no fim do documento). */
export function nota(doc: Doc, texto: string) {
  doc.font('Helvetica').fontSize(8).fillColor(CINZA).text(texto, esq(doc), doc.y, { width: util(doc) });
  doc.fillColor(PRETO);
  doc.y += 6;
}

/** Marca de água na diagonal, em todas as páginas (ex.: ANULADO). */
export function marcaDeAgua(doc: Doc, texto: string) {
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    const cx = doc.page.width / 2;
    const cy = doc.page.height / 2;
    doc.save();
    doc.rotate(-35, { origin: [cx, cy] });
    doc.font('Helvetica-Bold').fontSize(90).fillColor('#b00020').fillOpacity(0.13).text(texto, 0, cy - 45, { width: doc.page.width, align: 'center', lineBreak: false });
    doc.restore();
  }
  doc.fillOpacity(1).fillColor(PRETO);
}

// ---------- Valor por extenso ----------

const UNIDADES = ['zero', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez', 'onze', 'doze', 'treze', 'catorze', 'quinze', 'dezasseis', 'dezassete', 'dezoito', 'dezanove'];
const DEZENAS = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa'];
const CENTENAS = ['', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos', 'oitocentos', 'novecentos'];

function ate999(n: number): string {
  if (n === 100) return 'cem';
  const partes: string[] = [];
  const c = Math.floor(n / 100);
  const r = n % 100;
  if (c) partes.push(CENTENAS[c]);
  if (r) partes.push(r < 20 ? UNIDADES[r] : r % 10 ? `${DEZENAS[Math.floor(r / 10)]} e ${UNIDADES[r % 10]}` : DEZENAS[Math.floor(r / 10)]);
  return partes.join(' e ');
}

/** Número inteiro por extenso (até 999 999 999 999). */
export function inteiroPorExtenso(n: number): string {
  if (n === 0) return 'zero';
  const milhoes = Math.floor(n / 1_000_000);
  const mil = Math.floor((n % 1_000_000) / 1000);
  const resto = n % 1000;
  const grupos: { texto: string; valor: number }[] = [];
  if (milhoes) grupos.push({ texto: milhoes === 1 ? 'um milhão' : `${inteiroPorExtenso(milhoes)} milhões`, valor: 0 });
  if (mil) grupos.push({ texto: mil === 1 ? 'mil' : `${ate999(mil)} mil`, valor: mil });
  if (resto) grupos.push({ texto: ate999(resto), valor: resto });
  // Liga-se com «e» o último grupo quando é menor que cem ou uma centena certa: «mil e cinquenta», «dois mil e quinhentos».
  return grupos
    .map((g, i) => (i === 0 ? g.texto : `${i === grupos.length - 1 && (g.valor < 100 || g.valor % 100 === 0) ? ' e ' : ' '}${g.texto}`))
    .join('');
}

/** «Mil e quinhentos meticais e cinquenta centavos». Para outras moedas usa o código tal como está. */
export function valorPorExtenso(cents: number, moeda = 'MT'): string {
  const inteiro = Math.floor(Math.abs(cents) / 100);
  const fraccao = Math.abs(cents) % 100;
  const mt = /^(mt|mzn|meticais|metical)$/i.test(moeda.trim());
  const de = inteiro >= 1_000_000 && inteiro % 1_000_000 === 0 ? ' de' : '';
  let s = `${inteiroPorExtenso(inteiro)}${mt ? `${de} ${inteiro === 1 ? 'metical' : 'meticais'}` : ` ${moeda}`}`;
  if (fraccao) s += ` e ${inteiroPorExtenso(fraccao)} ${mt ? (fraccao === 1 ? 'centavo' : 'centavos') : fraccao === 1 ? 'cêntimo' : 'cêntimos'}`;
  return s.charAt(0).toUpperCase() + s.slice(1);
}
