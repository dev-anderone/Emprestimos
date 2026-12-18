import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import { api, type Emprestimo, type Grupo } from './api';
import { data, mt } from './fmt';
import { EstadoBadge, Select, Tabela, td, tdNum } from './ui';

/** Cabeçalho de coluna numérica, alinhado à direita como os valores. */
export const dir = (t: string) => <div className="text-right">{t}</div>;

/** Lista de empréstimos: tabela em ecrã largo, cartões no telemóvel. */
export function ListaEmprestimos({ itens, mostrarDevedor = true, extra, compacto }: { itens: Emprestimo[]; mostrarDevedor?: boolean; extra?: 'atraso' | 'restantes'; compacto?: boolean }) {
  const nav = useNavigate();
  return (
    <>
      <div className={compacto ? "hidden" : "hidden md:block"}>
        <Tabela
          vazio={!itens.length}
          cabecalho={[
            ...(mostrarDevedor ? ['Devedor'] : []),
            ...(extra === 'atraso'
              ? ['Devolução', 'Dias de atraso', dir('Devia pagar'), dir('Multa'), dir('Com multa paga')]
              : [dir('Capital'), 'Data', 'Devolução', ...(extra === 'restantes' ? ['Faltam'] : [])]),
            dir('Saldo'),
            'Estado',
          ]}
        >
          {itens.map((e) => (
            <tr key={e.id} className="cursor-pointer" onClick={() => nav(`/emprestimos/${e.id}`)}>
              {mostrarDevedor && (
                <td className={td}>
                  <div className="font-medium text-foreground">{e.devedor?.nomeCompleto}</div>
                  {e.devedor?.grupo && <div className="text-xs text-muted-foreground">{e.devedor.grupo.nome}</div>}
                </td>
              )}
              {extra === 'atraso' ? (
                <>
                  <td className={td}>{data(e.dataDevolucao)}</td>
                  <td className={`${td} font-medium`}>{e.diasAtraso} dia(s)</td>
                  <td className={tdNum}>{mt(e.totalNoPrazo)}</td>
                  <td className={tdNum}>{mt(e.multa)}</td>
                  <td className={`${tdNum} font-medium`}>{mt(e.totalDivida)}</td>
                </>
              ) : (
                <>
                  <td className={tdNum}>{mt(e.capital)}</td>
                  <td className={td}>{data(e.dataEmprestimo)}</td>
                  <td className={td}>{data(e.dataDevolucao)}</td>
                </>
              )}
              {extra === 'restantes' && <td className={td}>{e.diasRestantes === 0 ? 'Hoje' : `${e.diasRestantes} dia(s)`}</td>}
              <td className={`${tdNum} font-semibold`}>{mt(e.saldo)}</td>
              <td className={td}>
                <EstadoBadge estado={e.estado} />
              </td>
            </tr>
          ))}
        </Tabela>
      </div>
      <ul className={`divide-y divide-border ${compacto ? "" : "md:hidden"}`}>
        {!itens.length && <li className="p-6 text-center text-sm text-muted-foreground">Sem registos.</li>}
        {itens.map((e) => (
          <li key={e.id}>
            <Link to={`/emprestimos/${e.id}`} className="block px-4 py-3 active:bg-muted">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate font-medium text-foreground">{mostrarDevedor ? e.devedor?.nomeCompleto : `Empréstimo de ${data(e.dataEmprestimo)}`}</div>
                  <div className="text-xs text-muted-foreground">
                    {mt(e.capital)} · vence {data(e.dataDevolucao)}
                    {extra === 'atraso' && (
                      <span className="mt-0.5 block text-foreground">
                        {e.diasAtraso} dia(s) de atraso · devia pagar {mt(e.totalNoPrazo)} · com multa paga {mt(e.totalDivida)}
                      </span>
                    )}
                    {extra === 'restantes' && <span> · {e.diasRestantes === 0 ? 'vence hoje' : `faltam ${e.diasRestantes} dia(s)`}</span>}
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <div className="num text-sm font-semibold">{mt(e.saldo)}</div>
                  <EstadoBadge estado={e.estado} />
                </div>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

export function useGrupos() {
  return useQuery({ queryKey: ['grupos'], queryFn: () => api.get<Grupo[]>('/grupos') });
}

export function SelectGrupo({ valor, mudar, todos = 'Todos os grupos', comSem = true }: { valor: string; mudar: (v: string) => void; todos?: string; comSem?: boolean }) {
  const { data: grupos } = useGrupos();
  return (
    <Select value={valor} onChange={(e) => mudar(e.target.value)}>
      <option value="">{todos}</option>
      {comSem && <option value="sem">Sem grupo</option>}
      {grupos?.map((g) => (
        <option key={g.id} value={g.id}>
          {g.nome}
        </option>
      ))}
    </Select>
  );
}

/** Descarrega um ficheiro gerado pela API (PDF/CSV) mantendo a sessão. */
/** Descarrega um documento (PDF, Excel) sem sair da página; se o servidor recusar, mostra o motivo. */
export async function descarregar(url: string) {
  try {
    const r = await fetch(`/api${url}`, { credentials: 'same-origin' });
    if (!r.ok) {
      const j = await r.json().catch(() => null);
      throw new Error(j?.erro ?? 'Não foi possível gerar o documento.');
    }
    const nome = /filename="([^"]+)"/.exec(r.headers.get('content-disposition') ?? '')?.[1] ?? 'documento';
    const a = document.createElement('a');
    a.href = URL.createObjectURL(await r.blob());
    a.download = nome;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  } catch (e) {
    alert((e as Error).message);
  }
}
