import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Send } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../auth';
import { dataHora } from '../fmt';
import { Badge, Botao, Cabecalho, Campo, Carregando, Cartao, Erro, Input, Modal, Select, Tabela, Textarea, td } from '../ui';

type Gatilho = 'ANTES_VENCIMENTO' | 'NO_VENCIMENTO' | 'ENTRADA_ATRASO';
interface Modelo {
  id: string;
  nome: string;
  gatilho: Gatilho;
  diasAntes: number;
  horaEnvio: number;
  assunto: string;
  corpo: string;
  copiaColaborador: boolean;
  activo: boolean;
}
interface Historico {
  total: number;
  pagina: number;
  paginas: number;
  registos: { id: string; destinatario: string; assunto: string; estado: 'ENVIADO' | 'FALHADO' | 'SIMULADO'; erro: string | null; enviadoEm: string; modelo: { nome: string } | null; emprestimo: { id: string; devedor: { id: string; nomeCompleto: string } } }[];
}

const GATILHOS: Record<Gatilho, string> = { ANTES_VENCIMENTO: 'Antes do vencimento', NO_VENCIMENTO: 'No dia do vencimento', ENTRADA_ATRASO: 'Quando entra em atraso' };
const EST: Record<string, { l: string; c: string }> = {
  ENVIADO: { l: 'Enviado', c: 'border text-foreground' },
  SIMULADO: { l: 'Simulado', c: 'bg-muted text-muted-foreground' },
  FALHADO: { l: 'Falhou', c: 'bg-primary text-primary-foreground' },
};
const CAMPOS = ['{nome_devedor}', '{valor_a_pagar}', '{data_devolucao}', '{dias_restantes}', '{dias_atraso}', '{empresa}'];

export default function Lembretes() {
  const { pode } = useAuth();
  const qc = useQueryClient();
  const [aberto, setAberto] = useState<Modelo | 'novo' | null>(null);
  const [pagina, setPagina] = useState(1);
  const modelos = useQuery({ queryKey: ['modelos'], queryFn: () => api.get<Modelo[]>('/lembretes/modelos') });
  const hist = useQuery({ queryKey: ['historico', pagina], queryFn: () => api.get<Historico>(`/lembretes/historico?pagina=${pagina}`), placeholderData: (a) => a });
  const executar = useMutation({
    mutationFn: () => api.post<{ enviados: number }>('/lembretes/executar'),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['historico'] }),
  });
  const gerir = pode('LEMBRETES_CONFIG');
  return (
    <div>
      <Cabecalho titulo="Lembretes">
        {gerir && (
          <>
            <Botao variante="secundario" carregando={executar.isPending} onClick={() => executar.mutate()}>
              <Send className="size-4" /> Enviar os devidos agora
            </Botao>
            <Botao onClick={() => setAberto('novo')}>
              <Plus className="size-4" /> Novo modelo
            </Botao>
          </>
        )}
      </Cabecalho>
      {executar.data && <div className="mb-4 rounded-sm border bg-muted px-3 py-2 text-sm text-foreground">{executar.data.enviados} lembrete(s) processado(s).</div>}
      <Erro erro={executar.error} />

      <Cartao titulo="Modelos" className="mb-5" semPadding>
        {modelos.isLoading ? (
          <Carregando />
        ) : (
          <Tabela cabecalho={['Nome', 'Quando envia', 'Hora', 'Assunto', 'Cópia ao colaborador', 'Estado', '']}>
            {modelos.data?.map((m) => (
              <tr key={m.id}>
                <td className={`${td} font-medium`}>{m.nome}</td>
                <td className={td}>{m.gatilho === 'ANTES_VENCIMENTO' ? `${m.diasAntes} dia(s) antes do vencimento` : GATILHOS[m.gatilho]}</td>
                <td className={td}>{m.horaEnvio}h</td>
                <td className={td} title={m.corpo}>
                  {m.assunto}
                </td>
                <td className={td}>{m.copiaColaborador ? 'Sim' : 'Não'}</td>
                <td className={td}>{m.activo ? 'Activo' : 'Inactivo'}</td>
                <td className={`${td} text-right`}>
                  {gerir && (
                    <button className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground" onClick={() => setAberto(m)} aria-label="Editar" title="Editar">
                      <Pencil className="size-4" />
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </Tabela>
        )}
      </Cartao>

      <Cartao titulo={`Histórico de envios${hist.data ? ` (${hist.data.total})` : ''}`} semPadding>
        {hist.isLoading ? (
          <Carregando />
        ) : (
          <>
            <Tabela servidor={{ pagina, paginas: hist.data?.paginas ?? 1, total: hist.data?.total ?? 0, mudar: setPagina }} vazio={!hist.data?.registos.length} cabecalho={['Data', 'Devedor', 'Destinatário', 'Modelo', 'Estado']}>
              {hist.data?.registos.map((r) => (
                <tr key={r.id}>
                  <td className={`${td} whitespace-nowrap`}>{dataHora(r.enviadoEm)}</td>
                  <td className={td}>
                    <Link className="text-foreground hover:underline" to={`/emprestimos/${r.emprestimo.id}`}>
                      {r.emprestimo.devedor.nomeCompleto}
                    </Link>
                  </td>
                  <td className={`${td}`}>{r.destinatario}</td>
                  <td className={`${td}`}>{r.modelo?.nome ?? '—'}</td>
                  <td className={td} title={r.erro ?? undefined}>
                    <Badge cor={EST[r.estado].c}>{EST[r.estado].l}</Badge>
                  </td>
                </tr>
              ))}
            </Tabela>
          </>
        )}
      </Cartao>

      <Modal largo aberto={!!aberto} fechar={() => setAberto(null)} titulo={aberto === 'novo' ? 'Novo modelo de lembrete' : 'Editar modelo'}>
        {aberto && <FormModelo inicial={aberto === 'novo' ? undefined : aberto} depois={() => setAberto(null)} />}
      </Modal>
    </div>
  );
}

function FormModelo({ inicial, depois }: { inicial?: Modelo; depois: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({
    nome: inicial?.nome ?? '',
    gatilho: inicial?.gatilho ?? ('ANTES_VENCIMENTO' as Gatilho),
    diasAntes: inicial?.diasAntes ?? 5,
    horaEnvio: inicial?.horaEnvio ?? 8,
    assunto: inicial?.assunto ?? '',
    corpo: inicial?.corpo ?? '',
    copiaColaborador: inicial?.copiaColaborador ?? true,
    activo: inicial?.activo ?? true,
  });
  const ok = () => {
    qc.invalidateQueries({ queryKey: ['modelos'] });
    depois();
  };
  const m = useMutation({ mutationFn: () => (inicial ? api.put(`/lembretes/modelos/${inicial.id}`, f) : api.post('/lembretes/modelos', f)), onSuccess: ok });
  const apagar = useMutation({ mutationFn: () => api.del(`/lembretes/modelos/${inicial!.id}`), onSuccess: ok });
  const enviar = (e: FormEvent) => {
    e.preventDefault();
    m.mutate();
  };
  return (
    <form onSubmit={enviar} className="space-y-3">
      <Campo rotulo="Nome *">
        <Input required minLength={2} value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} />
      </Campo>
      <div className="grid gap-3 sm:grid-cols-3">
        <Campo rotulo="Quando">
          <Select value={f.gatilho} onChange={(e) => setF({ ...f, gatilho: e.target.value as Gatilho })}>
            {Object.entries(GATILHOS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
        </Campo>
        {f.gatilho === 'ANTES_VENCIMENTO' && (
          <Campo rotulo="Dias antes">
            <Input type="number" min={1} max={60} value={f.diasAntes} onChange={(e) => setF({ ...f, diasAntes: Number(e.target.value) })} />
          </Campo>
        )}
        <Campo rotulo="Hora de envio">
          <Select value={f.horaEnvio} onChange={(e) => setF({ ...f, horaEnvio: Number(e.target.value) })}>
            {Array.from({ length: 24 }, (_, h) => (
              <option key={h} value={h}>
                {String(h).padStart(2, '0')}:00
              </option>
            ))}
          </Select>
        </Campo>
      </div>
      <Campo rotulo="Assunto *">
        <Input required minLength={3} value={f.assunto} onChange={(e) => setF({ ...f, assunto: e.target.value })} />
      </Campo>
      <Campo rotulo="Mensagem *" ajuda={<>Pode usar: {CAMPOS.join(' ')}</>}>
        <Textarea required minLength={10} rows={7} value={f.corpo} onChange={(e) => setF({ ...f, corpo: e.target.value })} />
      </Campo>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={f.copiaColaborador} onChange={(e) => setF({ ...f, copiaColaborador: e.target.checked })} />
        Enviar cópia ao colaborador que registou o empréstimo
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={f.activo} onChange={(e) => setF({ ...f, activo: e.target.checked })} />
        Modelo activo
      </label>
      <Erro erro={m.error ?? apagar.error} />
      <div className="flex justify-between gap-2">
        {inicial ? (
          <Botao type="button" variante="fantasma" carregando={apagar.isPending} onClick={() => confirm('Apagar este modelo? Se já foi usado, fica só desactivado.') && apagar.mutate()}>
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
