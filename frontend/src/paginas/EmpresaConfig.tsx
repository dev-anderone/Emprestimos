import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, type FormEvent } from 'react';
import { api, type Empresa, type PeriodoMulta, type TipoMulta } from '../api';
import { useAuth } from '../auth';
import { descreverMulta, lerValor, mt, pct, valorLido, PERIODOS, TIPOS_MULTA } from '../fmt';
import { Botao, Cabecalho, Campo, Carregando, Cartao, Erro, Input, Select } from '../ui';

type Form = Omit<Empresa, 'id' | 'taxaJuroPadrao' | 'valorMultaPadrao' | 'tectoMultaPct' | 'diasTolerancia' | 'capitalSocial' | 'nuit' | 'email' | 'telefone' | 'endereco'> & {
  nuit: string;
  email: string;
  telefone: string;
  endereco: string;
  taxaJuroPadrao: string;
  valorMultaPadrao: string;
  tectoMultaPct: string;
  diasTolerancia: string;
  capitalSocial: string;
};

const n = (s: string) => Number(s.replace(/\s/g, '').replace(',', '.'));

export default function EmpresaConfig() {
  const { pode, recarregar } = useAuth();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['empresa'], queryFn: () => api.get<Empresa>('/empresa') });
  const [f, setF] = useState<Form | null>(null);
  const [gravado, setGravado] = useState(false);
  useEffect(() => {
    const e = q.data;
    if (!e) return;
    setF({
      ...e,
      nuit: e.nuit ?? '',
      email: e.email ?? '',
      telefone: e.telefone ?? '',
      endereco: e.endereco ?? '',
      taxaJuroPadrao: String(e.taxaJuroPadrao),
      capitalSocial: String(e.capitalSocial),
      valorMultaPadrao: String(e.valorMultaPadrao),
      tectoMultaPct: e.tectoMultaPct == null ? '' : String(e.tectoMultaPct),
      diasTolerancia: String(e.diasTolerancia),
    });
  }, [q.data]);
  const multaFixa = f?.tipoMultaPadrao === 'VALOR_FIXO_UNICO';
  const m = useMutation({
    mutationFn: () =>
      api.put('/empresa', {
        nome: f!.nome,
        nuit: f!.nuit || null,
        email: f!.email || null,
        telefone: f!.telefone || null,
        endereco: f!.endereco || null,
        moeda: f!.moeda,
        taxaJuroPadrao: n(f!.taxaJuroPadrao),
        tipoMultaPadrao: f!.tipoMultaPadrao,
        periodoMultaPadrao: f!.periodoMultaPadrao,
        valorMultaPadrao: multaFixa ? lerValor(f!.valorMultaPadrao || '0') : n(f!.valorMultaPadrao || '0'),
        tectoMultaPct: f!.tectoMultaPct === '' ? null : n(f!.tectoMultaPct),
        diasTolerancia: Number(f!.diasTolerancia) || 0,
        comprovativoObrigatorio: f!.comprovativoObrigatorio,
        capitalSocial: lerValor(f!.capitalSocial || '0'),
      }),
    onSuccess: () => {
      setGravado(true);
      qc.invalidateQueries({ queryKey: ['empresa'] });
      recarregar();
    },
  });
  if (q.isLoading || !f) return q.error ? <Erro erro={q.error} /> : <Carregando />;
  const so = !pode('EMPRESA_CONFIG');
  const set = (k: keyof Form) => (e: { target: { value: string } }) => {
    setGravado(false);
    setF({ ...f, [k]: e.target.value });
  };
  const enviar = (e: FormEvent) => {
    e.preventDefault();
    m.mutate();
  };
  return (
    <form onSubmit={enviar} className="mx-auto max-w-3xl space-y-5">
      <Cabecalho titulo="Empresa" sub={so ? 'Só o proprietário ou quem tiver permissão pode alterar.' : undefined} />
      <fieldset disabled={so} className="space-y-5">
        <Cartao titulo="Dados da empresa">
          <div className="grid gap-3 sm:grid-cols-2">
            <Campo rotulo="Nome *" className="sm:col-span-2">
              <Input required value={f.nome} onChange={set('nome')} />
            </Campo>
            <Campo rotulo="NUIT">
              <Input value={f.nuit} onChange={set('nuit')} />
            </Campo>
            <Campo rotulo="Moeda">
              <Input required maxLength={5} value={f.moeda} onChange={set('moeda')} />
            </Campo>
            <Campo rotulo="Email">
              <Input type="email" value={f.email} onChange={set('email')} />
            </Campo>
            <Campo rotulo="Telefone">
              <Input value={f.telefone} onChange={set('telefone')} />
            </Campo>
            <Campo rotulo="Endereço" className="sm:col-span-2">
              <Input value={f.endereco} onChange={set('endereco')} />
            </Campo>
          </div>
        </Cartao>
        <Cartao titulo="Capital social">
          <div className="grid gap-3 sm:grid-cols-3">
            <Campo rotulo={`Capital social (${f.moeda})`} ajuda={valorLido(f.capitalSocial, f.moeda)}>
              <Input required inputMode="decimal" className="num" value={f.capitalSocial} onChange={set('capitalSocial')} />
            </Campo>
            <div>
              <span className="mb-2 block text-sm font-medium leading-none">Emprestado (por recuperar)</span>
              <div className="num flex h-9 items-center rounded-sm border bg-muted px-3 text-sm">{mt(q.data?.capitalEmCirculacao)}</div>
            </div>
            <div>
              <span className="mb-2 block text-sm font-medium leading-none">Disponível para emprestar</span>
              <div className="num flex h-9 items-center rounded-sm border bg-muted px-3 text-sm font-semibold">{mt(Math.max(0, q.data?.capitalDisponivel ?? 0))}</div>
            </div>
          </div>
        </Cartao>
        <Cartao titulo="Regras padrão">
          <p className="mb-3 text-sm text-muted-foreground">Aplicam-se aos novos empréstimos. Os empréstimos já registados mantêm as regras com que foram criados.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Campo rotulo="Taxa de juro padrão (%)" ajuda="Cobrada uma vez sobre o capital.">
              <Input required inputMode="decimal" value={f.taxaJuroPadrao} onChange={set('taxaJuroPadrao')} />
            </Campo>
            <Campo rotulo="Tipo de multa">
              <Select value={f.tipoMultaPadrao} onChange={(e) => setF({ ...f, tipoMultaPadrao: e.target.value as TipoMulta })}>
                {Object.entries(TIPOS_MULTA).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </Select>
            </Campo>
            {f.tipoMultaPadrao !== 'NENHUMA' && (
              <>
                <Campo
                  rotulo={f.tipoMultaPadrao === 'VALOR_FIXO_UNICO' ? `Valor da multa (${f.moeda})` : f.tipoMultaPadrao === 'PERCENTAGEM_MES_DIARIA' ? 'Multa ao mês (%)' : 'Multa (%)'}
                  ajuda={
                    f.tipoMultaPadrao === 'PERCENTAGEM_MES_DIARIA'
                      ? `Divide-se por 30: ${pct((n(f.valorMultaPadrao || '0') || 0) / 30, 4)} do capital por cada dia de atraso.`
                      : undefined
                  }
                >
                  <Input inputMode="decimal" value={f.valorMultaPadrao} onChange={set('valorMultaPadrao')} />
                </Campo>
                {f.tipoMultaPadrao === 'PERCENTAGEM_PERIODO' && (
                  <Campo rotulo="Por cada">
                    <Select value={f.periodoMultaPadrao} onChange={(e) => setF({ ...f, periodoMultaPadrao: e.target.value as PeriodoMulta })}>
                      {Object.entries(PERIODOS).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v} de atraso
                        </option>
                      ))}
                    </Select>
                  </Campo>
                )}
                <Campo rotulo="Tecto da multa (% do capital)" ajuda="Vazio = sem tecto.">
                  <Input inputMode="decimal" value={f.tectoMultaPct} onChange={set('tectoMultaPct')} />
                </Campo>
                <Campo rotulo="Dias de tolerância" ajuda="Dias depois do prazo antes de começar a multa.">
                  <Input type="number" min={0} max={365} value={f.diasTolerancia} onChange={set('diasTolerancia')} />
                </Campo>
              </>
            )}
          </div>
          <p className="mt-3 rounded-sm bg-muted p-2 text-sm text-muted-foreground">
            Resumo:{' '}
            {descreverMulta(
              { tipo: f.tipoMultaPadrao, periodo: f.periodoMultaPadrao, valor: multaFixa ? lerValor(f.valorMultaPadrao || '0') : n(f.valorMultaPadrao || '0'), tectoPct: f.tectoMultaPct === '' ? null : n(f.tectoMultaPct), diasTolerancia: Number(f.diasTolerancia) || 0 },
              f.moeda,
            )}
          </p>
        </Cartao>
      </fieldset>
      {!so && (
        <div className="flex items-center justify-end gap-3">
          {gravado && <span className="text-sm">Alterações guardadas.</span>}
          <Erro erro={m.error} />
          <Botao type="submit" carregando={m.isPending}>
            Guardar
          </Botao>
        </div>
      )}
    </form>
  );
}
