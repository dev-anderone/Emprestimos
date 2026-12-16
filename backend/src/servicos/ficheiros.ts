import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import multer from 'multer';
import { config } from '../config.js';
import { HttpError } from '../util.js';

/** Upload em memória, com limite de tamanho (RNF10). */
export const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: config.maxUploadBytes, files: 1 } });

/** Detecta o tipo real pelo conteúdo (não confia na extensão enviada). */
function detectarTipo(buf: Buffer): { mime: string; ext: string } | null {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { mime: 'image/jpeg', ext: 'jpg' };
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])))
    return { mime: 'image/png', ext: 'png' };
  if (buf.length > 4 && buf.subarray(0, 4).toString('latin1') === '%PDF') return { mime: 'application/pdf', ext: 'pdf' };
  return null;
}

/** Guarda o ficheiro fora da pasta pública, numa subpasta da empresa. */
export async function guardarComprovativo(empresaId: string, f: Express.Multer.File) {
  const tipo = detectarTipo(f.buffer);
  if (!tipo) throw new HttpError(400, 'Ficheiro inválido. Aceita-se apenas JPG, PNG ou PDF.');
  const dir = path.join(config.uploadDir, empresaId);
  await fs.mkdir(dir, { recursive: true });
  const nome = `${randomUUID()}.${tipo.ext}`;
  await fs.writeFile(path.join(dir, nome), f.buffer);
  return {
    ficheiro: `${empresaId}/${nome}`,
    nomeOriginal: f.originalname.slice(0, 200),
    tipo: tipo.mime,
    tamanho: f.size,
  };
}

export function caminhoComprovativo(ficheiro: string) {
  const p = path.resolve(config.uploadDir, ficheiro);
  if (!p.startsWith(config.uploadDir)) throw new HttpError(400, 'Caminho inválido.');
  return p;
}

export async function apagarFicheiro(ficheiro: string) {
  await fs.rm(caminhoComprovativo(ficheiro), { force: true });
}
