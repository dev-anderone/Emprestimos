import { useQuery } from '@tanstack/react-query';
import { Plus, Search } from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api, qs, type Emprestimo } from '../api';
import { useAuth } from '../auth';
import { ListaEmprestimos, SelectGrupo } from '../componentes';
import { Botao, Cabecalho, Carregando, Cartao, Erro, Input, Select, useAtrasado } from '../ui';

const FILTROS: Record<string, string> = {
  abertos: 'ACTIVA,PARCIALMENTE_PAGA,EM_ATRASO,RENEGOCIADA',
  EM_ATRASO: 'EM_ATRASO',
  LIQUIDADA: 'LIQUIDADA',
  INCOBRAVEL: 'INCOBRAVEL',
  CANCELADA: 'CANCELADA',
  todos: '',
};

export default function Emprestimos() {
  const { pode } = useAuth();
  const nav = useNavigate();
  const [sp, setSp] = useSearchParams();
  const filtro = sp.get('filtro') ?? 'abertos';
  const grupoId = sp.get('grupoId') ?? '';
  const busca = sp.get('busca') ?? '';
  const mudar = (k: string, v: string) => {
    const n = new URLSearchParams(sp);
    if (v) n.set(k, v);
    else n.delete(k);
    setSp(n, { replace: true });
  };
  const buscaLenta = useAtrasado(busca);
  const q = useQuery({
    queryKey: ['emprestimos', filtro, grupoId, buscaLenta],
    queryFn: () => api.get<Emprestimo[]>(`/emprestimos${qs({ estado: FILTROS[filtro], grupoId, busca: buscaLenta })}`),
    placeholderData: (a) => a,
  });
  return (
    <div>
      <Cabecalho titulo="Empréstimos">
        {pode('EMPRESTIMOS_CRIAR') && (
          <Botao onClick={() => nav('/emprestimos/novo')}>
            <Plus className="size-4" /> Novo empréstimo
          </Botao>
        )}
      </Cabecalho>
      <div className="mb-4 grid gap-2 sm:grid-cols-[1fr_12rem_14rem]">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-2.5 size-4 text-muted-foreground" />
          <Input className="pl-9" placeholder="Procurar devedor" value={busca} onChange={(e) => mudar('busca', e.target.value)} />
        </div>
        <Select value={filtro} onChange={(e) => mudar('filtro', e.target.value)}>
          <option value="abertos">Em aberto</option>
          <option value="EM_ATRASO">Em atraso</option>
          <option value="LIQUIDADA">Liquidados</option>
          <option value="INCOBRAVEL">Incobráveis</option>
          <option value="CANCELADA">Anulados</option>
          <option value="todos">Todos</option>
        </Select>
        <SelectGrupo valor={grupoId} mudar={(v) => mudar('grupoId', v)} />
      </div>
      <Cartao semPadding>{q.isLoading ? <Carregando /> : q.error ? <div className="p-4"><Erro erro={q.error} /></div> : <ListaEmprestimos itens={q.data!} extra={filtro === 'EM_ATRASO' ? 'atraso' : undefined} />}</Cartao>
    </div>
  );
}
