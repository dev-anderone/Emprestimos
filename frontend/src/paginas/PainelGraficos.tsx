import { ReceiptText } from 'lucide-react';
import { useMemo } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { Emprestimo, Estado } from '../api';
import { ESTADOS, mt } from '../fmt';

// Os dois gráficos do Financeiro (administração) do Elint Portal: barras finas de topo
// redondo, título com marcador à esquerda e o total em grande. Aqui a preto e cinza.
const PRETO = '#171717';
const CINZA = '#a3a3a3';
const MESES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const ORDEM: Estado[] = ['ACTIVA', 'PARCIALMENTE_PAGA', 'EM_ATRASO', 'RENEGOCIADA', 'LIQUIDADA', 'INCOBRAVEL'];
const EIXO = { fontSize: 11, fill: 'currentColor', opacity: 0.75 };
const milhares = (v: number) => (v >= 1000 ? `${Number.isInteger(v / 1000) ? v / 1000 : (v / 1000).toFixed(1)}K` : String(v));

function Dica({ active, payload, label, valor }: { active?: boolean; payload?: { value?: number | string }[]; label?: string | number; valor: (v: number) => string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl border bg-card/95 px-3.5 py-2.5 text-sm shadow-xl backdrop-blur">
      <p>{label}</p>
      <p className="mt-0.5 text-muted-foreground">{valor(Number(payload[0].value ?? 0))}</p>
    </div>
  );
}

function Quadro({ titulo, total, sub, children, vazio }: { titulo: string; total?: string; sub: string; children: React.ReactNode; vazio: boolean }) {
  return (
    <div className="flex h-[360px] min-w-0 flex-col overflow-hidden rounded-[4px] border bg-card p-3 sm:p-4">
      <div className="mb-4 flex items-start gap-2">
        <span className="mt-1 h-4 w-1 shrink-0 rounded-full bg-foreground/70" />
        <div>
          <p className="text-lg font-semibold">{titulo}</p>
          {total && <p className="num mt-1 text-4xl font-light">{total}</p>}
          <p className="mt-1 text-base text-muted-foreground">{sub}</p>
        </div>
      </div>
      <div className="min-h-0 flex-1 px-2 pt-2">
        {vazio ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-muted-foreground">
            <ReceiptText className="size-8 opacity-20" />
            <p className="text-sm">Sem dados.</p>
          </div>
        ) : (
          children
        )}
      </div>
    </div>
  );
}

export default function PainelGraficos({ emprestimos, ano }: { emprestimos: Emprestimo[]; ano: number }) {
  const validos = useMemo(() => emprestimos.filter((e) => e.estado !== 'CANCELADA'), [emprestimos]);

  const meses = useMemo(() => {
    const t = MESES.map((mes) => ({ mes, total: 0 }));
    for (const e of validos) if (e.dataEmprestimo.startsWith(String(ano))) t[Number(e.dataEmprestimo.slice(5, 7)) - 1].total += e.capital;
    return t;
  }, [validos, ano]);
  const totalAno = meses.reduce((a, m) => a + m.total, 0);

  const estados = useMemo(
    () => ORDEM.map((k) => ({ name: ESTADOS[k].label, value: validos.filter((e) => e.estado === k).length })).filter((r) => r.value > 0),
    [validos],
  );

  return (
    <div className="mt-3 grid gap-3 md:grid-cols-2">
      <Quadro titulo={`Emprestado por mês — ${ano}`} total={mt(totalAno)} sub="Valor emprestado em cada mês" vazio={totalAno === 0}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={meses} margin={{ top: 4, right: 4, left: 8, bottom: 0 }} barCategoryGap="36%">
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis dataKey="mes" tick={EIXO} tickLine={false} axisLine={false} tickMargin={8} />
            <YAxis tickFormatter={milhares} tick={EIXO} tickLine={false} axisLine={false} />
            <Tooltip content={<Dica valor={(v) => mt(v)} />} cursor={{ fill: 'currentColor', opacity: 0.04 }} />
            <Bar dataKey="total" fill={PRETO} radius={[10, 10, 0, 0]} maxBarSize={26} />
          </BarChart>
        </ResponsiveContainer>
      </Quadro>

      <Quadro titulo="Distribuição por estado" sub="Número de empréstimos em cada estado" vazio={estados.length === 0}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={estados} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barCategoryGap="36%">
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis dataKey="name" tick={{ fontSize: 11, fill: 'currentColor' }} tickLine={false} axisLine={false} tickMargin={8} interval={0} />
            <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: 'currentColor' }} tickLine={false} axisLine={false} />
            <Tooltip content={<Dica valor={(v) => `${v} empréstimo(s)`} />} cursor={{ fill: 'currentColor', opacity: 0.04 }} />
            <Bar dataKey="value" radius={[10, 10, 0, 0]} maxBarSize={26}>
              {estados.map((e, i) => (
                <Cell key={e.name} fill={i % 2 === 0 ? PRETO : CINZA} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </Quadro>
    </div>
  );
}
