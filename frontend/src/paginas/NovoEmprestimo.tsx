import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api, qs, type BaseMulta, type DevedorLinha, type PeriodoMulta, type TipoMulta } from '../api';
import { useAuth } from '../auth';
import { BASES_MULTA, data, descreverMulta, hojeISO, lerValor, mt, PERIODOS, somarDias, TIPOS_MULTA } from '../fmt';
import { Botao, Cabecalho, Campo, Cartao, Erro, Input, Linha, Select, Textarea, useAtrasado } from '../ui';

interface Proposta {
  devedor: { id: string; nomeCompleto: string };
  taxaJuro: number;
  origemTaxa: 'devedor' | 'empresa';
  capitalSocial: number;
  capitalDisponivel: number;
  tipoMulta: TipoMulta;
  periodoMulta: PeriodoMulta;
  valorMulta: number;
  tectoMultaPct: number | null;
  diasTolerancia: number;
}

const n = (s: string) => Number(String(s).replace(/\s/g, '').replace(',', '.'));

export default function NovoEmprestimo() {
  const { pode } = useAuth();
  const nav = useNavigate();
  const qc = useQueryClient();
  const [sp] = useSearchParams();
  const [devedorId, setDevedorId] = useState(sp.get('devedorId') ?? '');
  const [busca, setBusca] = useState('');
  const buscaLenta = useAtrasado(busca);
  const devs = useQuery({
    queryKey: ['devedores', buscaLenta, ''],
    queryFn: () => api.get<DevedorLinha[]>(`/devedores${qs({ busca: buscaLenta })}`),
    enabled: !devedorId,
    placeholderData: (a) => a,
  });
  const prop = useQuery({
    queryKey: ['proposta', devedorId],
    queryFn: () => api.get<Proposta>(`/emprestimos/proposta?devedorId=${devedorId}`),
    enabled: !!devedorId,
  });

  const hoje = hojeISO();
  const [f, setF] = useState({
    capital: '',
    dataEmprestimo: hoje,
    dataDevolucao: somarDias(hoje, 30),
    taxaJuro: '',
    tipoMulta: 'NENHUMA' as TipoMulta,
    periodoMulta: 'DIA' as PeriodoMulta,
    valorMulta: '',
    tectoMultaPct: '',
    diasTolerancia: '0',
    baseMulta: 'CAPITAL_INICIAL' as BaseMulta,
    observacoes: '',
  });
  const [ajustar, setAjustar] = useState(false);
  const [ficheiro, setFicheiro] = useState<File | null>(null);
  useEffect(() => {
    const p = prop.data;
    if (!p) return;
    setF((f) => ({
      ...f,
      taxaJuro: String(p.taxaJuro),
      tipoMulta: p.tipoMulta,
      periodoMulta: p.periodoMulta,
      valorMulta: String(p.valorMulta),
      tectoMultaPct: p.tectoMultaPct == null ? '' : String(p.tectoMultaPct),
      diasTolerancia: String(p.diasTolerancia),
    }));
    setAjustar(false);
  }, [prop.data]);

  const capital = lerValor(f.capital) || 0;
  const taxa = n(f.taxaJuro) || 0;
  const juros = Math.round(capital * taxa) / 100;
  const disponivel = Math.max(0, prop.data?.capitalDisponivel ?? 0);
  const semCapital = !!prop.data && disponivel <= 0;
  const excede = !!prop.data && !semCapital && capital > disponivel;
  const regra = { tipo: f.tipoMulta, periodo: f.periodoMulta, valor: (f.tipoMulta === 'VALOR_FIXO_UNICO' ? lerValor(f.valorMulta) : n(f.valorMulta)) || 0, tectoPct: f.tectoMultaPct === '' ? null : n(f.tectoMultaPct), diasTolerancia: Number(f.diasTolerancia) || 0, base: f.baseMulta };

  const m = useMutation({
    mutationFn: () =>
      api.post<{ id: string }>('/emprestimos', {
        devedorId,
        capital,
        dataEmprestimo: f.dataEmprestimo,
        dataDevolucao: f.dataDevolucao,
        observacoes: f.observacoes || null,
        ...(ajustar
          ? { taxaJuro: taxa, tipoMulta: f.tipoMulta, periodoMulta: f.periodoMulta, valorMulta: regra.valor, tectoMultaPct: regra.tectoPct, diasTolerancia: regra.diasTolerancia, baseMulta: f.baseMulta }
          : {}),
      }),
    onSuccess: async (r) => {
      // O comprovativo da entrega do dinheiro é guardado junto ao empréstimo acabado de criar.
      if (ficheiro) {
        const fd = new FormData();
        fd.set('comprovativo', ficheiro);
        await api.post(`/emprestimos/${r.id}/comprovativos`, fd).catch((e) => alert(`O empréstimo ficou registado, mas o comprovativo não foi carregado (${(e as Error).message}). Anexe-o na página do empréstimo.`));
      }
      for (const k of ['emprestimos', 'emprestimos-painel', 'devedor', 'devedores', 'painel', 'alertas', 'grupos', 'proposta']) qc.invalidateQueries({ queryKey: [k] });
      nav(`/emprestimos/${r.id}`, { replace: true });
    },
  });
  const enviar = (e: FormEvent) => {
    e.preventDefault();
    m.mutate();
  };
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });

  if (!devedorId) {
    return (
      <div className="mx-auto max-w-2xl">
        <Cabecalho titulo="Novo empréstimo" sub="1. Escolha o devedor" />
        <Cartao>
          <div className="relative mb-3">
            <Search className="pointer-events-none absolute left-3 top-2.5 size-4 text-muted-foreground" />
            <Input className="pl-9" placeholder="Procurar por nome, documento ou telefone" value={busca} onChange={(e) => setBusca(e.target.value)} autoFocus />
          </div>
          <ul className="max-h-[60vh] divide-y divide-border overflow-y-auto">
            {devs.data?.map((d) => (
              <li key={d.id}>
                <button className="flex w-full items-center justify-between gap-2 px-2 py-2.5 text-left hover:bg-muted" onClick={() => setDevedorId(d.id)}>
                  <span>
                    <span className="block font-medium">{d.nomeCompleto}</span>
                    <span className="text-xs text-muted-foreground">{d.grupo?.nome ?? 'Sem grupo'}</span>
                  </span>
                  {d.saldo > 0 && <span className="num text-xs text-muted-foreground">deve {mt(d.saldo)}</span>}
                </button>
              </li>
            ))}
            {devs.data && !devs.data.length && <li className="p-4 text-center text-sm text-muted-foreground">Nenhum devedor encontrado. Registe-o primeiro em Devedores.</li>}
          </ul>
        </Cartao>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl">
      <Cabecalho titulo="Novo empréstimo" sub={prop.data ? `Para ${prop.data.devedor.nomeCompleto}` : undefined}>
        <Botao variante="secundario" onClick={() => setDevedorId('')}>
          Mudar devedor
        </Botao>
      </Cabecalho>
      {prop.error && <Erro erro={prop.error} />}
      {prop.data && (
        <div className="mb-4 rounded-sm border bg-card px-4 py-3 text-sm">
          {semCapital ? (
            <>
              <b>O capital disponível da empresa está a zero.</b> Não é possível registar empréstimos até aumentar o capital social em{' '}
              <Link to="/empresa" className="font-medium underline underline-offset-4">
                Empresa
              </Link>
              .
            </>
          ) : (
            <>
              Capital disponível para emprestar: <b className="num">{mt(disponivel)}</b> <span className="text-muted-foreground">(capital social {mt(prop.data.capitalSocial)})</span>
              {excede && <div className="mt-1 font-medium">O valor pedido é maior do que o capital disponível.</div>}
            </>
          )}
        </div>
      )}
      <form onSubmit={enviar} className="grid gap-5 lg:grid-cols-[1fr_20rem]">
        <Cartao>
          <div className="space-y-3">
            <Campo rotulo="Valor emprestado *">
              <Input required inputMode="decimal" placeholder="0,00" value={f.capital} onChange={set('capital')} className="num text-lg" autoFocus />
            </Campo>
            <div className="grid grid-cols-2 gap-3">
              <Campo rotulo="Data do empréstimo">
                <Input type="date" required value={f.dataEmprestimo} onChange={set('dataEmprestimo')} />
              </Campo>
              <Campo rotulo="Data de devolução">
                <Input type="date" required min={f.dataEmprestimo} value={f.dataDevolucao} onChange={set('dataDevolucao')} />
              </Campo>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {[7, 15, 30, 60, 90].map((d) => (
                <button key={d} type="button" className="rounded-full border border-border px-2.5 py-0.5 text-xs hover:border-primary/40 hover:text-foreground" onClick={() => setF({ ...f, dataDevolucao: somarDias(f.dataEmprestimo, d) })}>
                  +{d} dias
                </button>
              ))}
            </div>

            <div className="rounded-sm bg-muted p-3 text-sm">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div>
                    Juro: <b>{f.taxaJuro || '—'}%</b> <span className="text-xs text-muted-foreground">({prop.data?.origemTaxa === 'devedor' ? 'taxa do devedor' : 'taxa da empresa'})</span>
                  </div>
                  <div className="text-muted-foreground">Multa: {descreverMulta(regra)}</div>
                </div>
                {pode('TAXA_INDIVIDUAL') && !ajustar && (
                  <Botao type="button" variante="fantasma" onClick={() => setAjustar(true)}>
                    Ajustar
                  </Botao>
                )}
              </div>
            </div>

            {ajustar && (
              <div className="grid gap-3 rounded-sm border border-border p-3 sm:grid-cols-2">
                <Campo rotulo="Taxa de juro (%)">
                  <Input inputMode="decimal" value={f.taxaJuro} onChange={set('taxaJuro')} />
                </Campo>
                <Campo rotulo="Tipo de multa">
                  <Select value={f.tipoMulta} onChange={set('tipoMulta')}>
                    {Object.entries(TIPOS_MULTA).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </Select>
                </Campo>
                {f.tipoMulta !== 'NENHUMA' && (
                  <>
                    <Campo rotulo={f.tipoMulta === 'VALOR_FIXO_UNICO' ? 'Valor da multa' : f.tipoMulta === 'PERCENTAGEM_MES_DIARIA' ? 'Multa ao mês (%)' : 'Multa (%)'}>
                      <Input inputMode="decimal" value={f.valorMulta} onChange={set('valorMulta')} />
                    </Campo>
                    {f.tipoMulta === 'PERCENTAGEM_PERIODO' && (
                      <Campo rotulo="Por cada">
                        <Select value={f.periodoMulta} onChange={set('periodoMulta')}>
                          {Object.entries(PERIODOS).map(([k, v]) => (
                            <option key={k} value={k}>
                              {v}
                            </option>
                          ))}
                        </Select>
                      </Campo>
                    )}
                    <Campo rotulo="Tecto da multa (% do capital)" ajuda="Vazio = sem tecto">
                      <Input inputMode="decimal" value={f.tectoMultaPct} onChange={set('tectoMultaPct')} />
                    </Campo>
                    <Campo rotulo="Dias de tolerância">
                      <Input type="number" min={0} value={f.diasTolerancia} onChange={set('diasTolerancia')} />
                    </Campo>
                    {f.tipoMulta !== 'VALOR_FIXO_UNICO' && (
                      <Campo rotulo="Multa sobre">
                        <Select value={f.baseMulta} onChange={set('baseMulta')}>
                          {Object.entries(BASES_MULTA).map(([k, v]) => (
                            <option key={k} value={k}>
                              {v}
                            </option>
                          ))}
                        </Select>
                      </Campo>
                    )}
                  </>
                )}
              </div>
            )}
            <Campo rotulo="Comprovativo da entrega do dinheiro" ajuda="Foto ou PDF, até 5 MB.">
              <Input type="file" accept="image/jpeg,image/png,application/pdf" onChange={(e) => setFicheiro(e.target.files?.[0] ?? null)} />
            </Campo>
            <Campo rotulo="Observações">
              <Textarea rows={2} value={f.observacoes} onChange={set('observacoes')} />
            </Campo>
          </div>
        </Cartao>

        <div className="space-y-3 lg:sticky lg:top-4 lg:self-start">
          <Cartao titulo="Resumo">
            <Linha rotulo="Capital" valor={mt(capital)} />
            <Linha rotulo={`Juros (${f.taxaJuro || 0}%)`} valor={mt(juros)} />
            <div className="my-1 border-t border-border" />
            <Linha rotulo="Total a devolver" valor={mt(capital + juros)} forte cor="text-foreground" />
            <Linha rotulo="Até" valor={data(f.dataDevolucao)} />
            <p className="mt-2 text-xs text-muted-foreground">Depois do prazo aplica-se a multa indicada até o empréstimo ser liquidado.</p>
          </Cartao>
          <Erro erro={m.error} />
          <Botao type="submit" className="w-full py-2.5" carregando={m.isPending} disabled={!capital || !prop.data || semCapital || excede}>
            Registar empréstimo
          </Botao>
        </div>
      </form>
    </div>
  );
}
