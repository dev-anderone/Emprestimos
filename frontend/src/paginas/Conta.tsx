import { useMutation } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { api } from '../api';
import { useAuth } from '../auth';
import { Botao, Cabecalho, Campo, Cartao, Erro, Input, Linha } from '../ui';

export default function Conta() {
  const { me, sair } = useAuth();
  const [f, setF] = useState({ actual: '', nova: '', repetir: '' });
  const [erro, setErro] = useState('');
  const m = useMutation({
    mutationFn: () => api.post('/auth/senha', { actual: f.actual, nova: f.nova }),
    onSuccess: () => setF({ actual: '', nova: '', repetir: '' }),
  });
  const enviar = (e: FormEvent) => {
    e.preventDefault();
    if (f.nova !== f.repetir) return setErro('As senhas novas não coincidem.');
    setErro('');
    m.mutate();
  };
  const u = me!.utilizador;
  return (
    <div className="mx-auto max-w-lg space-y-5">
      <Cabecalho titulo="A minha conta" />
      <Cartao>
        <Linha rotulo="Nome" valor={u.nome} />
        <Linha rotulo="Email" valor={u.email} />
        <Linha rotulo="Perfil" valor={u.superAdmin ? 'Super administrador' : (u.perfil ?? '—')} />
        {me!.empresa && <Linha rotulo="Empresa" valor={me!.empresa.nome} />}
      </Cartao>
      <Cartao titulo="Mudar senha">
        <form onSubmit={enviar} className="space-y-3">
          <Campo rotulo="Senha actual">
            <Input type="password" autoComplete="current-password" required value={f.actual} onChange={(e) => setF({ ...f, actual: e.target.value })} />
          </Campo>
          <Campo rotulo="Nova senha" ajuda="Mínimo 8 caracteres.">
            <Input type="password" autoComplete="new-password" required minLength={8} value={f.nova} onChange={(e) => setF({ ...f, nova: e.target.value })} />
          </Campo>
          <Campo rotulo="Repetir nova senha">
            <Input type="password" autoComplete="new-password" required minLength={8} value={f.repetir} onChange={(e) => setF({ ...f, repetir: e.target.value })} />
          </Campo>
          {erro && <Erro erro={new Error(erro)} />}
          <Erro erro={m.error} />
          {m.isSuccess && <p className="text-sm">Senha alterada.</p>}
          <div className="flex justify-end">
            <Botao type="submit" carregando={m.isPending}>
              Mudar senha
            </Botao>
          </div>
        </form>
      </Cartao>
      <Botao variante="secundario" className="w-full sm:hidden" onClick={sair}>
        Sair
      </Botao>
    </div>
  );
}
