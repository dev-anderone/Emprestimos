import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, type Grupo } from '../api';
import { useAuth } from '../auth';
import { dir, useGrupos } from '../componentes';
import { mt, TIPOS_GRUPO } from '../fmt';
import { Botao, Cabecalho, Campo, Carregando, Cartao, Erro, Input, Modal, Select, Tabela, td, tdNum, Vazio } from '../ui';

export default function Grupos() {
  const { pode } = useAuth();
  const nav = useNavigate();
  const q = useGrupos();
  const [aberto, setAberto] = useState<Grupo | 'novo' | null>(null);
  return (
    <div>
      <Cabecalho titulo="Grupos">
        {pode('GRUPOS_GERIR') && (
          <Botao onClick={() => setAberto('novo')}>
            <Plus className="size-4" /> Novo grupo
          </Botao>
        )}
      </Cabecalho>
      {q.isLoading ? (
        <Carregando />
      ) : q.error ? (
        <Erro erro={q.error} />
      ) : !q.data!.length ? (
        <Cartao>
          <Vazio>Ainda não há grupos.</Vazio>
        </Cartao>
      ) : (
        <Cartao semPadding>
          <Tabela cabecalho={['Nome', 'Tipo', 'Contacto', 'Devedores', dir('Emprestado'), dir('Saldo em dívida'), dir('Em atraso'), '']}>
            {q.data!.map((g) => (
              <tr key={g.id} className="cursor-pointer" onClick={() => nav(`/emprestimos?grupoId=${g.id}`)}>
                <td className={`${td} font-medium`}>{g.nome}</td>
                <td className={td}>{TIPOS_GRUPO[g.tipo]}</td>
                <td className={td}>{[g.contacto, g.telefone].filter(Boolean).join(' · ') || '—'}</td>
                <td className={td}>{g.devedores}</td>
                <td className={tdNum}>{mt(g.totalEmprestado)}</td>
                <td className={`${tdNum} font-semibold`}>{mt(g.saldo)}</td>
                <td className={tdNum}>{mt(g.emAtraso)}</td>
                <td className={`${td} text-right`}>
                  {pode('GRUPOS_GERIR') && (
                    <button
                      className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                      onClick={(e) => {
                        e.stopPropagation();
                        setAberto(g);
                      }}
                      aria-label="Editar"
                      title="Editar"
                    >
                      <Pencil className="size-4" />
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </Tabela>
        </Cartao>
      )}
      <Modal aberto={!!aberto} fechar={() => setAberto(null)} titulo={aberto === 'novo' ? 'Novo grupo' : 'Editar grupo'}>
        {aberto && <FormGrupo inicial={aberto === 'novo' ? undefined : aberto} depois={() => setAberto(null)} />}
      </Modal>
    </div>
  );
}

function FormGrupo({ inicial, depois }: { inicial?: Grupo; depois: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ nome: inicial?.nome ?? '', tipo: inicial?.tipo ?? 'EMPRESA', contacto: inicial?.contacto ?? '', telefone: inicial?.telefone ?? '' });
  const m = useMutation({
    mutationFn: () => (inicial ? api.put(`/grupos/${inicial.id}`, f) : api.post('/grupos', f)),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['grupos'] });
      depois();
    },
  });
  const enviar = (e: FormEvent) => {
    e.preventDefault();
    m.mutate();
  };
  return (
    <form onSubmit={enviar} className="space-y-3">
      <Campo rotulo="Nome *">
        <Input required minLength={2} value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} autoFocus />
      </Campo>
      <Campo rotulo="Tipo">
        <Select value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value as Grupo['tipo'] })}>
          {Object.entries(TIPOS_GRUPO).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </Select>
      </Campo>
      <div className="grid gap-3 sm:grid-cols-2">
        <Campo rotulo="Pessoa de contacto">
          <Input value={f.contacto} onChange={(e) => setF({ ...f, contacto: e.target.value })} />
        </Campo>
        <Campo rotulo="Telefone">
          <Input type="tel" value={f.telefone} onChange={(e) => setF({ ...f, telefone: e.target.value })} />
        </Campo>
      </div>
      <Erro erro={m.error} />
      <div className="flex justify-end">
        <Botao type="submit" carregando={m.isPending}>
          Guardar
        </Botao>
      </div>
    </form>
  );
}
