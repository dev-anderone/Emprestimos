import { Children, useEffect, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Loader2, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { Estado } from './api';
import { ESTADOS } from './fmt';

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

type Variante = 'primario' | 'secundario' | 'perigo' | 'fantasma';
export function Botao({
  variante = 'primario',
  carregando,
  className,
  children,
  ...p
}: ButtonHTMLAttributes<HTMLButtonElement> & { variante?: Variante; carregando?: boolean }) {
  const estilos: Record<Variante, string> = {
    primario: 'bg-primary text-primary-foreground shadow-xs hover:bg-primary/90',
    secundario: 'border bg-card text-foreground shadow-xs hover:bg-accent',
    perigo: 'bg-destructive text-white shadow-xs hover:bg-destructive/90',
    fantasma: 'text-foreground hover:bg-accent',
  };
  return (
    <button
      {...p}
      disabled={p.disabled || carregando}
      className={cx(
        'inline-flex h-9 items-center justify-center gap-2 whitespace-nowrap rounded-sm px-4 text-sm font-medium outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50',
        estilos[variante],
        className,
      )}
    >
      {carregando && <Loader2 className="size-4 animate-spin" />}
      {children}
    </button>
  );
}

export function Campo({ rotulo, ajuda, erro, children, className }: { rotulo: string; ajuda?: ReactNode; erro?: string; children: ReactNode; className?: string }) {
  return (
    <label className={cx('block', className)}>
      <span className="mb-2 block text-sm font-medium leading-none text-foreground">{rotulo}</span>
      {children}
      {ajuda && <span className="mt-1 block text-xs text-muted-foreground">{ajuda}</span>}
      {erro && <span className="mt-1 block text-xs text-destructive">{erro}</span>}
    </label>
  );
}

const baseInput =
  'h-9 w-full min-w-0 rounded-sm border border-input bg-white px-3 py-1 text-sm shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50';

export const Input = ({ className, ...p }: InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={cx(baseInput, className)} />;
export const Select = ({ className, ...p }: SelectHTMLAttributes<HTMLSelectElement>) => <select {...p} className={cx(baseInput, className)} />;
export const Textarea = ({ className, ...p }: TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea {...p} className={cx(baseInput, 'h-auto min-h-16 py-2', className)} />;

export function Cartao({ titulo, accao, children, className, semPadding }: { titulo?: ReactNode; accao?: ReactNode; children: ReactNode; className?: string; semPadding?: boolean }) {
  return (
    <section className={cx('rounded-sm border bg-card', className)}>
      {(titulo || accao) && (
        <header className="flex items-center justify-between gap-2 px-4 pb-1 pt-3.5">
          <h2 className="text-sm font-semibold leading-none text-foreground">{titulo}</h2>
          {accao}
        </header>
      )}
      <div className={semPadding ? '' : 'p-4'}>{children}</div>
    </section>
  );
}

export function Cabecalho({ titulo, sub, children }: { titulo: ReactNode; sub?: ReactNode; children?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">{titulo}</h1>
        {sub && <p className="mt-0.5 text-sm text-muted-foreground">{sub}</p>}
      </div>
      {children && <div className="flex flex-wrap gap-2">{children}</div>}
    </div>
  );
}

export function EstadoBadge({ estado }: { estado: Estado }) {
  const e = ESTADOS[estado];
  return <span className={cx('inline-flex w-fit items-center whitespace-nowrap rounded-sm px-2 py-0.5 text-xs font-medium', e.cor)}>{e.label}</span>;
}

export function Badge({ children, cor = 'bg-secondary text-secondary-foreground' }: { children: ReactNode; cor?: string }) {
  return <span className={cx('inline-flex w-fit items-center whitespace-nowrap rounded-sm px-2 py-0.5 text-xs font-medium', cor)}>{children}</span>;
}

/** Cartão de indicador, igual ao StatCard do painel do Payroll. */
export function Kpi({ rotulo, valor, sub, icone, para }: { rotulo: string; valor: ReactNode; sub?: ReactNode; icone?: ReactNode; para?: string }) {
  const cartao = (
    <div className={cx('h-full rounded-sm border bg-card px-3 py-2 transition hover:shadow-sm', para && 'hover:border-primary/40')}>
      <div className="flex items-start justify-between gap-2">
        <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">{rotulo}</p>
        {icone && <span className="flex size-6 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground [&_svg]:size-3.5">{icone}</span>}
      </div>
      <div className="num mt-0.5 text-base font-semibold leading-tight text-foreground">{valor}</div>
      {sub && <p className="mt-0.5 text-[10px] text-muted-foreground">{sub}</p>}
    </div>
  );
  // Com `para`, o cartão inteiro é uma ligação (como os StatCard do Payroll).
  return para ? (
    <Link to={para} className="block">
      {cartao}
    </Link>
  ) : (
    cartao
  );
}

export function Modal({ aberto, fechar, titulo, children, largo }: { aberto: boolean; fechar: () => void; titulo: string; children: ReactNode; largo?: boolean }) {
  useEffect(() => {
    if (!aberto) return;
    const f = (e: KeyboardEvent) => e.key === 'Escape' && fechar();
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, [aberto, fechar]);
  if (!aberto) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4" onMouseDown={fechar}>
      <div
        className={cx('max-h-[92vh] w-full overflow-y-auto rounded-t-sm border bg-card shadow-lg sm:rounded-sm', largo ? 'sm:max-w-3xl' : 'sm:max-w-lg')}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between bg-card px-5 pb-1 pt-4">
          <h3 className="text-lg font-semibold leading-none text-foreground">{titulo}</h3>
          <button onClick={fechar} className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-muted-foreground" aria-label="Fechar">
            <X className="size-5" />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

export function Erro({ erro }: { erro: unknown }) {
  if (!erro) return null;
  return <div className="rounded-sm border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">{(erro as Error).message ?? String(erro)}</div>;
}

export function Carregando() {
  return (
    <div className="flex items-center justify-center p-10 text-muted-foreground">
      <Loader2 className="size-6 animate-spin" />
    </div>
  );
}

export function Vazio({ children }: { children: ReactNode }) {
  return <div className="p-8 text-center text-sm text-muted-foreground">{children}</div>;
}

/**
 * Tabela no formato do Portal, toda branca: linhas densas sem riscas, zebra nem fundo cinza, colunas todas da mesma largura e barra de paginação com os números das páginas.
 */
export function Tabela({
  cabecalho,
  children,
  vazio,
  paginar = true,
  servidor,
}: {
  cabecalho: ReactNode[];
  children: ReactNode;
  vazio?: boolean;
  paginar?: boolean;
  /** Quando as páginas vêm do servidor (Auditoria, histórico de lembretes): a barra é a mesma, mas não se corta nada aqui. */
  servidor?: { pagina: number; paginas: number; total: number; mudar: (p: number) => void };
}) {
  const linhas = Children.toArray(children);
  const porPagina = 10;
  const [paginaLocal, setPaginaLocal] = useState(1);
  const paginas = servidor ? Math.max(1, servidor.paginas) : Math.max(1, Math.ceil(linhas.length / porPagina));
  const actual = Math.min(servidor ? servidor.pagina : paginaLocal, paginas);
  const setPagina = servidor ? servidor.mudar : setPaginaLocal;
  const visiveis = paginar && !servidor ? linhas.slice((actual - 1) * porPagina, actual * porPagina) : linhas;
  const de = linhas.length ? (actual - 1) * porPagina + 1 : 0;
  const ate = Math.min(actual * porPagina, linhas.length);
  const numeros = Array.from({ length: paginas }, (_, i) => i + 1)
    .filter((n) => n === 1 || n === paginas || Math.abs(n - actual) <= 1)
    .reduce<(number | '…')[]>((acc, n, i, arr) => {
      if (i > 0 && n - arr[i - 1] > 1) acc.push('…');
      acc.push(n);
      return acc;
    }, []);
  const seta = 'grid size-6 place-items-center rounded-sm text-foreground transition-colors hover:bg-muted disabled:pointer-events-none disabled:opacity-40';
  return (
    <div className="bg-card">
      <div className="relative w-full overflow-x-auto">
        <table className="w-full table-fixed caption-bottom text-sm" style={{ minWidth: cabecalho.length * 120 }}>
          <thead>
            <tr className="border-b border-foreground/25 text-left">
              {cabecalho.map((c, i) => (
                <th key={i} className="h-7 px-3 align-middle text-[15px] font-medium text-foreground">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="text-[14px] text-foreground [&_td]:break-words [&>tr+tr]:border-t [&>tr+tr]:border-foreground/25">
            {visiveis}
          </tbody>
        </table>
        {(vazio || !linhas.length) && <div className="flex h-24 items-center justify-center text-sm text-muted-foreground">Sem resultados.</div>}
      </div>
      {(servidor || paginar) && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-3 py-2">
          <span className="inline-flex items-center whitespace-nowrap rounded border px-2.5 py-1 text-xs text-foreground">
            {servidor ? `${servidor.total} resultado(s)` : linhas.length === 0 ? '0 resultados' : `${de}–${ate} de ${linhas.length}`}
          </span>
          <div className="flex items-center gap-1 rounded border px-1.5 py-1">
            <button type="button" className={cx(seta, 'hidden sm:grid')} aria-label="Primeira página" disabled={actual <= 1} onClick={() => setPagina(1)}>
              <ChevronsLeft className="size-3" />
            </button>
            <button type="button" className={seta} aria-label="Página anterior" disabled={actual <= 1} onClick={() => setPagina(actual - 1)}>
              <ChevronLeft className="size-3" />
            </button>
            <div className="mx-0.5 h-4 w-px bg-border" />
            {numeros.map((n, i) =>
              n === '…' ? (
                <span key={`e${i}`} className="select-none px-1 text-xs text-muted-foreground">
                  …
                </span>
              ) : (
                <button
                  key={n}
                  type="button"
                  aria-current={n === actual ? 'page' : undefined}
                  onClick={() => setPagina(n)}
                  className={cx('grid size-6 place-items-center rounded-sm text-xs font-semibold transition-colors', n === actual ? 'bg-foreground text-background shadow-sm' : 'text-foreground hover:bg-muted')}
                >
                  {n}
                </button>
              ),
            )}
            <div className="mx-0.5 h-4 w-px bg-border" />
            <button type="button" className={seta} aria-label="Página seguinte" disabled={actual >= paginas} onClick={() => setPagina(actual + 1)}>
              <ChevronRight className="size-3" />
            </button>
            <button type="button" className={cx(seta, 'hidden sm:grid')} aria-label="Última página" disabled={actual >= paginas} onClick={() => setPagina(paginas)}>
              <ChevronsRight className="size-3" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export const td = 'px-3 py-1 align-middle';
export const tdNum = 'px-3 py-1 text-right num whitespace-nowrap';

export function Linha({ rotulo, valor, forte, cor }: { rotulo: ReactNode; valor: ReactNode; forte?: boolean; cor?: string }) {
  return (
    <div className={cx('flex items-baseline justify-between gap-3 py-1.5', forte && 'font-semibold')}>
      <span className="text-sm text-muted-foreground">{rotulo}</span>
      <span className={cx('num text-right text-sm', cor)}>{valor}</span>
    </div>
  );
}

/** Devolve o valor só depois de o utilizador parar de escrever (para não pesquisar a cada tecla). */
export function useAtrasado<T>(valor: T, ms = 300): T {
  const [v, setV] = useState(valor);
  useEffect(() => {
    const t = setTimeout(() => setV(valor), ms);
    return () => clearTimeout(t);
  }, [valor, ms]);
  return v;
}
