import nodemailer from 'nodemailer';
import type { ModeloLembrete } from '@prisma/client';
import { config } from '../config.js';
import { diasEntre } from '../calc.js';
import { prisma } from '../db.js';
import { fmtData, fmtMoeda, hoje, horaActual } from '../util.js';
import { listarCalculados, recalcularEPersistir } from './emprestimos.js';

const transporte = config.smtp.host
  ? nodemailer.createTransport({
      host: config.smtp.host,
      port: config.smtp.port,
      secure: config.smtp.port === 465,
      auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.pass } : undefined,
    })
  : null;

export async function enviarEmail(msg: { to: string; cc?: string; subject: string; text: string }) {
  if (!transporte) {
    console.log(`[email simulado] para=${msg.to} cc=${msg.cc ?? ''} assunto="${msg.subject}"`);
    return 'SIMULADO' as const;
  }
  await transporte.sendMail({ from: config.smtp.from, ...msg });
  return 'ENVIADO' as const;
}

export function preencher(texto: string, v: Record<string, string>) {
  return texto.replace(/\{(\w+)\}/g, (m, k: string) => v[k] ?? m);
}

/** Falhas de envio repetem-se até 3 vezes por dia e 12 no total. */
const MAX_TENTATIVAS = 3;
const MAX_TOTAL = 12;

/**
 * Envia os lembretes devidos de uma empresa (actividade 9.3).
 * Idempotente: cada modelo é enviado uma só vez por empréstimo (RN10);
 * falhas são repetidas nas execuções seguintes até 3 tentativas (RNF11).
 */
export async function processarLembretes(empresaId: string, opts: { ignorarHora?: boolean } = {}) {
  const empresa = await prisma.empresa.findUniqueOrThrow({ where: { id: empresaId } });
  const modelos = await prisma.modeloLembrete.findMany({ where: { empresaId, activo: true } });
  const hora = horaActual();
  const activos = modelos.filter((m) => opts.ignorarHora || m.horaEnvio <= hora);
  if (!activos.length) return { enviados: 0 };

  const h = hoje();
  const emps = await listarCalculados(empresaId, {
    estado: { in: ['ACTIVA', 'PARCIALMENTE_PAGA', 'EM_ATRASO', 'RENEGOCIADA'] },
    lembretesActivos: true,
  });
  const ids = emps.map((e) => e.raw.id);
  const anteriores = await prisma.notificacao.findMany({ where: { empresaId, emprestimoId: { in: ids } }, select: { emprestimoId: true, modeloId: true, estado: true, enviadoEm: true } });
  const colaboradores = new Map(
    (await prisma.utilizador.findMany({ where: { empresaId }, select: { id: true, email: true, activo: true } })).map((u) => [u.id, u]),
  );
  const devedores = new Map(
    (await prisma.devedor.findMany({ where: { id: { in: emps.map((e) => e.raw.devedorId) } }, select: { id: true, lembretesActivos: true } })).map((d) => [d.id, d]),
  );

  let enviados = 0;
  for (const e of emps) {
    if (e.r.saldoCents <= 0 || !devedores.get(e.raw.devedorId)?.lembretesActivos) continue;
    const falta = diasEntre(h, e.resumo.dataDevolucao);
    for (const m of activos) {
      const devido =
        (m.gatilho === 'ANTES_VENCIMENTO' && falta >= 1 && falta <= m.diasAntes) ||
        (m.gatilho === 'NO_VENCIMENTO' && falta === 0) ||
        (m.gatilho === 'ENTRADA_ATRASO' && e.r.estado === 'EM_ATRASO');
      if (!devido) continue;
      const hist = anteriores.filter((n) => n.emprestimoId === e.raw.id && n.modeloId === m.id);
      if (hist.some((n) => n.estado !== 'FALHADO')) continue;
      const colab = colaboradores.get(e.raw.criadoPorId);
      // Sem ninguém a quem enviar não vale a pena insistir: fica um só registo.
      const semDestino = !e.raw.devedor.email && !(m.copiaColaborador && colab?.activo);
      const falhasHoje = hist.filter((n) => +n.enviadoEm > Date.now() - 86_400_000).length;
      if (semDestino ? hist.length > 0 : falhasHoje >= MAX_TENTATIVAS || hist.length >= MAX_TOTAL) continue;
      await enviarUm(empresa, m, e, falta, colab);
      enviados++;
    }
  }
  return { enviados };
}

async function enviarUm(
  empresa: { id: string; nome: string; telefone: string | null; email: string | null; moeda: string },
  m: ModeloLembrete,
  e: Awaited<ReturnType<typeof listarCalculados>>[number],
  falta: number,
  colab: { email: string; activo: boolean } | undefined,
) {
  const dev = e.raw.devedor;
  const contacto = [empresa.telefone, empresa.email].filter(Boolean).join(', ');
  const vars = {
    nome_devedor: dev.nomeCompleto,
    valor_a_pagar: fmtMoeda(e.r.saldoCents, empresa.moeda),
    data_devolucao: fmtData(e.resumo.dataDevolucao),
    dias_restantes: String(Math.max(0, falta)),
    dias_atraso: String(e.r.diasAtraso),
    empresa: contacto ? `${empresa.nome} (${contacto})` : empresa.nome,
  };
  const cc = m.copiaColaborador && colab?.activo ? colab.email : undefined;
  const to = dev.email ?? cc;
  let assunto = preencher(m.assunto, vars);
  if (!dev.email) assunto = `[Devedor sem email] ${assunto}`;
  if (!to) {
    await prisma.notificacao.create({
      data: { empresaId: empresa.id, emprestimoId: e.raw.id, modeloId: m.id, destinatario: '—', assunto, estado: 'FALHADO', erro: 'Devedor sem email e sem colaborador em cópia.' },
    });
    return;
  }
  const destinatario = [to, to !== cc ? cc : null].filter(Boolean).join(', ');
  try {
    const estado = await enviarEmail({ to, cc: to !== cc ? cc : undefined, subject: assunto, text: preencher(m.corpo, vars) });
    await prisma.notificacao.create({ data: { empresaId: empresa.id, emprestimoId: e.raw.id, modeloId: m.id, destinatario, assunto, estado } });
  } catch (err) {
    await prisma.notificacao.create({
      data: { empresaId: empresa.id, emprestimoId: e.raw.id, modeloId: m.id, destinatario, assunto, estado: 'FALHADO', erro: String((err as Error).message ?? err).slice(0, 500) },
    });
  }
}

/** Actualiza estado, multa e saldo em cache de todos os empréstimos abertos (tarefa diária). */
export async function actualizarAtrasos(empresaId: string) {
  const abertos = await prisma.emprestimo.findMany({
    where: { empresaId, estado: { in: ['ACTIVA', 'PARCIALMENTE_PAGA', 'EM_ATRASO', 'RENEGOCIADA'] } },
    select: { id: true },
  });
  for (const { id } of abertos) await recalcularEPersistir(prisma, empresaId, id);
  return abertos.length;
}
