import { useQuery } from '@tanstack/react-query';
import { Bell, Clock, ExternalLink, TriangleAlert } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, type Emprestimo } from './api';
import { mt } from './fmt';

/** Alertas na barra de topo (como o sino do Payroll e do Portal): quem está em atraso e o que vence em 7 dias. */
export function Sino() {
  const [aberto, setAberto] = useState(false);
  const caixa = useRef<HTMLDivElement>(null);
  const q = useQuery({
    queryKey: ['alertas', 7],
    queryFn: () => api.get<{ hoje: string; emAtraso: Emprestimo[]; aVencer: Emprestimo[] }>('/alertas?dias=7'),
    refetchInterval: 5 * 60_000,
  });

  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => !caixa.current?.contains(e.target as Node) && setAberto(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setAberto(false);
    document.addEventListener('mousedown', fora);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', fora);
      document.removeEventListener('keydown', esc);
    };
  }, [aberto]);

  const atrasos = q.data?.emAtraso ?? [];
  const aVencer = q.data?.aVencer ?? [];
  const total = atrasos.length + aVencer.length;
  const itens = [...atrasos.map((e) => ({ e, atraso: true })), ...aVencer.map((e) => ({ e, atraso: false }))];

  return (
    <div ref={caixa} className="relative">
      <button
        onClick={() => setAberto(!aberto)}
        aria-label={`Alertas${total ? ` (${total})` : ''}`}
        title="Alertas"
        className="relative grid size-8 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
      >
        <Bell className="size-5" />
        {total > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground">
            {total > 99 ? '99+' : total}
          </span>
        )}
      </button>
      {aberto && (
        <div className="absolute right-0 top-full z-50 mt-2 w-[calc(100vw-2rem)] max-w-96 rounded-sm border bg-popover shadow-lg">
          <div className="flex items-center gap-2 px-4 pb-1 pt-3">
            <span className="text-sm font-semibold">Alertas</span>
            {total > 0 && <span className="rounded-sm bg-primary px-1.5 py-0.5 text-[10px] font-medium text-primary-foreground">{total}</span>}
          </div>
          <div className="max-h-[420px] overflow-y-auto">
            {q.isLoading ? (
              <div className="py-10 text-center text-xs text-muted-foreground">A carregar…</div>
            ) : total === 0 ? (
              <div className="flex flex-col items-center justify-center py-10 text-center">
                <div className="mb-2 flex size-10 items-center justify-center rounded-full bg-muted">
                  <Bell className="size-4 text-muted-foreground" />
                </div>
                <p className="text-sm font-medium">Tudo em dia</p>
                <p className="mt-0.5 text-xs text-muted-foreground">Sem atrasos nem vencimentos nos próximos 7 dias.</p>
              </div>
            ) : (
              itens.map(({ e, atraso }) => (
                <Link key={e.id} to={`/emprestimos/${e.id}`} onClick={() => setAberto(false)} className="flex items-start gap-3 border-b px-4 py-3 transition-colors last:border-0 hover:bg-muted/50">
                  <div className={`mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full ${atraso ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'}`}>
                    {atraso ? <TriangleAlert className="size-3.5" /> : <Clock className="size-3.5" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium leading-tight">{e.devedor?.nomeCompleto}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {atraso
                        ? `${e.diasAtraso} dia(s) de atraso · devia pagar ${mt(e.totalNoPrazo)} · com multa ${mt(e.totalDivida)}`
                        : `${e.diasRestantes === 0 ? 'Vence hoje' : `Vence em ${e.diasRestantes} dia(s)`} · a pagar ${mt(e.saldo)}`}
                    </p>
                  </div>
                  <span className="num shrink-0 text-xs font-semibold">{mt(e.saldo)}</span>
                </Link>
              ))
            )}
          </div>
          <div className="border-t px-4 py-2.5">
            <Link to="/alertas" onClick={() => setAberto(false)} className="flex w-full items-center justify-center gap-1.5 text-xs font-medium text-foreground hover:underline">
              Ver todos os alertas <ExternalLink className="size-3" />
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
