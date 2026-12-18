import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight, Banknote, CalendarClock, HandCoins, Landmark, Receipt, Scale, TrendingUp, TriangleAlert, Users, Wallet } from 'lucide-react';
import { Suspense } from 'react';
import { preguica } from '../preguica';
import { api, type Emprestimo } from '../api';
import { useAuth } from '../auth';
import { ListaEmprestimos } from '../componentes';
import { data, mt } from '../fmt';
import { Cabecalho, Carregando, Cartao, Erro, Kpi } from '../ui';

const PainelGraficos = preguica(() => import('./PainelGraficos'));

interface Painel {
  hoje: string;
  totalEmprestado: number;
  aReceber: number;
  emAtraso: number;
  /** As contas da empresa vêm a null para quem não pode ver a análise. */
  recebidoMes: number | null;
  rendimentoMes: number | null;
  despesasMes: number | null;
  liquidoMes: number | null;
  emprestimosAbertos: number;
  capitalSocial: number | null;
  capitalEmCirculacao: number | null;
  capitalDisponivel: number | null;
  devedoresEmAtraso: number;
  atrasos: Emprestimo[];
  aVencer: Emprestimo[];
}

export default function PainelPagina() {
  const { me, pode } = useAuth();
  const q = useQuery({ queryKey: ['painel'], queryFn: () => api.get<Painel>('/painel') });
  const emps = useQuery({ queryKey: ['emprestimos-painel'], queryFn: () => api.get<Emprestimo[]>('/emprestimos') });
  const al = useQuery({ queryKey: ['alertas', 7], queryFn: () => api.get<{ hoje: string; emAtraso: Emprestimo[]; aVencer: Emprestimo[] }>('/alertas?dias=7') });
  if (q.isLoading) return <Carregando />;
  if (q.error) return <Erro erro={q.error} />;
  const p = q.data!;
  // Lista completa (a do painel vem cortada aos 8 primeiros).
  const atrasos = al.data?.emAtraso ?? p.atrasos;
  const aVencer = al.data?.aVencer ?? p.aVencer;
  return (
    <div>
      <Cabecalho titulo={`Olá, ${me!.utilizador.nome.split(' ')[0]}`} sub={`Situação a ${data(p.hoje)}`} />
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi rotulo="A receber" valor={mt(p.aReceber)} sub={`${p.emprestimosAbertos} empréstimo(s) em aberto`} icone={<Wallet />} para="/emprestimos" />
        <Kpi rotulo="Em atraso" valor={mt(p.emAtraso)} sub={`${atrasos.length} empréstimo(s)`} icone={<TriangleAlert />} para="/emprestimos?filtro=EM_ATRASO" />
        <Kpi rotulo="Vencem em 7 dias" valor={mt(aVencer.reduce((s, e) => s + e.saldo, 0))} sub={`${aVencer.length} empréstimo(s)`} icone={<CalendarClock />} para="/alertas?ver=vencer" />
        <Kpi rotulo="Devedores em atraso" valor={p.devedoresEmAtraso} icone={<Users />} para="/devedores?situacao=atraso" />
      </div>
      {p.capitalDisponivel != null && (
      <>
      <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi rotulo="Recebido este mês" valor={mt(p.recebidoMes)} icone={<HandCoins />} />
        <Kpi rotulo="Rendimento do mês" valor={mt(p.rendimentoMes)} sub="juros + multas" icone={<TrendingUp />} />
        <Kpi rotulo="Despesas do mês" valor={mt(p.despesasMes)} icone={<Receipt />} para="/despesas" />
        <Kpi rotulo="Líquido do mês" valor={mt(p.liquidoMes)} sub="rendimento − despesas" icone={<Scale />} />
      </div>
      <div className="mt-2 grid gap-2 sm:grid-cols-3">
        <Kpi rotulo="Capital social" valor={mt(p.capitalSocial)} icone={<Landmark />} para={pode('EMPRESA_CONFIG') ? '/empresa' : undefined} />
        <Kpi rotulo="Emprestado (por recuperar)" valor={mt(p.capitalEmCirculacao)} icone={<ArrowUpRight />} />
        <Kpi
          rotulo="Disponível para emprestar"
          valor={mt(Math.max(0, p.capitalDisponivel))}
          sub={p.capitalDisponivel <= 0 ? 'A zero: aumente o capital social em Empresa' : undefined}
          icone={<Banknote />}
        />
      </div>
      </>
      )}
      <Suspense fallback={<Carregando />}>{emps.data && <PainelGraficos emprestimos={emps.data} ano={Number(p.hoje.slice(0, 4))} />}</Suspense>
      <Cartao titulo="Em atraso" className="mt-3" semPadding>
        <ListaEmprestimos itens={atrasos} extra="atraso" />
      </Cartao>
    </div>
  );
}
