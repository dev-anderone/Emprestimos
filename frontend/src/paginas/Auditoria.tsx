import { useQuery } from '@tanstack/react-query';
import { Fragment, useState } from 'react';
import { api, qs } from '../api';
import { dataHora } from '../fmt';
import { Cabecalho, Carregando, Cartao, Erro, Select, Tabela, td } from '../ui';

interface Registo {
  id: string;
  accao: string;
  entidade: string;
  entidadeId: string | null;
  antes: unknown;
  depois: unknown;
  detalhe: string | null;
  dataHora: string;
  utilizador: string;
}

const ENTIDADES = ['Emprestimo', 'Pagamento', 'Devedor', 'Grupo', 'Utilizador', 'Perfil', 'Empresa', 'ModeloLembrete', 'Despesa'];
const ACCOES: Record<string, string> = {
  CRIAR: 'Criou',
  ALTERAR: 'Alterou',
  APAGAR: 'Apagou',
  ANULAR: 'Anulou',
  PEDIR_SENHA: 'Pediu nova palavra-passe',
  REABRIR: 'Reabriu',
  DESACTIVAR: 'Desactivou',
  MARCAR_INCOBRAVEL: 'Marcou como incobrável',
  SUSPENDER: 'Suspendeu',
  REACTIVAR: 'Reactivou',
  PERDOAR_MULTA: 'Perdoou multa',
  CARREGAR_COMPROVATIVO: 'Anexou comprovativo',
  EXECUTAR_LEMBRETES: 'Enviou lembretes',
  ENTRADA: 'Entrou no sistema',
  ALTERAR_SENHA: 'Mudou a senha',
  REDEFINIR_SENHA: 'Redefiniu a senha',
  DESCARREGAR_PDF: 'Descarregou PDF',
  EXPORTAR_CSV: 'Exportou CSV',
  EXPORTAR_EXCEL: 'Exportou Excel',
};

export default function Auditoria() {
  const [pagina, setPagina] = useState(1);
  const [entidade, setEntidade] = useState('');
  const [aberto, setAberto] = useState<string | null>(null);
  const q = useQuery({
    queryKey: ['auditoria', pagina, entidade],
    queryFn: () => api.get<{ total: number; paginas: number; registos: Registo[] }>(`/auditoria${qs({ pagina, entidade })}`),
    placeholderData: (a) => a,
  });
  return (
    <div>
      <Cabecalho titulo="Auditoria">
        <Select
          className="w-auto"
          value={entidade}
          onChange={(e) => {
            setEntidade(e.target.value);
            setPagina(1);
          }}
        >
          <option value="">Tudo</option>
          {ENTIDADES.map((x) => (
            <option key={x}>{x}</option>
          ))}
        </Select>
      </Cabecalho>
      <Cartao semPadding>
        {q.isLoading ? (
          <Carregando />
        ) : q.error ? (
          <div className="p-4">
            <Erro erro={q.error} />
          </div>
        ) : (
          <>
            <Tabela servidor={{ pagina, paginas: q.data!.paginas, total: q.data!.total, mudar: setPagina }} vazio={!q.data!.registos.length} cabecalho={['Data', 'Utilizador', 'Acção', 'Registo', 'Detalhe']}>
              {q.data!.registos.map((r) => (
                <Fragment key={r.id}>
                  <tr className="cursor-pointer hover:bg-muted" onClick={() => setAberto(aberto === r.id ? null : r.id)}>
                    <td className={`${td} whitespace-nowrap`}>{dataHora(r.dataHora)}</td>
                    <td className={td}>{r.utilizador}</td>
                    <td className={td}>{ACCOES[r.accao] ?? r.accao}</td>
                    <td className={`${td}`}>{r.entidade}</td>
                    <td className={`${td} max-w-xs truncate`}>{r.detalhe ?? ''}</td>
                  </tr>
                  {aberto === r.id && (
                    <tr>
                      <td colSpan={5} className="bg-muted px-3 py-2">
                        <div className="grid gap-3 text-xs md:grid-cols-2">
                          <div>
                            <div className="mb-1 font-semibold text-muted-foreground">Antes</div>
                            <pre className="overflow-x-auto whitespace-pre-wrap break-all">{r.antes ? JSON.stringify(r.antes, null, 2) : '—'}</pre>
                          </div>
                          <div>
                            <div className="mb-1 font-semibold text-muted-foreground">Depois</div>
                            <pre className="overflow-x-auto whitespace-pre-wrap break-all">{r.depois ? JSON.stringify(r.depois, null, 2) : '—'}</pre>
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </Tabela>
          </>
        )}
      </Cartao>
    </div>
  );
}
