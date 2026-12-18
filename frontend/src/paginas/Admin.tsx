import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { dir } from '../componentes';
import { api } from '../api';
import { dataHora } from '../fmt';
import { Badge, Botao, Cabecalho, Campo, Carregando, Cartao, Erro, Input, Modal, Select, Tabela, td, tdNum } from '../ui';

interface EmpresaAdmin {
  id: string;
  nome: string;
  nuit: string | null;
  email: string | null;
  telefone: string | null;
  estado: 'ACTIVA' | 'SUSPENSA';
  criadoEm: string;
  utilizadores: number;
  devedores: number;
  emprestimos: number;
  proprietarios: { id: string; nome: string; email: string; activo: boolean }[];
}

export default function Admin() {
  const qc = useQueryClient();
  const [nova, setNova] = useState(false);
  const [senha, setSenha] = useState<EmpresaAdmin | null>(null);
  const q = useQuery({ queryKey: ['admin-empresas'], queryFn: () => api.get<EmpresaAdmin[]>('/admin/empresas') });
  const estado = useMutation({
    mutationFn: (v: { id: string; estado: 'ACTIVA' | 'SUSPENSA' }) => api.patch(`/admin/empresas/${v.id}/estado`, { estado: v.estado }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin-empresas'] }),
  });
  return (
    <div>
      <Cabecalho titulo="Empresas">
        <Botao onClick={() => setNova(true)}>
          <Plus className="size-4" /> Nova empresa
        </Botao>
      </Cabecalho>
      <Erro erro={estado.error} />
      <Cartao semPadding>
        {q.isLoading ? (
          <Carregando />
        ) : q.error ? (
          <div className="p-4">
            <Erro erro={q.error} />
          </div>
        ) : (
          <Tabela vazio={!q.data!.length} cabecalho={['Empresa', 'Contacto', dir('Utilizadores'), dir('Devedores'), dir('Empréstimos'), 'Criada', 'Estado', '']}>
            {q.data!.map((e) => (
              <tr key={e.id}>
                <td className={td}>
                  <div className="font-medium">{e.nome}</div>
                  {e.nuit && <div className="text-xs text-muted-foreground">NUIT {e.nuit}</div>}
                </td>
                <td className={`${td}`}>{e.email ?? e.telefone ?? '—'}</td>
                <td className={tdNum}>{e.utilizadores}</td>
                <td className={tdNum}>{e.devedores}</td>
                <td className={tdNum}>{e.emprestimos}</td>
                <td className={`${td} whitespace-nowrap`}>{dataHora(e.criadoEm)}</td>
                <td className={td}>{e.estado === 'ACTIVA' ? <Badge cor="border text-foreground">Activa</Badge> : <Badge cor="bg-primary text-primary-foreground">Suspensa</Badge>}</td>
                <td className={`${td} text-right`}>
                  {e.proprietarios.length > 0 && (
                    <Botao variante="fantasma" onClick={() => setSenha(e)}>
                      Redefinir senha
                    </Botao>
                  )}
                  <Botao
                    variante="fantasma"
                    onClick={() => {
                      const novo = e.estado === 'ACTIVA' ? 'SUSPENSA' : 'ACTIVA';
                      if (novo === 'ACTIVA' || confirm(`Suspender ${e.nome}? Os utilizadores deixam de conseguir entrar.`)) estado.mutate({ id: e.id, estado: novo });
                    }}
                  >
                    {e.estado === 'ACTIVA' ? 'Suspender' : 'Reactivar'}
                  </Botao>
                </td>
              </tr>
            ))}
          </Tabela>
        )}
      </Cartao>
      <Modal aberto={nova} fechar={() => setNova(false)} titulo="Nova empresa">
        <FormEmpresa depois={() => setNova(false)} />
      </Modal>
      <Modal aberto={!!senha} fechar={() => setSenha(null)} titulo="Redefinir senha do Proprietário">
        {senha && <FormSenha empresa={senha} depois={() => setSenha(null)} />}
      </Modal>
    </div>
  );
}

function FormEmpresa({ depois }: { depois: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ nome: '', nuit: '', email: '', telefone: '', moeda: 'MT', pNome: '', pEmail: '', pSenha: '' });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const m = useMutation({
    mutationFn: () =>
      api.post('/admin/empresas', {
        nome: f.nome,
        nuit: f.nuit || null,
        email: f.email || null,
        telefone: f.telefone || null,
        moeda: f.moeda,
        proprietario: { nome: f.pNome, email: f.pEmail, senha: f.pSenha },
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-empresas'] });
      depois();
    },
  });
  const enviar = (e: FormEvent) => {
    e.preventDefault();
    m.mutate();
  };
  return (
    <form onSubmit={enviar} className="space-y-3">
      <Campo rotulo="Nome da empresa *">
        <Input required minLength={2} value={f.nome} onChange={set('nome')} autoFocus />
      </Campo>
      <div className="grid gap-3 sm:grid-cols-2">
        <Campo rotulo="NUIT">
          <Input value={f.nuit} onChange={set('nuit')} />
        </Campo>
        <Campo rotulo="Moeda">
          <Input required maxLength={5} value={f.moeda} onChange={set('moeda')} />
        </Campo>
        <Campo rotulo="Email">
          <Input type="email" value={f.email} onChange={set('email')} />
        </Campo>
        <Campo rotulo="Telefone">
          <Input value={f.telefone} onChange={set('telefone')} />
        </Campo>
      </div>
      <h4 className="pt-2 text-sm font-semibold text-foreground">Proprietário (primeiro utilizador)</h4>
      <Campo rotulo="Nome *">
        <Input required minLength={2} value={f.pNome} onChange={set('pNome')} />
      </Campo>
      <div className="grid gap-3 sm:grid-cols-2">
        <Campo rotulo="Email *">
          <Input type="email" required value={f.pEmail} onChange={set('pEmail')} />
        </Campo>
        <Campo rotulo="Senha inicial *" ajuda="Mínimo 8 caracteres.">
          <Input type="text" autoComplete="new-password" required minLength={8} value={f.pSenha} onChange={set('pSenha')} />
        </Campo>
      </div>
      <p className="text-xs text-muted-foreground">São criados os perfis padrão (Proprietário, Gestor, Colaborador, Leitor) e o modelo de lembrete de 5 dias.</p>
      <Erro erro={m.error} />
      <div className="flex justify-end">
        <Botao type="submit" carregando={m.isPending}>
          Criar empresa
        </Botao>
      </div>
    </form>
  );
}

function FormSenha({ empresa, depois }: { empresa: EmpresaAdmin; depois: () => void }) {
  const qc = useQueryClient();
  const [utilizadorId, setUtilizadorId] = useState(empresa.proprietarios[0].id);
  const [novaSenha, setNovaSenha] = useState('');
  const m = useMutation({
    mutationFn: () => api.post(`/admin/empresas/${empresa.id}/proprietarios/${utilizadorId}/senha`, { novaSenha }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-empresas'] });
      depois();
    },
  });
  const enviar = (e: FormEvent) => {
    e.preventDefault();
    m.mutate();
  };
  return (
    <form onSubmit={enviar} className="space-y-3">
      <Campo rotulo="Proprietário">
        <Select value={utilizadorId} onChange={(e) => setUtilizadorId(e.target.value)}>
          {empresa.proprietarios.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nome} — {p.email}
              {p.activo ? '' : ' (inactivo)'}
            </option>
          ))}
        </Select>
      </Campo>
      <Campo rotulo="Nova senha *" ajuda="Mínimo 8 caracteres.">
        <Input type="text" autoComplete="new-password" required minLength={8} value={novaSenha} onChange={(e) => setNovaSenha(e.target.value)} autoFocus />
      </Campo>
      <Erro erro={m.error} />
      <div className="flex justify-end">
        <Botao type="submit" carregando={m.isPending}>
          Redefinir senha
        </Botao>
      </div>
    </form>
  );
}
