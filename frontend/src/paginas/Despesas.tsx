import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { api, qs } from '../api';
import { useAuth } from '../auth';
import { dir } from '../componentes';
import { data, hojeISO, mt } from '../fmt';
import { Botao, Cabecalho, Campo, Carregando, Cartao, Erro, Input, Kpi, Modal, Tabela, td, tdNum } from '../ui';

interface Despesa {
  id: string;
  descricao: string;
  categoria: string | null;
  valor: number;
  data: string;
  criadoPor: string;
}
const CATEGORIAS = ['Renda', 'Salários', 'Transporte', 'Comunicações', 'Material', 'Impostos e taxas', 'Outra'];
const n = (s: string) => Number(s.replace(/\s/g, '').replace(',', '.'));

export default function Despesas() {
  const { pode } = useAuth();
  const gerir = pode('DESPESAS_GERIR');
  const h = hojeISO();
  const [f, setF] = useState({ de: `${h.slice(0, 7)}-01`, ate: h });
  const [aberto, setAberto] = useState<Despesa | 'nova' | null>(null);
  const q = useQuery({ queryKey: ['despesas', f], queryFn: () => api.get<{ total: number; despesas: Despesa[] }>(`/despesas${qs(f)}`), placeholderData: (a) => a });
  return (
    <div>
      <Cabecalho titulo="Despesas">
        {gerir && (
          <Botao onClick={() => setAberto('nova')}>
            <Plus className="size-4" /> Nova despesa
          </Botao>
        )}
      </Cabecalho>
      <div className="mb-4 grid gap-2 sm:grid-cols-[12rem_12rem_1fr]">
        <Campo rotulo="De">
          <Input type="date" value={f.de} max={f.ate} onChange={(e) => setF({ ...f, de: e.target.value })} />
        </Campo>
        <Campo rotulo="Até">
          <Input type="date" value={f.ate} min={f.de} onChange={(e) => setF({ ...f, ate: e.target.value })} />
        </Campo>
        <div className="sm:ml-auto sm:w-56 sm:self-end">
          <Kpi rotulo="Total no período" valor={mt(q.data?.total ?? 0)} />
        </div>
      </div>
      <Cartao semPadding>
        {q.isLoading ? (
          <Carregando />
        ) : q.error ? (
          <div className="p-4">
            <Erro erro={q.error} />
          </div>
        ) : (
          <Tabela cabecalho={['Data', 'Descrição', 'Categoria', dir('Valor'), 'Registado por', '']}>
            {q.data!.despesas.map((d) => (
              <tr key={d.id}>
                <td className={td}>{data(d.data)}</td>
                <td className={`${td} font-medium`}>{d.descricao}</td>
                <td className={td}>{d.categoria ?? '—'}</td>
                <td className={`${tdNum} font-semibold`}>{mt(d.valor)}</td>
                <td className={td}>{d.criadoPor}</td>
                <td className={`${td} text-right`}>
                  {gerir && (
                    <button className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground" onClick={() => setAberto(d)} aria-label="Editar" title="Editar">
                      <Pencil className="size-4" />
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </Tabela>
        )}
      </Cartao>
      <Modal aberto={!!aberto} fechar={() => setAberto(null)} titulo={aberto === 'nova' ? 'Nova despesa' : 'Editar despesa'}>
        {aberto && <FormDespesa inicial={aberto === 'nova' ? undefined : aberto} depois={() => setAberto(null)} />}
      </Modal>
    </div>
  );
}

function FormDespesa({ inicial, depois }: { inicial?: Despesa; depois: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ descricao: inicial?.descricao ?? '', categoria: inicial?.categoria ?? '', valor: inicial ? String(inicial.valor).replace('.', ',') : '', data: inicial?.data ?? hojeISO() });
  const ok = () => {
    qc.invalidateQueries({ queryKey: ['despesas'] });
    qc.invalidateQueries({ queryKey: ['painel'] });
    depois();
  };
  const corpo = () => ({ descricao: f.descricao, categoria: f.categoria || null, valor: n(f.valor), data: f.data });
  const m = useMutation({ mutationFn: () => (inicial ? api.put(`/despesas/${inicial.id}`, corpo()) : api.post('/despesas', corpo())), onSuccess: ok });
  const apagar = useMutation({ mutationFn: () => api.del(`/despesas/${inicial!.id}`), onSuccess: ok });
  const enviar = (e: FormEvent) => {
    e.preventDefault();
    m.mutate();
  };
  return (
    <form onSubmit={enviar} className="space-y-3">
      <Campo rotulo="Descrição *">
        <Input required minLength={2} value={f.descricao} onChange={(e) => setF({ ...f, descricao: e.target.value })} autoFocus />
      </Campo>
      <div className="grid gap-3 sm:grid-cols-3">
        <Campo rotulo="Valor *">
          <Input required inputMode="decimal" placeholder="0,00" className="num" value={f.valor} onChange={(e) => setF({ ...f, valor: e.target.value })} />
        </Campo>
        <Campo rotulo="Data *">
          <Input type="date" required value={f.data} onChange={(e) => setF({ ...f, data: e.target.value })} />
        </Campo>
        <Campo rotulo="Categoria">
          <Input list="categorias-despesa" value={f.categoria} onChange={(e) => setF({ ...f, categoria: e.target.value })} />
          <datalist id="categorias-despesa">
            {CATEGORIAS.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </Campo>
      </div>
      <Erro erro={m.error ?? apagar.error} />
      <div className="flex justify-between">
        {inicial ? (
          <Botao type="button" variante="fantasma" carregando={apagar.isPending} onClick={() => confirm('Apagar esta despesa?') && apagar.mutate()}>
            Apagar
          </Botao>
        ) : (
          <span />
        )}
        <Botao type="submit" carregando={m.isPending}>
          Guardar
        </Botao>
      </div>
    </form>
  );
}
