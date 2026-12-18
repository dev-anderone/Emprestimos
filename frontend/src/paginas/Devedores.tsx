import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FileDown, FileSpreadsheet, Plus, Search } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api, ApiError, qs, type DevedorFicha, type DevedorLinha } from '../api';
import { useAuth } from '../auth';
import { descarregar, dir, SelectGrupo, useGrupos } from '../componentes';
import { mt } from '../fmt';
import { Badge, Botao, Cabecalho, Campo, Carregando, Cartao, Erro, Input, Modal, Select, Tabela, Textarea, td, tdNum, useAtrasado } from '../ui';

export default function Devedores() {
  const { pode } = useAuth();
  const nav = useNavigate();
  const [sp, setSp] = useSearchParams();
  const situacao = sp.get('situacao') ?? '';
  const buscaDoEndereco = sp.get('busca') ?? '';
  const [busca, setBusca] = useState(buscaDoEndereco);
  // A pesquisa da barra de topo chega pelo endereço (?busca=).
  useEffect(() => setBusca(buscaDoEndereco), [buscaDoEndereco]);
  const buscaLenta = useAtrasado(busca);
  const [grupoId, setGrupoId] = useState('');
  const [novo, setNovo] = useState(false);
  const q = useQuery({
    queryKey: ['devedores', buscaLenta, grupoId],
    queryFn: () => api.get<DevedorLinha[]>(`/devedores${qs({ busca: buscaLenta, grupoId })}`),
    placeholderData: (a) => a,
  });
  // ?situacao=atraso mostra só quem tem empréstimos em atraso (é assim que o card do Painel abre).
  const lista = (q.data ?? []).filter((d) => situacao !== 'atraso' || d.emAtraso);
  return (
    <div>
      <Cabecalho titulo="Devedores" sub={q.data ? `${lista.length} registo(s)` : undefined}>
        {pode('PDF_DESCARREGAR') && (
          <>
            <Botao variante="secundario" onClick={() => descarregar(`/relatorios/devedores/xlsx${qs({ grupoId, estado: situacao === 'atraso' ? 'EM_ATRASO' : '' })}`)}>
              <FileSpreadsheet className="size-4" /> Excel
            </Botao>
            <Botao variante="secundario" onClick={() => descarregar(`/relatorios/devedores/pdf${qs({ grupoId, estado: situacao === 'atraso' ? 'EM_ATRASO' : '' })}`)}>
              <FileDown className="size-4" /> PDF
            </Botao>
          </>
        )}
        {pode('DEVEDORES_GERIR') && (
          <Botao onClick={() => setNovo(true)}>
            <Plus className="size-4" /> Novo devedor
          </Botao>
        )}
      </Cabecalho>
      <div className="mb-4 grid gap-2 sm:grid-cols-[1fr_12rem_16rem]">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-2.5 size-4 text-muted-foreground" />
          <Input className="pl-9" placeholder="Procurar por nome, documento ou telefone" value={busca} onChange={(e) => setBusca(e.target.value)} />
        </div>
        <Select
          value={situacao}
          onChange={(e) => {
            const n = new URLSearchParams(sp);
            if (e.target.value) n.set('situacao', e.target.value);
            else n.delete('situacao');
            setSp(n, { replace: true });
          }}
        >
          <option value="">Todos</option>
          <option value="atraso">Só em atraso</option>
        </Select>
        <SelectGrupo valor={grupoId} mudar={setGrupoId} />
      </div>
      <Cartao semPadding>
        {q.isLoading ? (
          <Carregando />
        ) : q.error ? (
          <div className="p-4">
            <Erro erro={q.error} />
          </div>
        ) : (
          <>
            <div className="hidden md:block">
              <Tabela vazio={!lista.length} cabecalho={['Nome', 'Contacto', 'Grupo', 'Empréstimos', dir('Devia devolver'), dir('Multas'), dir('Já pagou'), dir('Deve agora'), 'Atraso']}>
                {lista.map((d) => (
                  <tr key={d.id} className="cursor-pointer" onClick={() => nav(`/devedores/${d.id}`)}>
                    <td className={td}>
                      <div className="font-medium text-foreground">{d.nomeCompleto}</div>
                      {d.documentoIdentificacao && <div className="text-xs text-muted-foreground">{d.documentoIdentificacao}</div>}
                    </td>
                    <td className={`${td}`}>{d.telefone ?? d.email ?? '—'}</td>
                    <td className={`${td}`}>{d.grupo?.nome ?? '—'}</td>
                    <td className={td}>{d.emprestimosAbertos}</td>
                    <td className={tdNum}>{mt(d.deviaPagar)}</td>
                    <td className={tdNum}>{mt(d.multas)}</td>
                    <td className={tdNum}>{mt(d.pago)}</td>
                    <td className={`${tdNum} font-semibold`}>{mt(d.saldo)}</td>
                    <td className={td}>{d.emAtraso ? <Badge cor="bg-primary text-primary-foreground">{d.maxDiasAtraso} dia(s)</Badge> : '—'}</td>
                  </tr>
                ))}
              </Tabela>
            </div>
            <ul className="divide-y divide-border md:hidden">
              {!lista.length && <li className="p-6 text-center text-sm text-muted-foreground">Sem registos.</li>}
              {lista.map((d) => (
                <li key={d.id}>
                  <Link to={`/devedores/${d.id}`} className="flex items-center justify-between gap-2 px-4 py-3 active:bg-muted">
                    <div className="min-w-0">
                      <div className="truncate font-medium">{d.nomeCompleto}</div>
                      <div className="truncate text-xs text-muted-foreground">
                        {d.grupo?.nome ?? 'Sem grupo'} · {d.telefone ?? '—'}
                      </div>
                      {d.saldo > 0 && (
                        <div className="text-xs text-muted-foreground">
                          devia devolver {mt(d.deviaPagar)} · multas {mt(d.multas)}
                        </div>
                      )}
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="num text-sm font-semibold">{mt(d.saldo)}</div>
                      {d.emAtraso && <Badge cor="bg-primary text-primary-foreground">{d.maxDiasAtraso}d atraso</Badge>}
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </Cartao>
      <Modal aberto={novo} fechar={() => setNovo(false)} titulo="Novo devedor">
        <FormDevedor
          depois={(id) => {
            setNovo(false);
            nav(`/devedores/${id}`);
          }}
        />
      </Modal>
    </div>
  );
}

/** Formulário de criação/edição de devedor, com aviso de documento repetido. */
export function FormDevedor({ inicial, depois }: { inicial?: DevedorFicha; depois: (id: string) => void }) {
  const { pode } = useAuth();
  const qc = useQueryClient();
  const { data: grupos } = useGrupos();
  const [f, setF] = useState({
    nomeCompleto: inicial?.nomeCompleto ?? '',
    documentoIdentificacao: inicial?.documentoIdentificacao ?? '',
    telefone: inicial?.telefone ?? '',
    email: inicial?.email ?? '',
    morada: inicial?.morada ?? '',
    grupoId: inicial?.grupoId ?? '',
    observacoes: inicial?.observacoes ?? '',
    taxaJuroIndividual: inicial?.taxaJuroIndividual != null ? String(inicial.taxaJuroIndividual) : '',
    lembretesActivos: inicial?.lembretesActivos ?? true,
  });
  const [duplicado, setDuplicado] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });

  const m = useMutation({
    mutationFn: (confirmar: boolean) => {
      const corpo = {
        ...f,
        grupoId: f.grupoId || null,
        taxaJuroIndividual: f.taxaJuroIndividual === '' ? null : Number(f.taxaJuroIndividual.replace(',', '.')),
        confirmarDuplicado: confirmar,
      };
      if (!pode('TAXA_INDIVIDUAL')) delete (corpo as Partial<typeof corpo>).taxaJuroIndividual;
      return inicial ? api.put<{ id: string }>(`/devedores/${inicial.id}`, corpo).then(() => ({ id: inicial.id })) : api.post<{ id: string }>('/devedores', corpo);
    },
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ['devedores'] });
      qc.invalidateQueries({ queryKey: ['devedor'] });
      qc.invalidateQueries({ queryKey: ['grupos'] });
      depois(r.id);
    },
    onError: (e) => {
      if (e instanceof ApiError && e.status === 409 && e.data.duplicado) setDuplicado(e.message);
    },
  });

  const enviar = (ev: FormEvent) => {
    ev.preventDefault();
    setDuplicado(null);
    m.mutate(false);
  };

  return (
    <form onSubmit={enviar} className="space-y-3">
      <Campo rotulo="Nome completo *">
        <Input required minLength={2} value={f.nomeCompleto} onChange={set('nomeCompleto')} autoFocus />
      </Campo>
      <div className="grid gap-3 sm:grid-cols-2">
        <Campo rotulo="Documento (BI / NUIT)">
          <Input value={f.documentoIdentificacao} onChange={set('documentoIdentificacao')} />
        </Campo>
        <Campo rotulo="Telefone">
          <Input type="tel" value={f.telefone} onChange={set('telefone')} />
        </Campo>
      </div>
      <Campo rotulo="Email" ajuda="Usado para os lembretes de pagamento.">
        <Input type="email" value={f.email} onChange={set('email')} />
      </Campo>
      <Campo rotulo="Morada">
        <Input value={f.morada} onChange={set('morada')} />
      </Campo>
      <div>
        <Campo rotulo="Grupo">
          <Select value={f.grupoId} onChange={set('grupoId')}>
            <option value="">Sem grupo</option>
            {grupos?.map((g) => (
              <option key={g.id} value={g.id}>
                {g.nome}
              </option>
            ))}
          </Select>
        </Campo>
      </div>
      {pode('TAXA_INDIVIDUAL') && (
        <Campo rotulo="Taxa de juro individual (%)" ajuda="Vazio = taxa da empresa.">
          <Input inputMode="decimal" value={f.taxaJuroIndividual} onChange={set('taxaJuroIndividual')} />
        </Campo>
      )}
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={f.lembretesActivos} onChange={(e) => setF({ ...f, lembretesActivos: e.target.checked })} />
        Enviar lembretes por email
      </label>
      <Campo rotulo="Observações">
        <Textarea rows={2} value={f.observacoes} onChange={set('observacoes')} />
      </Campo>
      {duplicado ? (
        <div className="space-y-2 rounded-sm border bg-muted p-3 text-sm text-foreground">
          <p>{duplicado}</p>
          <div className="flex gap-2">
            <Botao type="button" variante="secundario" onClick={() => setDuplicado(null)}>
              Corrigir
            </Botao>
            <Botao type="button" carregando={m.isPending} onClick={() => m.mutate(true)}>
              Gravar mesmo assim
            </Botao>
          </div>
        </div>
      ) : (
        m.error && <Erro erro={m.error} />
      )}
      <div className="flex justify-end pt-2">
        <Botao type="submit" carregando={m.isPending}>
          {inicial ? 'Guardar alterações' : 'Registar devedor'}
        </Botao>
      </div>
    </form>
  );
}
