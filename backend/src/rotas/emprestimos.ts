import { Router } from 'express';
import { z } from 'zod';
import { auditar } from '../auditoria.js';
import { exigir, tem } from '../auth.js';
import { calcularJuros, diasEntre, paraCents } from '../calc.js';
import { prisma } from '../db.js';
import { calcular, capitalDaEmpresa, includeLista, listarCalculados, recalcularEPersistir, resumo } from '../servicos/emprestimos.js';
import { apagarFicheiro, caminhoComprovativo, guardarComprovativo, upload } from '../servicos/ficheiros.js';
import { dDate, dStr, fmtData, fmtMoeda, hoje, HttpError, money, notFound, num, zData } from '../util.js';

export const emprestimosRouter = Router();

const zTipoMulta = z.enum(['NENHUMA', 'PERCENTAGEM_PERIODO', 'VALOR_FIXO_UNICO', 'PERCENTAGEM_UNICA', 'PERCENTAGEM_MES_DIARIA']);
const zPeriodo = z.enum(['DIA', 'SEMANA', 'MES']);
const zBaseMulta = z.enum(['CAPITAL_INICIAL', 'CAPITAL_EM_DIVIDA']);

/** Condições propostas para um novo empréstimo (RN03 / RF17). */
async function proposta(empresaId: string, devedorId: string) {
  const [emp, dev] = await Promise.all([
    prisma.empresa.findUniqueOrThrow({ where: { id: empresaId } }),
    prisma.devedor.findFirst({ where: { id: devedorId, empresaId } }),
  ]);
  if (!dev)
    throw notFound('Devedor');
  return {
    devedor: dev,
    taxaJuro: num(dev.taxaJuroIndividual) ?? num(emp.taxaJuroPadrao)!,
    origemTaxa: dev.taxaJuroIndividual != null ? 'devedor' : 'empresa',
    tipoMulta: emp.tipoMultaPadrao,
    periodoMulta: emp.periodoMultaPadrao,
    valorMulta: num(emp.valorMultaPadrao)!,
    tectoMultaPct: num(emp.tectoMultaPct),
    diasTolerancia: emp.diasTolerancia,
  };
}

emprestimosRouter.get('/emprestimos/proposta', exigir('EMPRESTIMOS_CRIAR'), async (req, res) => {
  const { devedorId } = z.object({ devedorId: z.string() }).parse(req.query);
  const { devedor, ...p } = await proposta(req.ctx.empresaId, devedorId);
  const c = await capitalDaEmpresa(req.ctx.empresaId);
  res.json({ ...p, devedor: { id: devedor.id, nomeCompleto: devedor.nomeCompleto }, capitalSocial: c.socialCents / 100, capitalDisponivel: c.disponivelCents / 100 });
});

emprestimosRouter.post('/emprestimos', exigir('EMPRESTIMOS_CRIAR'), async (req, res) => {
  const d = z
    .object({
    devedorId: z.string(),
    capital: z.number().positive('o valor emprestado deve ser maior que zero').max(999_999_999_999),
    dataEmprestimo: zData,
    dataDevolucao: zData,
    taxaJuro: z.number().min(0).max(999.99).optional(),
    tipoMulta: zTipoMulta.optional(),
    periodoMulta: zPeriodo.optional(),
    valorMulta: z.number().min(0).max(999_999_999).optional(),
    tectoMultaPct: z.number().min(0).max(999.99).nullable().optional(),
    diasTolerancia: z.number().int().min(0).max(365).optional(),
    baseMulta: zBaseMulta.optional(),
    observacoes: z.string().nullable().optional(),
  })
    .parse(req.body);
  if (diasEntre(d.dataEmprestimo, d.dataDevolucao) < 0) {
    throw new HttpError(400, 'A data de devolução não pode ser anterior à data do empréstimo.');
  }
  const p = await proposta(req.ctx.empresaId, d.devedorId);
  const final = {
    taxaJuro: d.taxaJuro ?? p.taxaJuro,
    tipoMulta: d.tipoMulta ?? p.tipoMulta,
    periodoMulta: d.periodoMulta ?? p.periodoMulta,
    valorMulta: d.valorMulta ?? p.valorMulta,
    tectoMultaPct: d.tectoMultaPct === undefined ? p.tectoMultaPct : d.tectoMultaPct,
    diasTolerancia: d.diasTolerancia ?? p.diasTolerancia,
    baseMulta: d.baseMulta ?? ('CAPITAL_INICIAL' as const),
  };
  const ajustado = final.taxaJuro !== p.taxaJuro ||
    final.tipoMulta !== p.tipoMulta ||
    final.periodoMulta !== p.periodoMulta ||
    final.valorMulta !== p.valorMulta ||
    final.tectoMultaPct !== p.tectoMultaPct ||
    final.diasTolerancia !== p.diasTolerancia ||
    final.baseMulta !== 'CAPITAL_INICIAL';
  if (ajustado && !tem(req, 'TAXA_INDIVIDUAL')) {
    throw new HttpError(403, 'Não tem permissão para alterar a taxa ou a multa propostas.');
  }
  const capitalCents = paraCents(d.capital);
  const e = await prisma.$transaction(async (tx) => {
    // Um empréstimo de cada vez por empresa: dois em simultâneo não podem gastar o mesmo capital.
    await tx.$queryRaw `SELECT id FROM "Empresa" WHERE id = ${req.ctx.empresaId} FOR UPDATE`;
    // Só se empresta o que a empresa tem: o capital social menos o que já está emprestado.
    const c = await capitalDaEmpresa(req.ctx.empresaId, tx);
    if (c.disponivelCents <= 0) {
      throw new HttpError(400, 'O capital disponível da empresa está a zero. Aumente o capital social em Empresa para poder emprestar.');
    }
    if (capitalCents > c.disponivelCents) {
      throw new HttpError(400, `O capital disponível é ${fmtMoeda(c.disponivelCents)}. Reduza o valor ou aumente o capital social em Empresa.`);
    }
    const criado = await tx.emprestimo.create({
      data: {
        empresaId: req.ctx.empresaId,
        devedorId: p.devedor.id,
        capital: money(capitalCents),
        taxaJuro: final.taxaJuro,
        juros: money(calcularJuros(capitalCents, final.taxaJuro)),
        dataEmprestimo: dDate(d.dataEmprestimo),
        dataDevolucao: dDate(d.dataDevolucao),
        tipoMulta: final.tipoMulta,
        periodoMulta: final.periodoMulta,
        valorMulta: final.valorMulta,
        tectoMultaPct: final.tectoMultaPct,
        diasTolerancia: final.diasTolerancia,
        baseMulta: final.baseMulta,
        lembretesActivos: p.devedor.lembretesActivos,
        observacoes: d.observacoes || null,
        criadoPorId: req.ctx.userId,
      },
    });
    await recalcularEPersistir(tx, req.ctx.empresaId, criado.id);
    await auditar(req, { accao: 'CRIAR', entidade: 'Emprestimo', entidadeId: criado.id, depois: { ...d, ...final, ajustado } }, tx);
    return criado;
  });
  res.status(201).json({ id: e.id });
});

emprestimosRouter.get('/emprestimos', exigir('CONSULTAR'), async (req, res) => {
  const q = z
    .object({
    estado: z.string().optional(),
    grupoId: z.string().optional(),
    devedorId: z.string().optional(),
    busca: z.string().optional(),
  })
    .parse(req.query);
  const lista = await listarCalculados(req.ctx.empresaId, {
    ...(q.devedorId ? { devedorId: q.devedorId } : {}),
    devedor: {
      ...(q.grupoId ? { grupoId: q.grupoId === 'sem' ? null : q.grupoId } : {}),
      ...(q.busca ? { nomeCompleto: { contains: q.busca, mode: 'insensitive' as const } } : {}),
    },
  });
  const estados = q.estado ? q.estado.split(',') : null;
  res.json(lista.filter((e) => !estados || estados.includes(e.r.estado)).map((e) => e.resumo));
});

emprestimosRouter.get('/emprestimos/:id', exigir('CONSULTAR'), async (req, res) => {
  const e = await prisma.emprestimo.findFirst({
    where: { id: String(req.params.id), empresaId: req.ctx.empresaId },
    include: {
      ...includeLista,
      pagamentos: {
        orderBy: [{ dataPagamento: 'asc' }, { registadoEm: 'asc' }],
        include: {
          registadoPor: { select: { nome: true } },
          anuladoPor: { select: { nome: true } },
          comprovativos: { select: { id: true, nomeOriginal: true, tipo: true, carregadoEm: true, carregadoPor: { select: { nome: true } } } },
        },
      },
      anuladoPor: { select: { nome: true } },
      comprovativos: { orderBy: { carregadoEm: 'asc' }, select: { id: true, nomeOriginal: true, tipo: true, carregadoEm: true, carregadoPor: { select: { nome: true } } } },
      notificacoes: { orderBy: { enviadoEm: 'desc' }, take: 20 },
    },
  });
  if (!e)
    throw notFound('Empréstimo');
  const r = calcular(e);
  res.json({
    ...resumo(e, r),
    anuladoPor: e.anuladoPor?.nome ?? null,
    anuladoEm: e.anuladoEm,
    pagamentos: e.pagamentos.map((p) => ({
      id: p.id,
      numeroRecibo: p.numeroRecibo,
      valor: num(p.valor),
      dataPagamento: dStr(p.dataPagamento),
      meioPagamento: p.meioPagamento,
      referencia: p.referencia,
      parteMulta: num(p.parteMulta),
      parteJuros: num(p.parteJuros),
      parteCapital: num(p.parteCapital),
      estado: p.estado,
      registadoPor: p.registadoPor.nome,
      registadoEm: p.registadoEm,
      anuladoPor: p.anuladoPor?.nome ?? null,
      anuladoEm: p.anuladoEm,
      motivoAnulacao: p.motivoAnulacao,
      comprovativos: p.comprovativos.map((c) => ({ ...c, carregadoPor: c.carregadoPor.nome })),
    })),
    comprovativos: e.comprovativos.map((c) => ({ ...c, carregadoPor: c.carregadoPor.nome })),
    notificacoes: e.notificacoes,
  });
});

const zJustificacao = z.string().trim().min(5, 'indique a justificação (mín. 5 caracteres)');

/** Perdão (total ou parcial) da multa, com justificação obrigatória (RN08). */
emprestimosRouter.post('/emprestimos/:id/perdoar-multa', exigir('MULTA_PERDOAR'), async (req, res) => {
  const d = z.object({ valor: z.number().positive().max(999_999_999_999), justificacao: zJustificacao }).parse(req.body);
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw `SELECT id FROM "Emprestimo" WHERE id = ${String(req.params.id)} AND "empresaId" = ${req.ctx.empresaId} FOR UPDATE`;
    const e = await tx.emprestimo.findFirst({ where: { id: String(req.params.id), empresaId: req.ctx.empresaId }, include: { pagamentos: true, perdoes: true } });
    if (!e)
      throw notFound('Empréstimo');
    if (e.estado === 'CANCELADA')
      throw new HttpError(400, 'Este empréstimo está anulado.');
    const r = calcular(e);
    const perdoavel = r.multaCents - r.pagoMultaCents;
    const valorCents = paraCents(d.valor);
    if (valorCents > perdoavel)
      throw new HttpError(400, `Só pode perdoar até ${fmtMoeda(perdoavel)} de multa por pagar.`);
    const novo = paraCents(e.multaPerdoada) + valorCents;
    // O perdão fica com a data de hoje: não altera a imputação dos pagamentos já feitos.
    await tx.perdaoMulta.create({
      data: { empresaId: req.ctx.empresaId, emprestimoId: e.id, valor: money(valorCents), data: dDate(hoje()), justificacao: d.justificacao, criadoPorId: req.ctx.userId },
    });
    await tx.emprestimo.update({ where: { id: e.id }, data: { multaPerdoada: money(novo) } });
    await recalcularEPersistir(tx, req.ctx.empresaId, e.id);
    await auditar(req, { accao: 'PERDOAR_MULTA', entidade: 'Emprestimo', entidadeId: e.id, detalhe: d.justificacao, antes: { multaPerdoada: num(e.multaPerdoada) }, depois: { multaPerdoada: novo / 100 } }, tx);
  });
  res.json({ ok: true });
});

/**
 * Escolhe sobre que valor incide a multa: o valor emprestado ou só o capital que falta devolver.
 * Vale para o empréstimo inteiro: a multa e a repartição dos pagamentos são recalculadas.
 */
emprestimosRouter.post('/emprestimos/:id/base-multa', exigir('TAXA_INDIVIDUAL'), async (req, res) => {
  const d = z.object({ base: zBaseMulta, justificacao: zJustificacao }).parse(req.body);
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw `SELECT id FROM "Emprestimo" WHERE id = ${String(req.params.id)} AND "empresaId" = ${req.ctx.empresaId} FOR UPDATE`;
    const e = await tx.emprestimo.findFirst({ where: { id: String(req.params.id), empresaId: req.ctx.empresaId }, include: { pagamentos: true, perdoes: true } });
    if (!e)
      throw notFound('Empréstimo');
    if (['CANCELADA', 'INCOBRAVEL', 'LIQUIDADA'].includes(e.estado))
      throw new HttpError(400, 'Este empréstimo já está fechado.');
    if (e.baseMulta === d.base)
      throw new HttpError(400, 'A multa já é calculada assim.');
    const antes = calcular(e);
    await tx.emprestimo.update({ where: { id: e.id }, data: { baseMulta: d.base } });
    const { resultado } = await recalcularEPersistir(tx, req.ctx.empresaId, e.id);
    if (resultado.excessoCents > 0)
      throw new HttpError(400, 'Com esta escolha, o que já foi pago ultrapassa a dívida. Não é possível mudar.');
    await auditar(req, {
      accao: 'ALTERAR', entidade: 'Emprestimo', entidadeId: e.id, detalhe: d.justificacao,
      antes: { baseMulta: e.baseMulta, multa: antes.multaCents / 100, saldo: antes.saldoCents / 100 },
      depois: { baseMulta: d.base, multa: resultado.multaCents / 100, saldo: resultado.saldoCents / 100 },
    }, tx);
  });
  res.json({ ok: true });
});

/** Anular (Cancelada) ou abater (Incobrável), com justificação (RN08). */
emprestimosRouter.post('/emprestimos/:id/estado', exigir('REGISTOS_ANULAR'), async (req, res) => {
  const d = z.object({ estado: z.enum(['CANCELADA', 'INCOBRAVEL']), justificacao: zJustificacao }).parse(req.body);
  await prisma.$transaction(async (tx) => {
    const e = await tx.emprestimo.findFirst({ where: { id: String(req.params.id), empresaId: req.ctx.empresaId }, include: { pagamentos: true, perdoes: true } });
    if (!e)
      throw notFound('Empréstimo');
    if (e.estado === 'CANCELADA')
      throw new HttpError(400, 'Este empréstimo já está anulado.');
    const r = calcular(e);
    if (d.estado === 'CANCELADA' && e.pagamentos.some((p) => p.estado !== 'ANULADO')) {
      throw new HttpError(400, 'O empréstimo tem pagamentos válidos. Anule primeiro os pagamentos.');
    }
    if (d.estado === 'INCOBRAVEL' && r.saldoCents === 0)
      throw new HttpError(400, 'O empréstimo não tem saldo em dívida.');
    await tx.emprestimo.update({
      where: { id: e.id },
      data: { estado: d.estado, motivoEstado: d.justificacao, anuladoPorId: req.ctx.userId, anuladoEm: new Date() },
    });
    await recalcularEPersistir(tx, req.ctx.empresaId, e.id);
    await auditar(req, { accao: d.estado === 'CANCELADA' ? 'ANULAR' : 'MARCAR_INCOBRAVEL', entidade: 'Emprestimo', entidadeId: e.id, detalhe: d.justificacao, antes: { estado: r.estado, saldo: r.saldoCents / 100 }, depois: { estado: d.estado } }, tx);
  });
  res.json({ ok: true });
});

/** Desfaz uma anulação ou um «incobrável» marcado por engano (ou quando o devedor afinal paga). */
emprestimosRouter.post('/emprestimos/:id/reabrir', exigir('REGISTOS_ANULAR'), async (req, res) => {
  const d = z.object({ justificacao: zJustificacao }).parse(req.body);
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw `SELECT id FROM "Empresa" WHERE id = ${req.ctx.empresaId} FOR UPDATE`;
    const e = await tx.emprestimo.findFirst({ where: { id: String(req.params.id), empresaId: req.ctx.empresaId } });
    if (!e)
      throw notFound('Empréstimo');
    if (e.estado !== 'CANCELADA' && e.estado !== 'INCOBRAVEL')
      throw new HttpError(400, 'Só se reabre um empréstimo anulado ou incobrável.');
    if (e.estado === 'CANCELADA') {
      // Um empréstimo anulado não contava no capital emprestado: ao reabrir volta a contar.
      const c = await capitalDaEmpresa(req.ctx.empresaId, tx);
      if (paraCents(e.capital) > c.disponivelCents)
        throw new HttpError(400, `O capital disponível é ${fmtMoeda(Math.max(0, c.disponivelCents))}. Não chega para reabrir este empréstimo.`);
    }
    await tx.emprestimo.update({ where: { id: e.id }, data: { estado: 'ACTIVA', motivoEstado: null, anuladoPorId: null, anuladoEm: null } });
    const { resultado } = await recalcularEPersistir(tx, req.ctx.empresaId, e.id);
    await auditar(req, { accao: 'REABRIR', entidade: 'Emprestimo', entidadeId: e.id, detalhe: d.justificacao, antes: { estado: e.estado, motivo: e.motivoEstado }, depois: { estado: resultado.estado, saldo: resultado.saldoCents / 100 } }, tx);
  });
  res.json({ ok: true });
});

emprestimosRouter.patch('/emprestimos/:id/lembretes', exigir('LEMBRETES_CONFIG'), async (req, res) => {
  const { activo } = z.object({ activo: z.boolean() }).parse(req.body);
  const e = await prisma.emprestimo.findFirst({ where: { id: String(req.params.id), empresaId: req.ctx.empresaId } });
  if (!e)
    throw notFound('Empréstimo');
  await prisma.emprestimo.update({ where: { id: e.id }, data: { lembretesActivos: activo } });
  await auditar(req, { accao: 'ALTERAR', entidade: 'Emprestimo', entidadeId: e.id, antes: { lembretesActivos: e.lembretesActivos }, depois: { lembretesActivos: activo } });
  res.json({ ok: true });
});
// ---------- Pagamentos ----------

emprestimosRouter.post('/emprestimos/:id/pagamentos', exigir('PAGAMENTOS_REGISTAR'), upload.single('comprovativo'), async (req, res) => {
  const d = z
    .object({
    valor: z.coerce.number().positive('o valor deve ser maior que zero').max(999_999_999_999),
    dataPagamento: zData,
    meioPagamento: z.string().trim().min(2),
    referencia: z.string().trim().optional(),
  })
    .parse(req.body);
  const empresa = await prisma.empresa.findUniqueOrThrow({ where: { id: req.ctx.empresaId } });
  // Não há pagamento sem documento: a foto ou o PDF do comprovativo é sempre obrigatório.
  if (!req.file) throw new HttpError(400, 'Anexe o comprovativo do pagamento (foto ou PDF).');
  if (d.dataPagamento > hoje())
    throw new HttpError(400, 'A data do pagamento não pode ser futura.');
  const ficheiro = req.file ? await guardarComprovativo(req.ctx.empresaId, req.file) : null;
  try {
    const pag = await prisma.$transaction(async (tx) => {
      // Bloqueia o empréstimo para evitar pagamentos simultâneos.
      await tx.$queryRaw `SELECT id FROM "Emprestimo" WHERE id = ${String(req.params.id)} AND "empresaId" = ${req.ctx.empresaId} FOR UPDATE`;
      const e = await tx.emprestimo.findFirst({ where: { id: String(req.params.id), empresaId: req.ctx.empresaId }, include: { pagamentos: true, perdoes: true } });
      if (!e)
        throw notFound('Empréstimo');
      if (['CANCELADA', 'INCOBRAVEL', 'LIQUIDADA'].includes(e.estado))
        throw new HttpError(400, 'Este empréstimo não aceita pagamentos.');
      if (d.dataPagamento < dStr(e.dataEmprestimo))
        throw new HttpError(400, 'A data do pagamento é anterior à data do empréstimo.');
      // Um pagamento anterior a um perdão iria pagar multa que entretanto foi perdoada.
      const ultimoPerdao = e.perdoes.map((x) => dStr(x.data)).sort().at(-1);
      if (ultimoPerdao && d.dataPagamento < ultimoPerdao)
        throw new HttpError(400, `Este empréstimo teve multa perdoada em ${fmtData(ultimoPerdao)}. O pagamento não pode ter data anterior.`);
      const antes = calcular(e, d.dataPagamento);
      const { proximoRecibo } = await tx.empresa.update({
        where: { id: req.ctx.empresaId },
        data: { proximoRecibo: { increment: 1 } },
        select: { proximoRecibo: true },
      });
      const p = await tx.pagamento.create({
        data: {
          empresaId: req.ctx.empresaId,
          emprestimoId: e.id,
          numeroRecibo: proximoRecibo - 1,
          valor: money(paraCents(d.valor)),
          dataPagamento: dDate(d.dataPagamento),
          meioPagamento: d.meioPagamento,
          referencia: d.referencia || null,
          estado: ficheiro ? 'COM_COMPROVATIVO' : 'REGISTADO',
          registadoPorId: req.ctx.userId,
        },
      });
      if (ficheiro) {
        await tx.comprovativo.create({ data: { ...ficheiro, empresaId: req.ctx.empresaId, pagamentoId: p.id, carregadoPorId: req.ctx.userId } });
      }
      const { resultado } = await recalcularEPersistir(tx, req.ctx.empresaId, e.id);
      if (resultado.excessoCents > 0) {
        throw new HttpError(400, `O valor é superior ao saldo em dívida nessa data (${fmtMoeda(antes.saldoCents, empresa.moeda)}). Corrija o valor.`);
      }
      const imp = resultado.imputacoes.find((i) => i.id === p.id)!;
      await auditar(req, {
        accao: 'CRIAR',
        entidade: 'Pagamento',
        entidadeId: p.id,
        depois: { emprestimoId: e.id, ...d, multa: imp.multaCents / 100, juros: imp.jurosCents / 100, capital: imp.capitalCents / 100, comprovativo: !!ficheiro },
      }, tx);
      return { id: p.id, numeroRecibo: p.numeroRecibo, estadoEmprestimo: resultado.estado, saldo: resultado.saldoCents / 100 };
    });
    res.status(201).json(pag);
  }
  catch (err) {
    if (ficheiro)
      await apagarFicheiro(ficheiro.ficheiro);
    throw err;
  }
});

emprestimosRouter.post('/pagamentos/:id/comprovativos', exigir('COMPROVATIVOS_CARREGAR'), upload.single('comprovativo'), async (req, res) => {
  if (!req.file)
    throw new HttpError(400, 'Escolha um ficheiro.');
  const p = await prisma.pagamento.findFirst({ where: { id: String(req.params.id), empresaId: req.ctx.empresaId } });
  if (!p)
    throw notFound('Pagamento');
  if (p.estado === 'ANULADO')
    throw new HttpError(400, 'O pagamento está anulado.');
  const f = await guardarComprovativo(req.ctx.empresaId, req.file);
  const c = await prisma.comprovativo.create({ data: { ...f, empresaId: req.ctx.empresaId, pagamentoId: p.id, carregadoPorId: req.ctx.userId } });
  if (p.estado === 'REGISTADO')
    await prisma.pagamento.update({ where: { id: p.id }, data: { estado: 'COM_COMPROVATIVO' } });
  await auditar(req, { accao: 'CARREGAR_COMPROVATIVO', entidade: 'Pagamento', entidadeId: p.id, depois: { comprovativo: c.id, nome: c.nomeOriginal } });
  res.status(201).json({ id: c.id });
});

/** Comprovativo do próprio empréstimo: a prova de que a empresa entregou o dinheiro ao devedor. */
emprestimosRouter.post('/emprestimos/:id/comprovativos', exigir('EMPRESTIMOS_CRIAR'), upload.single('comprovativo'), async (req, res) => {
  if (!req.file) throw new HttpError(400, 'Escolha um ficheiro.');
  const e = await prisma.emprestimo.findFirst({ where: { id: String(req.params.id), empresaId: req.ctx.empresaId } });
  if (!e) throw notFound('Empréstimo');
  const f = await guardarComprovativo(req.ctx.empresaId, req.file);
  const c = await prisma.comprovativo.create({ data: { ...f, empresaId: req.ctx.empresaId, emprestimoId: e.id, carregadoPorId: req.ctx.userId } });
  await auditar(req, { accao: 'CARREGAR_COMPROVATIVO', entidade: 'Emprestimo', entidadeId: e.id, depois: { comprovativo: c.id, nome: c.nomeOriginal } });
  res.status(201).json({ id: c.id });
});

/** Entrega o comprovativo apenas a utilizadores da mesma empresa (secção 11). */
emprestimosRouter.get('/comprovativos/:id', exigir('CONSULTAR'), async (req, res) => {
  const c = await prisma.comprovativo.findFirst({ where: { id: String(req.params.id), empresaId: req.ctx.empresaId } });
  if (!c)
    throw notFound('Comprovativo');
  res.setHeader('Content-Type', c.tipo);
  res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(c.nomeOriginal)}"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.sendFile(caminhoComprovativo(c.ficheiro));
});

/** Anulação de pagamento: nunca apaga, marca como anulado (RF28 / RNF04). */
emprestimosRouter.post('/pagamentos/:id/anular', exigir('REGISTOS_ANULAR'), async (req, res) => {
  const { justificacao } = z.object({ justificacao: zJustificacao }).parse(req.body);
  await prisma.$transaction(async (tx) => {
    const p = await tx.pagamento.findFirst({ where: { id: String(req.params.id), empresaId: req.ctx.empresaId } });
    if (!p)
      throw notFound('Pagamento');
    if (p.estado === 'ANULADO')
      throw new HttpError(400, 'O pagamento já está anulado.');
    await tx.pagamento.update({
      where: { id: p.id },
      data: { estado: 'ANULADO', anuladoPorId: req.ctx.userId, anuladoEm: new Date(), motivoAnulacao: justificacao },
    });
    const e = await tx.emprestimo.findUniqueOrThrow({ where: { id: p.emprestimoId } });
    if (e.estado === 'LIQUIDADA')
      await tx.emprestimo.update({ where: { id: e.id }, data: { estado: 'ACTIVA' } });
    await recalcularEPersistir(tx, req.ctx.empresaId, p.emprestimoId);
    await auditar(req, { accao: 'ANULAR', entidade: 'Pagamento', entidadeId: p.id, detalhe: justificacao, antes: { estado: p.estado, valor: num(p.valor) }, depois: { estado: 'ANULADO' } }, tx);
  });
  res.json({ ok: true });
});
