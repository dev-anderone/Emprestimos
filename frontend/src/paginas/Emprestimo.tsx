import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ban, Bell, BellOff, FileDown, Gift, Percent, Receipt, RotateCcw, Paperclip, Plus, Upload, XCircle } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, type EmprestimoDetalhe, type Pagamento } from '../api';
import { useAuth } from '../auth';
import { descarregar } from '../componentes';
import { BASES_MULTA, data, dataHora, descreverMulta, hojeISO, lerValor, MEIOS_PAGAMENTO, mt, pct, valorLido } from '../fmt';
import { Badge, Botao, Cabecalho, Campo, Carregando, Cartao, Erro, EstadoBadge, Input, Linha, Modal, Select, Textarea } from '../ui';

const ESTADO_PAG: Record<Pagamento['estado'], { label: string; cor: string }> = {
  REGISTADO: { label: 'Sem comprovativo', cor: 'border text-foreground' },
  COM_COMPROVATIVO: { label: 'Com comprovativo', cor: 'border text-foreground' },
  VALIDADO: { label: 'Validado', cor: 'border text-foreground' },
  ANULADO: { label: 'Anulado', cor: 'bg-muted text-muted-foreground line-through' },
};

type Accao = { tipo: 'pagar' } | { tipo: 'perdoar' } | { tipo: 'base' } | { tipo: 'reabrir' } | { tipo: 'estado'; estado: 'CANCELADA' | 'INCOBRAVEL' } | { tipo: 'anular'; p: Pagamento } | { tipo: 'anexar'; p: Pagamento } | { tipo: 'anexar-emprestimo' };

export default function Emprestimo() {
  const { id } = useParams();
  const { pode } = useAuth();
  const qc = useQueryClient();
  const [accao, setAccao] = useState<Accao | null>(null);
  const q = useQuery({ queryKey: ['emprestimo', id], queryFn: () => api.get<EmprestimoDetalhe>(`/emprestimos/${id}`) });
  const actualizar = () => {
    setAccao(null);
    for (const k of ['emprestimo', 'emprestimos', 'emprestimos-painel', 'devedor', 'devedores', 'painel', 'alertas', 'grupos']) qc.invalidateQueries({ queryKey: [k] });
  };
  const lembretes = useMutation({
    mutationFn: (activo: boolean) => api.patch(`/emprestimos/${id}/lembretes`, { activo }),
    onSuccess: actualizar,
  });

  if (q.isLoading) return <Carregando />;
  if (q.error) return <Erro erro={q.error} />;
  const e = q.data!;
  const aberto = !['LIQUIDADA', 'CANCELADA', 'INCOBRAVEL'].includes(e.estado);
  // `multa` já vem com o perdão descontado.
  const multaPorPagar = Math.max(0, e.multa - e.pagoMulta);
  const outraBase = e.regraMulta.base === 'CAPITAL_INICIAL' ? 'CAPITAL_EM_DIVIDA' : 'CAPITAL_INICIAL';

  return (
    <div>
      <Cabecalho
        titulo={
          <span className="flex flex-wrap items-center gap-2">
            <Link to={`/devedores/${e.devedorId}`} className="hover:underline">
              {e.devedor?.nomeCompleto}
            </Link>
            <EstadoBadge estado={e.estado} />
          </span>
        }
        sub={`Empréstimo de ${data(e.dataEmprestimo)} · devolução ${data(e.dataDevolucao)}${e.diasAtraso > 0 ? ` · ${e.diasAtraso} dia(s) de atraso` : ''}`}
      >
        {aberto && pode('PAGAMENTOS_REGISTAR') && (
          <Botao onClick={() => setAccao({ tipo: 'pagar' })}>
            <Plus className="size-4" /> Registar pagamento
          </Botao>
        )}
      </Cabecalho>

      {e.motivoEstado && (e.estado === 'CANCELADA' || e.estado === 'INCOBRAVEL') && (
        <div className="mb-4 rounded-sm border border-border bg-muted p-3 text-sm text-foreground">
          <b>{e.estado === 'CANCELADA' ? 'Anulado' : 'Marcado como incobrável'}</b>
          {e.anuladoPor && ` por ${e.anuladoPor}`}
          {e.anuladoEm && ` em ${dataHora(e.anuladoEm)}`}: {e.motivoEstado}
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-5">
          <Cartao
            titulo={`Comprovativo do empréstimo (${e.comprovativos.length})`}
            accao={
              pode('EMPRESTIMOS_CRIAR') && (
                <Botao variante="fantasma" onClick={() => setAccao({ tipo: 'anexar-emprestimo' })}>
                  <Upload className="size-4" /> Anexar
                </Botao>
              )
            }
          >
            {!e.comprovativos.length ? (
              <p className="text-sm text-muted-foreground">Sem comprovativo da entrega do dinheiro.</p>
            ) : (
              <ul className="space-y-1.5">
                {e.comprovativos.map((c) => (
                  <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <a href={`/api/comprovativos/${c.id}`} target="_blank" rel="noopener" className="inline-flex items-center gap-1.5 font-medium hover:underline">
                      <Paperclip className="size-4" /> {c.nomeOriginal}
                    </a>
                    <span className="text-xs text-muted-foreground">
                      {dataHora(c.carregadoEm)} · {c.carregadoPor}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Cartao>
          <Cartao titulo={`Pagamentos (${e.pagamentos.length})`} semPadding>
            {!e.pagamentos.length && <p className="p-6 text-center text-sm text-muted-foreground">Ainda não há pagamentos.</p>}
            <ul className="divide-y divide-border">
              {e.pagamentos.map((p) => (
                <li key={p.id} className={`px-4 py-3 ${p.estado === 'ANULADO' ? 'opacity-60' : ''}`}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`num font-semibold ${p.estado === 'ANULADO' ? 'line-through' : ''}`}>{mt(p.valor)}</span>
                        <Badge cor={ESTADO_PAG[p.estado].cor}>{ESTADO_PAG[p.estado].label}</Badge>
                        <span className="text-xs text-muted-foreground">Recibo n.º {String(p.numeroRecibo).padStart(6, '0')}</span>
                      </div>
                      <div className="mt-0.5 text-xs text-muted-foreground">
                        {data(p.dataPagamento)} · {p.meioPagamento}
                        {p.referencia && ` · ref. ${p.referencia}`} · registado por {p.registadoPor}
                      </div>
                      {p.estado !== 'ANULADO' && (
                        <div className="mt-0.5 text-xs text-muted-foreground">
                          Multa {mt(p.parteMulta)} · Juros {mt(p.parteJuros)} · Capital {mt(p.parteCapital)}
                        </div>
                      )}
                      {p.estado === 'ANULADO' && (
                        <div className="mt-0.5 text-xs">
                          Anulado por {p.anuladoPor} em {dataHora(p.anuladoEm)}: {p.motivoAnulacao}
                        </div>
                      )}
                      {p.comprovativos.length > 0 && (
                        <div className="mt-1 flex flex-wrap gap-2">
                          {p.comprovativos.map((c) => (
                            <a key={c.id} href={`/api/comprovativos/${c.id}`} target="_blank" rel="noopener" className="inline-flex items-center gap-1 text-xs text-foreground hover:underline">
                              <Paperclip className="size-3" /> {c.nomeOriginal}
                            </a>
                          ))}
                        </div>
                      )}
                    </div>
                    {p.estado !== 'ANULADO' && (
                      <div className="flex gap-1">
                        <IconeBotao titulo="Recibo" onClick={() => descarregar(`/pagamentos/${p.id}/recibo`)}>
                          <Receipt className="size-4" />
                        </IconeBotao>
                        {pode('COMPROVATIVOS_CARREGAR') && (
                          <IconeBotao titulo="Anexar comprovativo" onClick={() => setAccao({ tipo: 'anexar', p })}>
                            <Upload className="size-4" />
                          </IconeBotao>
                        )}
                        {pode('REGISTOS_ANULAR') && (
                          <IconeBotao titulo="Anular pagamento" onClick={() => setAccao({ tipo: 'anular', p })}>
                            <XCircle className="size-4" />
                          </IconeBotao>
                        )}
                      </div>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </Cartao>

          {e.notificacoes.length > 0 && (
            <Cartao titulo="Lembretes enviados" semPadding>
              <ul className="divide-y divide-border text-sm">
                {e.notificacoes.map((n) => (
                  <li key={n.id} className="flex flex-wrap justify-between gap-2 px-4 py-2">
                    <span>
                      {n.assunto} <span className="text-xs text-muted-foreground">→ {n.destinatario}</span>
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {dataHora(n.enviadoEm)} · {n.estado === 'ENVIADO' ? 'enviado' : n.estado === 'SIMULADO' ? 'simulado (sem SMTP)' : `falhou${n.erro ? `: ${n.erro}` : ''}`}
                    </span>
                  </li>
                ))}
              </ul>
            </Cartao>
          )}
        </div>

        <div className="space-y-5">
          <Cartao titulo="Contas">
            {e.diasAtraso > 0 && (
              <div className="mb-3 rounded-sm border bg-muted p-3">
                <Linha rotulo="Dias de atraso" valor={`${e.diasAtraso} dia(s)`} forte />
                <Linha rotulo="Devia pagar (no prazo)" valor={mt(e.totalNoPrazo)} />
                <Linha rotulo="Multa pelo atraso" valor={mt(e.multa)} />
                <Linha rotulo="Com multa paga" valor={mt(e.totalDivida)} forte />
              </div>
            )}
            <Linha rotulo="Capital" valor={mt(e.capital)} />
            <Linha rotulo={`Juros (${pct(e.taxaJuro, 2)})`} valor={mt(e.juros)} />
            <Linha rotulo="Multa acumulada" valor={mt(e.multa + e.multaPerdoada)} />
            {e.multaPerdoada > 0 && <Linha rotulo="Multa perdoada" valor={`− ${mt(e.multaPerdoada)}`} />}
            <div className="my-1 border-t border-border" />
            <Linha rotulo="Total da dívida" valor={mt(e.totalDivida)} forte />
            <Linha rotulo="Pago" valor={`− ${mt(e.pago)}`} />
            <div className="my-1 border-t border-border" />
            <Linha rotulo="Saldo em dívida" valor={mt(e.saldo)} forte cor="text-foreground text-base" />
            <p className="mt-3 text-xs text-muted-foreground">Multa: {descreverMulta(e.regraMulta)}</p>
          </Cartao>

          <Cartao titulo="Acções">
            <div className="flex flex-col items-stretch gap-2">
              {pode('LEMBRETES_CONFIG') && aberto && (
                <Botao variante="secundario" carregando={lembretes.isPending} onClick={() => lembretes.mutate(!e.lembretesActivos)}>
                  {e.lembretesActivos ? <BellOff className="size-4" /> : <Bell className="size-4" />}
                  {e.lembretesActivos ? 'Desligar lembretes' : 'Ligar lembretes'}
                </Botao>
              )}
              {pode('MULTA_PERDOAR') && multaPorPagar > 0 && e.estado !== 'CANCELADA' && (
                <Botao variante="secundario" onClick={() => setAccao({ tipo: 'perdoar' })}>
                  <Gift className="size-4" /> Perdoar multa
                </Botao>
              )}
              {pode('TAXA_INDIVIDUAL') && aberto && e.regraMulta.tipo !== 'NENHUMA' && e.regraMulta.tipo !== 'VALOR_FIXO_UNICO' && (
                <Botao variante="secundario" onClick={() => setAccao({ tipo: 'base' })}>
                  <Percent className="size-4" /> Multa sobre: {BASES_MULTA[e.regraMulta.base].toLowerCase()}
                </Botao>
              )}
              {pode('PDF_DESCARREGAR') && (
                <Botao variante="secundario" onClick={() => descarregar(`/devedores/${e.devedorId}/pdf`)}>
                  <FileDown className="size-4" /> Histórico do devedor
                </Botao>
              )}
              {pode('REGISTOS_ANULAR') && aberto && e.saldo > 0 && (
                <Botao variante="secundario" onClick={() => setAccao({ tipo: 'estado', estado: 'INCOBRAVEL' })}>
                  <Ban className="size-4" /> Marcar como incobrável
                </Botao>
              )}
              {pode('REGISTOS_ANULAR') && e.estado !== 'CANCELADA' && (
                <Botao variante="secundario" onClick={() => setAccao({ tipo: 'estado', estado: 'CANCELADA' })}>
                  <XCircle className="size-4" /> Anular empréstimo
                </Botao>
              )}
              {pode('REGISTOS_ANULAR') && (e.estado === 'CANCELADA' || e.estado === 'INCOBRAVEL') && (
                <Botao variante="secundario" onClick={() => setAccao({ tipo: 'reabrir' })}>
                  <RotateCcw className="size-4" /> Reabrir empréstimo
                </Botao>
              )}
              {lembretes.error && <Erro erro={lembretes.error} />}
            </div>
            <p className="mt-3 text-xs text-muted-foreground">
              Registado por {e.criadoPor} em {dataHora(e.criadoEm)}
            </p>
            {e.observacoes && <p className="mt-2 whitespace-pre-line text-sm text-muted-foreground">{e.observacoes}</p>}
          </Cartao>
        </div>
      </div>

      <Modal aberto={accao?.tipo === 'pagar'} fechar={() => setAccao(null)} titulo="Registar pagamento">
        <FormPagamento e={e} depois={actualizar} />
      </Modal>
      <Modal aberto={accao?.tipo === 'perdoar'} fechar={() => setAccao(null)} titulo="Perdoar multa">
        <FormJustificado
          url={`/emprestimos/${e.id}/perdoar-multa`}
          comValor={multaPorPagar}
          texto={`Multa por pagar: ${mt(multaPorPagar)}. Indique quanto perdoar.`}
          botao="Perdoar"
          depois={actualizar}
        />
      </Modal>
      <Modal aberto={accao?.tipo === 'base'} fechar={() => setAccao(null)} titulo="Multa sobre que valor">
        {accao?.tipo === 'base' && (
          <FormJustificado
            url={`/emprestimos/${e.id}/base-multa`}
            extra={{ base: outraBase }}
            texto={`Passa a incidir sobre: ${BASES_MULTA[outraBase].toLowerCase()}. A multa e a repartição dos pagamentos já feitos são recalculadas.`}
            botao="Mudar"
            depois={actualizar}
          />
        )}
      </Modal>
      <Modal aberto={accao?.tipo === 'reabrir'} fechar={() => setAccao(null)} titulo="Reabrir empréstimo">
        {accao?.tipo === 'reabrir' && <FormJustificado url={`/emprestimos/${e.id}/reabrir`} texto="O empréstimo volta a contar como dívida e a aceitar pagamentos." botao="Reabrir" depois={actualizar} />}
      </Modal>
      <Modal aberto={accao?.tipo === 'estado'} fechar={() => setAccao(null)} titulo={accao?.tipo === 'estado' && accao.estado === 'CANCELADA' ? 'Anular empréstimo' : 'Marcar como incobrável'}>
        {accao?.tipo === 'estado' && (
          <FormJustificado
            url={`/emprestimos/${e.id}/estado`}
            extra={{ estado: accao.estado }}
            texto={
              accao.estado === 'CANCELADA'
                ? 'Use só para empréstimos registados por engano. É preciso anular antes todos os pagamentos.'
                : 'O empréstimo deixa de contar como dívida a receber, mas fica no histórico.'
            }
            botao="Confirmar"
            perigo
            depois={actualizar}
          />
        )}
      </Modal>
      <Modal aberto={accao?.tipo === 'anular'} fechar={() => setAccao(null)} titulo="Anular pagamento">
        {accao?.tipo === 'anular' && (
          <FormJustificado
            url={`/pagamentos/${accao.p.id}/anular`}
            texto={`Pagamento nº ${accao.p.numeroRecibo} de ${mt(accao.p.valor)}. O saldo do empréstimo será recalculado.`}
            botao="Anular pagamento"
            perigo
            depois={actualizar}
          />
        )}
      </Modal>
      <Modal aberto={accao?.tipo === 'anexar'} fechar={() => setAccao(null)} titulo="Anexar comprovativo">
        {accao?.tipo === 'anexar' && <FormAnexo url={`/pagamentos/${accao.p.id}/comprovativos`} depois={actualizar} />}
      </Modal>
      <Modal aberto={accao?.tipo === 'anexar-emprestimo'} fechar={() => setAccao(null)} titulo="Anexar comprovativo do empréstimo">
        {accao?.tipo === 'anexar-emprestimo' && <FormAnexo url={`/emprestimos/${e.id}/comprovativos`} depois={actualizar} />}
      </Modal>
    </div>
  );
}

function IconeBotao({ titulo, onClick, children }: { titulo: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button title={titulo} aria-label={titulo} onClick={onClick} className={`rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground`}>
      {children}
    </button>
  );
}

function FormPagamento({ e, depois }: { e: EmprestimoDetalhe; depois: () => void }) {
  const { pode } = useAuth();
  const [f, setF] = useState({ valor: '', dataPagamento: hojeISO(), meioPagamento: MEIOS_PAGAMENTO[0], referencia: '' });
  const [ficheiro, setFicheiro] = useState<File | null>(null);
  const m = useMutation({
    mutationFn: () => {
      const fd = new FormData();
      fd.set('valor', String(lerValor(f.valor)));
      fd.set('dataPagamento', f.dataPagamento);
      fd.set('meioPagamento', f.meioPagamento);
      if (f.referencia) fd.set('referencia', f.referencia);
      if (ficheiro) fd.set('comprovativo', ficheiro);
      return api.post<{ id: string }>('/emprestimos/' + e.id + '/pagamentos', fd);
    },
    onSuccess: (p) => {
      depois();
      // O recibo sai logo a seguir ao pagamento.
      void descarregar(`/pagamentos/${p.id}/recibo`);
    },
  });
  const enviar = (ev: FormEvent) => {
    ev.preventDefault();
    m.mutate();
  };
  return (
    <form onSubmit={enviar} className="space-y-3">
      <div className="rounded-sm bg-muted p-3 text-sm text-foreground">
        Saldo em dívida: <b className="num">{mt(e.saldo)}</b>
        <button type="button" className="ml-2 text-xs font-medium underline" onClick={() => setF({ ...f, valor: String(e.saldo).replace('.', ',') })}>
          pagar tudo
        </button>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Campo rotulo="Valor *" ajuda={valorLido(f.valor)}>
          <Input required inputMode="decimal" value={f.valor} onChange={(ev) => setF({ ...f, valor: ev.target.value })} className="num" autoFocus />
        </Campo>
        <Campo rotulo="Data *">
          <Input type="date" required max={hojeISO()} min={e.dataEmprestimo} value={f.dataPagamento} onChange={(ev) => setF({ ...f, dataPagamento: ev.target.value })} />
        </Campo>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Campo rotulo="Meio de pagamento">
          <Select value={f.meioPagamento} onChange={(ev) => setF({ ...f, meioPagamento: ev.target.value })}>
            {MEIOS_PAGAMENTO.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </Select>
        </Campo>
        <Campo rotulo="Referência">
          <Input value={f.referencia} onChange={(ev) => setF({ ...f, referencia: ev.target.value })} placeholder="ex.: ID da transacção" />
        </Campo>
      </div>
      <Campo rotulo="Comprovativo *" ajuda="Foto ou PDF, até 5 MB.">
        <Input type="file" required accept="image/jpeg,image/png,application/pdf" onChange={(ev) => setFicheiro(ev.target.files?.[0] ?? null)} />
      </Campo>
      <p className="text-xs text-muted-foreground">O valor paga primeiro a multa, depois os juros e por fim o capital.</p>
      <Erro erro={m.error} />
      <div className="flex justify-end">
        <Botao type="submit" carregando={m.isPending}>
          Registar pagamento
        </Botao>
      </div>
    </form>
  );
}

function FormJustificado({
  url,
  texto,
  botao,
  depois,
  perigo,
  comValor,
  extra = {},
}: {
  url: string;
  texto: string;
  botao: string;
  depois: () => void;
  perigo?: boolean;
  comValor?: number;
  extra?: Record<string, unknown>;
}) {
  const [justificacao, setJ] = useState('');
  const [valor, setValor] = useState(comValor != null ? String(comValor).replace('.', ',') : '');
  const m = useMutation({
    mutationFn: () => api.post(url, { ...extra, justificacao, ...(comValor != null ? { valor: lerValor(valor) } : {}) }),
    onSuccess: depois,
  });
  const enviar = (ev: FormEvent) => {
    ev.preventDefault();
    m.mutate();
  };
  return (
    <form onSubmit={enviar} className="space-y-3">
      <p className="text-sm text-muted-foreground">{texto}</p>
      {comValor != null && (
        <Campo rotulo="Valor a perdoar" ajuda={valorLido(valor)}>
          <Input required inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} className="num" />
        </Campo>
      )}
      <Campo rotulo="Justificação *" ajuda="Fica registada na auditoria.">
        <Textarea required minLength={5} rows={3} value={justificacao} onChange={(e) => setJ(e.target.value)} autoFocus />
      </Campo>
      <Erro erro={m.error} />
      <div className="flex justify-end">
        <Botao type="submit" variante={perigo ? 'perigo' : 'primario'} carregando={m.isPending}>
          {botao}
        </Botao>
      </div>
    </form>
  );
}

function FormAnexo({ url, depois }: { url: string; depois: () => void }) {
  const [ficheiro, setFicheiro] = useState<File | null>(null);
  const m = useMutation({
    mutationFn: () => {
      const fd = new FormData();
      fd.set('comprovativo', ficheiro!);
      return api.post(url, fd);
    },
    onSuccess: depois,
  });
  return (
    <div className="space-y-3">
      <Campo rotulo="Ficheiro" ajuda="JPG, PNG ou PDF, até 5 MB.">
        <Input type="file" accept="image/jpeg,image/png,application/pdf" onChange={(e) => setFicheiro(e.target.files?.[0] ?? null)} />
      </Campo>
      <Erro erro={m.error} />
      <div className="flex justify-end">
        <Botao disabled={!ficheiro} carregando={m.isPending} onClick={() => m.mutate()}>
          <Upload className="size-4" /> Carregar
        </Botao>
      </div>
    </div>
  );
}
