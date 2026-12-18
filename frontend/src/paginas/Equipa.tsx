import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { api } from '../api';
import { useAuth } from '../auth';
import { dataHora } from '../fmt';
import { Badge, Botao, Cabecalho, Campo, Carregando, Cartao, Erro, Input, Modal, Select, Tabela, td } from '../ui';

interface Util {
  id: string;
  nome: string;
  email: string;
  telefone: string | null;
  activo: boolean;
  ultimoAcesso: string | null;
  perfil: { id: string; nome: string } | null;
}
interface Perfil {
  id: string;
  nome: string;
  descricao: string | null;
  permissoes: string[];
  sistema: boolean;
  utilizadores: number;
}

export default function Equipa() {
  const { pode, me } = useAuth();
  const gerir = pode('UTILIZADORES_GERIR');
  const [util, setUtil] = useState<Util | 'novo' | null>(null);
  const [perfil, setPerfil] = useState<Perfil | 'novo' | null>(null);
  const us = useQuery({ queryKey: ['utilizadores'], queryFn: () => api.get<Util[]>('/utilizadores') });
  const ps = useQuery({ queryKey: ['perfis'], queryFn: () => api.get<Perfil[]>('/perfis') });
  return (
    <div>
      <Cabecalho titulo="Equipa">
        {gerir && (
          <Botao onClick={() => setUtil('novo')}>
            <Plus className="size-4" /> Novo colaborador
          </Botao>
        )}
      </Cabecalho>
      <Cartao titulo="Colaboradores" semPadding className="mb-5">
        {us.isLoading ? (
          <Carregando />
        ) : (
          <Tabela vazio={!us.data?.length} cabecalho={['Nome', 'Email', 'Perfil', 'Último acesso', '']}>
            {us.data?.map((u) => (
              <tr key={u.id} className={u.activo ? '' : 'opacity-50'}>
                <td className={td}>
                  {u.nome} {u.id === me!.utilizador.id && <Badge cor="bg-muted text-foreground">eu</Badge>} {!u.activo && <Badge>inactivo</Badge>}
                </td>
                <td className={`${td}`}>{u.email}</td>
                <td className={td}>{u.perfil?.nome ?? '—'}</td>
                <td className={`${td} whitespace-nowrap`}>{dataHora(u.ultimoAcesso)}</td>
                <td className={`${td} text-right`}>
                  {gerir && (
                    <button className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground" onClick={() => setUtil(u)} aria-label="Editar">
                      <Pencil className="size-4" />
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </Tabela>
        )}
      </Cartao>

      <Cartao
        titulo="Perfis"
        accao={
          gerir && (
            <Botao variante="fantasma" onClick={() => setPerfil('novo')}>
              <Plus className="size-4" /> Novo perfil
            </Botao>
          )
        }
        semPadding
      >
        <Tabela cabecalho={['Perfil', 'Descrição', 'Permissões', 'Utilizadores', '']}>
          {ps.data?.map((p) => (
            <tr key={p.id}>
              <td className={`${td} font-medium`}>
                {p.nome} {p.sistema && <Badge cor="bg-secondary text-secondary-foreground">sistema</Badge>}
              </td>
              <td className={td}>{p.descricao ?? '—'}</td>
              <td className={td}>{p.permissoes.length}</td>
              <td className={td}>{p.utilizadores}</td>
              <td className={`${td} text-right`}>
                {gerir && !p.sistema && (
                  <button className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground" onClick={() => setPerfil(p)} aria-label="Editar" title="Editar">
                    <Pencil className="size-4" />
                  </button>
                )}
              </td>
            </tr>
          ))}
        </Tabela>
      </Cartao>

      <Modal aberto={!!util} fechar={() => setUtil(null)} titulo={util === 'novo' ? 'Novo colaborador' : 'Editar colaborador'}>
        {util && <FormUtil inicial={util === 'novo' ? undefined : util} perfis={ps.data ?? []} depois={() => setUtil(null)} />}
      </Modal>
      <Modal largo aberto={!!perfil} fechar={() => setPerfil(null)} titulo={perfil === 'novo' ? 'Novo perfil' : 'Editar perfil'}>
        {perfil && <FormPerfil inicial={perfil === 'novo' ? undefined : perfil} depois={() => setPerfil(null)} />}
      </Modal>
    </div>
  );
}

function FormUtil({ inicial, perfis, depois }: { inicial?: Util; perfis: Perfil[]; depois: () => void }) {
  const { me } = useAuth();
  const qc = useQueryClient();
  const eu = inicial?.id === me!.utilizador.id;
  const [f, setF] = useState({
    nome: inicial?.nome ?? '',
    email: inicial?.email ?? '',
    telefone: inicial?.telefone ?? '',
    perfilId: inicial?.perfil?.id ?? perfis.find((p) => p.nome === 'Colaborador')?.id ?? perfis[0]?.id ?? '',
    activo: inicial?.activo ?? true,
    senha: '',
  });
  const m = useMutation({
    mutationFn: () =>
      inicial
        ? api.put(`/utilizadores/${inicial.id}`, { nome: f.nome, telefone: f.telefone || null, perfilId: f.perfilId, activo: f.activo, novaSenha: f.senha })
        : api.post('/utilizadores', { nome: f.nome, email: f.email, telefone: f.telefone || null, perfilId: f.perfilId, senha: f.senha }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['utilizadores'] });
      qc.invalidateQueries({ queryKey: ['perfis'] });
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
        <Input required minLength={2} value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} />
      </Campo>
      <Campo rotulo="Email (para entrar) *">
        <Input type="email" required disabled={!!inicial} value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
      </Campo>
      <div className="grid gap-3 sm:grid-cols-2">
        <Campo rotulo="Telefone">
          <Input type="tel" value={f.telefone} onChange={(e) => setF({ ...f, telefone: e.target.value })} />
        </Campo>
        <Campo rotulo="Perfil">
          <Select disabled={eu} value={f.perfilId} onChange={(e) => setF({ ...f, perfilId: e.target.value })}>
            {perfis.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nome}
              </option>
            ))}
          </Select>
        </Campo>
      </div>
      {!eu && (
      <Campo rotulo={inicial ? 'Nova senha' : 'Senha inicial *'} ajuda={inicial ? 'Deixe vazio para manter. Mínimo 8 caracteres.' : 'Mínimo 8 caracteres. Entregue-a ao colaborador.'}>
        <Input type="text" autoComplete="new-password" required={!inicial} minLength={8} value={f.senha} onChange={(e) => setF({ ...f, senha: e.target.value })} />
      </Campo>
      )}
      {inicial && !eu && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={f.activo} onChange={(e) => setF({ ...f, activo: e.target.checked })} />
          Conta activa (desmarque para bloquear o acesso)
        </label>
      )}
      <Erro erro={m.error} />
      <div className="flex justify-end">
        <Botao type="submit" carregando={m.isPending}>
          Guardar
        </Botao>
      </div>
    </form>
  );
}

function FormPerfil({ inicial, depois }: { inicial?: Perfil; depois: () => void }) {
  const qc = useQueryClient();
  const todas = useQuery({ queryKey: ['permissoes'], queryFn: () => api.get<{ codigo: string; descricao: string }[]>('/permissoes'), staleTime: Infinity });
  const [f, setF] = useState({ nome: inicial?.nome ?? '', descricao: inicial?.descricao ?? '', permissoes: new Set(inicial?.permissoes ?? ['CONSULTAR']) });
  const ok = () => {
    qc.invalidateQueries({ queryKey: ['perfis'] });
    depois();
  };
  const corpo = () => ({ nome: f.nome, descricao: f.descricao || null, permissoes: [...f.permissoes] });
  const m = useMutation({ mutationFn: () => (inicial ? api.put(`/perfis/${inicial.id}`, corpo()) : api.post('/perfis', corpo())), onSuccess: ok });
  const apagar = useMutation({ mutationFn: () => api.del(`/perfis/${inicial!.id}`), onSuccess: ok });
  const alternar = (c: string) => {
    const s = new Set(f.permissoes);
    if (s.has(c)) s.delete(c);
    else s.add(c);
    setF({ ...f, permissoes: s });
  };
  const enviar = (e: FormEvent) => {
    e.preventDefault();
    m.mutate();
  };
  const codigos = todas.data?.map((p) => p.codigo) ?? [];
  const tudo = codigos.length > 0 && codigos.every((c) => f.permissoes.has(c));
  return (
    <form onSubmit={enviar} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Campo rotulo="Nome *">
          <Input required minLength={2} value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} />
        </Campo>
        <Campo rotulo="Descrição">
          <Input value={f.descricao} onChange={(e) => setF({ ...f, descricao: e.target.value })} />
        </Campo>
      </div>
      <fieldset>
        <legend className="mb-1 text-sm font-medium text-foreground">Permissões</legend>
        <label className="mb-1 flex items-center gap-2 rounded-md p-1.5 text-sm font-medium hover:bg-muted">
          <input
            type="checkbox"
            checked={tudo}
            ref={(el) => {
              if (el) el.indeterminate = !tudo && f.permissoes.size > 0;
            }}
            onChange={() => setF({ ...f, permissoes: new Set(tudo ? [] : codigos) })}
          />
          Seleccionar tudo
        </label>
        <div className="grid gap-1 sm:grid-cols-2">
          {todas.data?.map((p) => (
            <label key={p.codigo} className="flex items-start gap-2 rounded-md p-1.5 text-sm hover:bg-muted">
              <input type="checkbox" className="mt-0.5" checked={f.permissoes.has(p.codigo)} onChange={() => alternar(p.codigo)} />
              {p.descricao}
            </label>
          ))}
        </div>
      </fieldset>
      <Erro erro={m.error ?? apagar.error} />
      <div className="flex justify-between">
        {inicial ? (
          <Botao type="button" variante="fantasma" carregando={apagar.isPending} onClick={() => confirm('Apagar este perfil?') && apagar.mutate()}>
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
