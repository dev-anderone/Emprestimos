import { useState } from 'react';
import { useAuth } from '../auth';
import { api } from '../api';
import { Botao, Campo, Erro, Input } from '../ui';

export default function Login() {
  const { recarregar } = useAuth();
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState<unknown>(null);
  const [aEnviar, setAEnviar] = useState(false);

  async function entrar(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    setAEnviar(true);
    try {
      await api.post('/auth/login', { email, senha });
      await recarregar();
    } catch (err) {
      setErro(err);
    } finally {
      setAEnviar(false);
    }
  }

  return (
    <div className="grid min-h-full lg:grid-cols-2">
      <div className="hidden flex-col justify-between bg-primary p-12 text-white lg:flex">
        <div className="flex items-center gap-3">
          <div className="grid size-10 place-items-center rounded-sm bg-white font-bold text-primary">SG</div>
          <span className="text-sm uppercase tracking-[0.25em] text-white/70">SGCD</span>
        </div>
        <div>
          <h1 className="text-4xl font-bold leading-tight">Sistema de Gestão e Controlo de Dívidas</h1>
          <p className="mt-4 max-w-md text-white/70">
            Empréstimos, juros, multas e pagamentos sempre claros — quanto foi emprestado, quanto já foi pago, quanto falta e quem registou cada operação.
          </p>
        </div>
        <p className="text-xs text-white/50">© {new Date().getFullYear()} Luzarte Company. Todos os direitos reservados.</p>
      </div>
      <div className="flex items-center justify-center p-6">
        <form onSubmit={entrar} className="w-full max-w-sm space-y-4">
          <div className="mb-6 lg:hidden">
            <div className="grid size-11 place-items-center rounded-sm bg-primary font-bold text-primary-foreground">SG</div>
            <h1 className="mt-3 text-xl font-bold text-foreground">Gestão e Controlo de Dívidas</h1>
          </div>
          <h2 className="text-2xl font-bold text-foreground">Entrar</h2>
          <Campo rotulo="Email">
            <Input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
          </Campo>
          <Campo rotulo="Palavra-passe">
            <Input type="password" autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} required />
          </Campo>
          <Erro erro={erro} />
          <Botao type="submit" carregando={aEnviar} className="w-full py-2.5">
            Entrar
          </Botao>
          <p className="text-center text-xs text-muted-foreground">Esqueceu a palavra-passe? Peça ao proprietário da empresa para a redefinir.</p>
        </form>
      </div>
    </div>
  );
}
