import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api, qs } from '../api';
import { dir, SelectGrupo } from '../componentes';
import { data, hojeISO, mt, mtCurto, pct } from '../fmt';
import { Cabecalho, Campo, Carregando, Cartao, Erro, Input, Kpi, Select, Tabela, td, tdNum } from '../ui';

interface Comp {
  valor: number;
  anterior: number;
  crescimento: number | null;
}
interface Analise {
  periodo: { de: string; ate: string };
  anterior: { de: string; ate: string };
  kpis: {
    capitalEmprestado: Comp;
    facturacao: Comp;
    capitalRecuperado: Comp;
    juros: Comp;
    multas: Comp;
    rendimento: Comp;
    aReceber: number;
    emAtraso: number;
    taxaIncumprimento: number;
    devedoresActivos: number;
    novosDevedores: number;
    emprestimosConcedidos: number;
  };
  meses: { mes: string; emprestado: number; facturacao: number; capital: number; juros: number; multas: number; crescimento: number | null }[];
  porGrupo: Linha[];
  porColaborador: Linha[];
}
type Linha = { nome: string; emprestado: number; facturacao: number; rendimento: number };

const NOMES_MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const rotuloMes = (m: string) => `${NOMES_MES[Number(m.slice(5, 7)) - 1]} ${m.slice(2, 4)}`;

// Gráficos a preto e branco, no estilo do painel do Payroll.
const CINZAS = ['#171717', '#737373', '#d4d4d4'];
const EIXO = { fontSize: 12, fill: 'var(--muted-foreground)' };

function DicaGrafico({ active, payload, label }: { active?: boolean; payload?: { name?: string; value?: number | string; color?: string }[]; label?: string | number }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-md border bg-popover px-3 py-2 text-xs shadow-md">
      {label && <p className="mb-1 font-medium">{label}</p>}
      {payload.map((e) => (
        <div key={e.name} className="flex items-center gap-2">
          <span className="inline-block size-2 rounded-sm" style={{ backgroundColor: e.color }} />
          <span className="text-muted-foreground">{e.name}</span>
          <span className="num ml-auto pl-4 font-medium">{mt(Number(e.value ?? 0))}</span>
        </div>
      ))}
    </div>
  );
}

function Cresc({ c }: { c: Comp }) {
  if (c.crescimento == null) return <>período anterior: {mt(c.anterior)}</>;
  const pos = c.crescimento >= 0;
  return (
    <span>
      {pos ? '▲' : '▼'} {pct(Math.abs(c.crescimento))} vs. período anterior
    </span>
  );
}

export default function AnalisePagina() {
  const h = hojeISO();
  const [f, setF] = useState({ de: `${h.slice(0, 4)}-01-01`, ate: h, grupoId: '', utilizadorId: '' });
  const utils = useQuery({ queryKey: ['utilizadores'], queryFn: () => api.get<{ id: string; nome: string }[]>('/utilizadores') });
  const q = useQuery({ queryKey: ['analise', f], queryFn: () => api.get<Analise>(`/analise${qs(f)}`), placeholderData: (a) => a });
  const a = q.data;
  return (
    <div>
      <Cabecalho titulo="Análise e facturação" />
      <div className="mb-5 grid grid-cols-2 gap-2 md:grid-cols-4">
        <Campo rotulo="De">
          <Input type="date" value={f.de} max={f.ate} onChange={(e) => setF({ ...f, de: e.target.value })} />
        </Campo>
        <Campo rotulo="Até">
          <Input type="date" value={f.ate} min={f.de} onChange={(e) => setF({ ...f, ate: e.target.value })} />
        </Campo>
        <Campo rotulo="Grupo">
          <SelectGrupo valor={f.grupoId} mudar={(v) => setF({ ...f, grupoId: v })} />
        </Campo>
        <Campo rotulo="Colaborador">
          <Select value={f.utilizadorId} onChange={(e) => setF({ ...f, utilizadorId: e.target.value })}>
            <option value="">Todos</option>
            {utils.data?.map((u) => (
              <option key={u.id} value={u.id}>
                {u.nome}
              </option>
            ))}
          </Select>
        </Campo>
      </div>
      {q.isLoading ? (
        <Carregando />
      ) : q.error ? (
        <Erro erro={q.error} />
      ) : (
        a && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
              <Kpi rotulo="Facturação (recebido)" valor={mt(a.kpis.facturacao.valor)} sub={<Cresc c={a.kpis.facturacao} />} />
              <Kpi rotulo="Rendimento (juros + multas)" valor={mt(a.kpis.rendimento.valor)} sub={<Cresc c={a.kpis.rendimento} />} />
              <Kpi rotulo="Capital emprestado" valor={mt(a.kpis.capitalEmprestado.valor)} sub={<Cresc c={a.kpis.capitalEmprestado} />} />
              <Kpi rotulo="Capital recuperado" valor={mt(a.kpis.capitalRecuperado.valor)} sub={<Cresc c={a.kpis.capitalRecuperado} />} />
              <Kpi rotulo="Juros recebidos" valor={mt(a.kpis.juros.valor)} sub={<Cresc c={a.kpis.juros} />} />
              <Kpi rotulo="Multas recebidas" valor={mt(a.kpis.multas.valor)} sub={<Cresc c={a.kpis.multas} />} />
            </div>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Kpi rotulo="A receber (hoje)" valor={mt(a.kpis.aReceber)} />
              <Kpi rotulo="Em atraso (hoje)" valor={mt(a.kpis.emAtraso)} sub={`Incumprimento: ${pct(a.kpis.taxaIncumprimento)}`} />
              <Kpi rotulo="Devedores activos" valor={a.kpis.devedoresActivos} sub={`${a.kpis.novosDevedores} novo(s) no período`} />
              <Kpi rotulo="Empréstimos concedidos" valor={a.kpis.emprestimosConcedidos} />
            </div>

            <Cartao titulo="Facturação por mês">
              <div className="h-[260px]">
                <ResponsiveContainer>
                  <BarChart data={a.meses.map((m) => ({ ...m, rotulo: rotuloMes(m.mes) }))} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" />
                    <XAxis dataKey="rotulo" tickLine={false} axisLine={false} tick={EIXO} />
                    <YAxis tickFormatter={mtCurto} tickLine={false} axisLine={false} tick={{ ...EIXO, fontSize: 11 }} width={56} />
                    <Tooltip cursor={{ fill: 'var(--muted)', fillOpacity: 0.4 }} content={<DicaGrafico />} />
                    <Legend iconType="square" iconSize={8} formatter={(v) => <span className="text-xs text-muted-foreground">{v}</span>} />
                    <Bar dataKey="capital" name="Capital" stackId="f" fill={CINZAS[0]} />
                    <Bar dataKey="juros" name="Juros" stackId="f" fill={CINZAS[1]} />
                    <Bar dataKey="multas" name="Multas" stackId="f" fill={CINZAS[2]} radius={[5, 5, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Cartao>

            <Cartao titulo="Emprestado vs. recebido">
              <div className="h-[240px]">
                <ResponsiveContainer>
                  <LineChart data={a.meses.map((m) => ({ ...m, rotulo: rotuloMes(m.mes) }))} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" />
                    <XAxis dataKey="rotulo" tickLine={false} axisLine={false} tick={EIXO} />
                    <YAxis tickFormatter={mtCurto} tickLine={false} axisLine={false} tick={{ ...EIXO, fontSize: 11 }} width={56} />
                    <Tooltip cursor={{ stroke: 'var(--border)', strokeWidth: 1 }} content={<DicaGrafico />} />
                    <Legend iconType="square" iconSize={8} formatter={(v) => <span className="text-xs text-muted-foreground">{v}</span>} />
                    <Line type="monotone" dataKey="emprestado" name="Emprestado" stroke={CINZAS[0]} strokeWidth={2} dot={false} activeDot={{ r: 4 }} />
                    <Line type="monotone" dataKey="facturacao" name="Recebido" stroke={CINZAS[1]} strokeWidth={2} strokeDasharray="5 4" dot={false} activeDot={{ r: 4 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </Cartao>

            <Cartao titulo="Mês a mês" semPadding>
              <Tabela paginar={false} cabecalho={['Mês', dir('Emprestado'), dir('Recebido'), dir('Juros'), dir('Multas'), dir('Crescimento')]}>
                {a.meses.map((m) => (
                  <tr key={m.mes}>
                    <td className={td}>{rotuloMes(m.mes)}</td>
                    <td className={tdNum}>{mt(m.emprestado)}</td>
                    <td className={`${tdNum} font-semibold`}>{mt(m.facturacao)}</td>
                    <td className={tdNum}>{mt(m.juros)}</td>
                    <td className={tdNum}>{mt(m.multas)}</td>
                    <td className={`${tdNum} `}>
                      {m.crescimento == null ? '—' : `${m.crescimento >= 0 ? '+' : ''}${pct(m.crescimento)}`}
                    </td>
                  </tr>
                ))}
              </Tabela>
            </Cartao>

            <div className="grid gap-5 xl:grid-cols-2">
              <TabelaGrupo titulo="Por grupo" linhas={a.porGrupo} />
              <TabelaGrupo titulo="Por colaborador" linhas={a.porColaborador} />
            </div>
          </div>
        )
      )}
    </div>
  );
}

function TabelaGrupo({ titulo, linhas }: { titulo: string; linhas: Linha[] }) {
  return (
    <Cartao titulo={titulo} semPadding>
      <Tabela vazio={!linhas.length} cabecalho={['Nome', dir('Emprestado'), dir('Recebido'), dir('Rendimento')]}>
        {linhas.map((l) => (
          <tr key={l.nome}>
            <td className={td}>{l.nome}</td>
            <td className={tdNum}>{mt(l.emprestado)}</td>
            <td className={tdNum}>{mt(l.facturacao)}</td>
            <td className={`${tdNum} font-medium`}>{mt(l.rendimento)}</td>
          </tr>
        ))}
      </Tabela>
    </Cartao>
  );
}
