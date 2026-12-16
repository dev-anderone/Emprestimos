import PDFDocument from 'pdfkit';
import type { Response } from 'express';

const ROXO = '#3b1159';
const OURO = '#b8902a';
const CINZA = '#666666';

export interface Cabecalho {
  empresa: { nome: string; nuit?: string | null; telefone?: string | null; email?: string | null; endereco?: string | null };
  titulo: string;
  subtitulo?: string;
  geradoPor: string;
  geradoEm: string;
  nomeFicheiro: string;
}

export type Doc = InstanceType<typeof PDFDocument>;

/** Cria o PDF com cabeçalho da empresa e rodapé "emitido em / por" (secção 2.7). */
export function novoPdf(res: Response, c: Cabecalho, opts: { landscape?: boolean } = {}): Doc {
  const doc = new PDFDocument({ size: 'A4', layout: opts.landscape ? 'landscape' : 'portrait', margin: 40, bufferPages: true });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${c.nomeFicheiro}"`);
  doc.pipe(res);

  doc.fillColor(ROXO).font('Helvetica-Bold').fontSize(16).text(c.empresa.nome);
  const contactos = [c.empresa.nuit && `NUIT ${c.empresa.nuit}`, c.empresa.telefone, c.empresa.email, c.empresa.endereco].filter(Boolean).join(' · ');
  if (contactos) doc.font('Helvetica').fontSize(8.5).fillColor(CINZA).text(contactos);
  doc.moveDown(0.4);
  doc.moveTo(doc.page.margins.left, doc.y).lineTo(doc.page.width - doc.page.margins.right, doc.y).lineWidth(1.5).strokeColor(OURO).stroke();
  doc.moveDown(0.8);
  doc.fillColor('#000').font('Helvetica-Bold').fontSize(13).text(c.titulo);
  if (c.subtitulo) doc.font('Helvetica').fontSize(9).fillColor(CINZA).text(c.subtitulo);
  doc.fillColor('#000').moveDown(0.6);
  (doc as Doc & { _rodape?: string })._rodape = `Emitido em ${c.geradoEm} por ${c.geradoPor}`;
  return doc;
}

export function finalizar(doc: Doc) {
  const rodape = (doc as Doc & { _rodape?: string })._rodape ?? '';
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    const y = doc.page.height - 30;
    const bottom = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    doc.font('Helvetica').fontSize(7.5).fillColor(CINZA);
    doc.text(rodape, doc.page.margins.left, y, { lineBreak: false });
    doc.text(`Página ${i + 1} de ${range.count}`, doc.page.margins.left, y, {
      width: doc.page.width - doc.page.margins.left - doc.page.margins.right,
      align: 'right',
      lineBreak: false,
    });
    doc.page.margins.bottom = bottom;
  }
  doc.end();
}

export interface Coluna {
  titulo: string;
  largura: number; // fracção da largura útil
  alinhar?: 'left' | 'right' | 'center';
}

/** Tabela simples com cabeçalho e quebra de página automática. */
export function tabela(doc: Doc, colunas: Coluna[], linhas: (string | number)[][], opts: { negritoUltima?: boolean } = {}) {
  const x0 = doc.page.margins.left;
  const largura = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const ws = colunas.map((c) => c.largura * largura);
  const pad = 4;

  const altura = (cells: string[], bold: boolean) => {
    doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(8.5);
    return Math.max(...cells.map((t, i) => doc.heightOfString(t, { width: ws[i] - pad * 2 }))) + pad * 2;
  };

  const desenhar = (cells: string[], tipo: 'cab' | 'linha' | 'total', zebra: boolean) => {
    const bold = tipo !== 'linha';
    const h = altura(cells, bold);
    if (doc.y + h > doc.page.height - doc.page.margins.bottom - 20) {
      doc.addPage();
      if (tipo !== 'cab') desenhar(colunas.map((c) => c.titulo), 'cab', false);
    }
    const y = doc.y;
    if (tipo === 'cab') doc.rect(x0, y, largura, h).fill(ROXO);
    else if (zebra) doc.rect(x0, y, largura, h).fill('#f6f2fa');
    let x = x0;
    cells.forEach((t, i) => {
      doc
        .font(bold ? 'Helvetica-Bold' : 'Helvetica')
        .fontSize(8.5)
        .fillColor(tipo === 'cab' ? '#fff' : '#000')
        .text(t, x + pad, y + pad, { width: ws[i] - pad * 2, align: colunas[i].alinhar ?? 'left' });
      x += ws[i];
    });
    doc.moveTo(x0, y + h).lineTo(x0 + largura, y + h).lineWidth(0.5).strokeColor('#d9cce6').stroke();
    doc.x = x0;
    doc.y = y + h;
  };

  desenhar(colunas.map((c) => c.titulo), 'cab', false);
  linhas.forEach((l, i) => {
    const ultima = i === linhas.length - 1 && opts.negritoUltima;
    desenhar(l.map(String), ultima ? 'total' : 'linha', i % 2 === 1);
  });
  doc.fillColor('#000');
  doc.moveDown(0.8);
}

/** Pares "rótulo: valor" em duas colunas. */
export function campos(doc: Doc, pares: [string, string][]) {
  const x0 = doc.page.margins.left;
  const largura = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const metade = largura / 2;
  for (let i = 0; i < pares.length; i += 2) {
    const y = doc.y;
    let maxY = y;
    [pares[i], pares[i + 1]].forEach((p, j) => {
      if (!p) return;
      doc.font('Helvetica-Bold').fontSize(8.5).fillColor(CINZA).text(`${p[0]}: `, x0 + j * metade, y, { continued: true, width: metade - 10 });
      doc.font('Helvetica').fillColor('#000').text(p[1] || '—');
      maxY = Math.max(maxY, doc.y);
    });
    doc.x = x0;
    doc.y = maxY + 2;
  }
  doc.moveDown(0.5);
}

export function seccao(doc: Doc, t: string) {
  if (doc.y > doc.page.height - doc.page.margins.bottom - 80) doc.addPage();
  doc.x = doc.page.margins.left;
  doc.font('Helvetica-Bold').fontSize(10.5).fillColor(ROXO).text(t);
  doc.fillColor('#000').moveDown(0.3);
}
