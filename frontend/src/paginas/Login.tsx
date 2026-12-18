import { useEffect, useState } from 'react';
import { useAuth } from '../auth';
import { api } from '../api';
import { Botao, Campo, Erro, Input } from '../ui';

const ROXO = 'bg-[#3b1159] hover:bg-[#4a1870]';

const SLIDES = [
  {
    img: '/login/contas.jpg',
    titulo: 'Sistema de Gestão e Controlo de Dívidas',
    texto: 'Empréstimos, juros, multas e pagamentos sempre claros quanto foi emprestado, quanto já foi pago, quanto falta e quem registou cada operação.',
  },
  { img: '/login/acordo.jpg', titulo: 'Crédito com confiança', texto: 'Cada empréstimo fica registado, com juros, prazos e multas definidos desde o primeiro dia.' },
  { img: '/login/calculo.jpg', titulo: 'Recibos e relatórios', texto: 'Recibo em cada pagamento e lista de devedores em PDF e Excel.' },
];

function Carrossel() {
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setI((x) => (x + 1) % SLIDES.length), 6000);
    return () => clearInterval(t);
  }, [i]);
  return (
    <div className="relative hidden overflow-hidden bg-neutral-200 text-white lg:block">
      {SLIDES.map((s, n) => (
        <img
          key={s.img}
          src={s.img}
          alt=""
          className={`absolute inset-0 size-full object-cover transition-opacity duration-1000 ${n === i ? 'opacity-100' : 'opacity-0'}`}
        />
      ))}
      {/* A fotografia fica com as cores dela; só escurece em cima e em baixo, o bastante para o texto se ler. */}
      <div className="absolute inset-x-0 top-0 h-32 bg-linear-to-b from-black/45 to-transparent" />
      <div className="absolute inset-x-0 bottom-0 h-3/5 bg-linear-to-t from-black/80 via-black/45 to-transparent" />
      <div className="relative flex h-full flex-col justify-between p-12 [text-shadow:0_1px_3px_rgb(0_0_0/0.55)]">
        <div className="flex items-center gap-3">
          <div className="grid size-10 place-items-center rounded-sm bg-white font-bold text-neutral-900">SG</div>
          <span className="text-sm font-semibold uppercase tracking-[0.25em] text-white">SGCD</span>
        </div>
        <div>
          <div className="grid">
            {SLIDES.map((s, n) => (
              <div key={s.titulo} className={`col-start-1 row-start-1 transition-opacity duration-700 ${n === i ? 'opacity-100' : 'pointer-events-none opacity-0'}`} aria-hidden={n !== i}>
                <h1 className="text-4xl font-bold leading-tight">{s.titulo}</h1>
                <p className="mt-4 max-w-md text-lg text-white">{s.texto}</p>
              </div>
            ))}
          </div>
          <div className="mt-8 flex gap-2">
            {SLIDES.map((s, n) => (
              <button
                key={s.img}
                type="button"
                aria-label={`Imagem ${n + 1}`}
                onClick={() => setI(n)}
                className={`h-1.5 rounded-full transition-all ${n === i ? 'w-8 bg-white' : 'w-3 bg-white/50 hover:bg-white/80'}`}
              />
            ))}
          </div>
        </div>
        <p className="text-xs text-white/80">© {new Date().getFullYear()} Luzarte Company. Todos os direitos reservados.</p>
      </div>
    </div>
  );
}

type Modo = 'entrar' | 'esqueci' | 'redefinir';

export default function Login() {
  const { recarregar } = useAuth();
  const codigo = window.location.pathname === '/redefinir' ? (new URLSearchParams(window.location.search).get('codigo') ?? '') : '';
  const [modo, setModo] = useState<Modo>(codigo ? 'redefinir' : 'entrar');
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [nova, setNova] = useState('');
  const [repetir, setRepetir] = useState('');
  const [erro, setErro] = useState<unknown>(null);
  const [aviso, setAviso] = useState('');
  const [aEnviar, setAEnviar] = useState(false);

  const mudar = (m: Modo) => {
    setErro(null);
    setAviso('');
    setModo(m);
  };

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    setAviso('');
    setAEnviar(true);
    try {
      if (modo === 'entrar') {
        await api.post('/auth/login', { email, senha });
        await recarregar();
      } else if (modo === 'esqueci') {
        await api.post('/auth/recuperar', { email });
        setAviso('Se este email tiver conta, enviámos uma ligação para escolher uma nova palavra-passe. Vale 1 hora.');
      } else {
        if (nova !== repetir) throw new Error('As duas palavras-passe não são iguais.');
        await api.post('/auth/redefinir', { codigo, nova });
        window.history.replaceState(null, '', '/');
        setNova('');
        setRepetir('');
        setModo('entrar');
        setAviso('Palavra-passe alterada. Já pode entrar.');
      }
    } catch (err) {
      setErro(err);
    } finally {
      setAEnviar(false);
    }
  }

  return (
    <div className="grid min-h-full lg:grid-cols-2">
      <Carrossel />
      <div className="flex items-center justify-center p-6">
        <form onSubmit={enviar} className="w-full max-w-sm space-y-4">
          <div className="mb-6 lg:hidden">
            <div className="grid size-11 place-items-center rounded-sm bg-[#3b1159] font-bold text-white">SG</div>
            <h1 className="mt-3 text-xl font-bold text-foreground">Gestão e Controlo de Dívidas</h1>
          </div>
          <h2 className="text-2xl font-bold text-foreground">{modo === 'entrar' ? 'Entrar' : modo === 'esqueci' ? 'Recuperar palavra-passe' : 'Nova palavra-passe'}</h2>
          {modo !== 'redefinir' && (
            <Campo rotulo="Email">
              <Input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
            </Campo>
          )}
          {modo === 'entrar' && (
            <Campo rotulo="Palavra-passe">
              <Input type="password" autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} required />
            </Campo>
          )}
          {modo === 'redefinir' && (
            <>
              <Campo rotulo="Nova palavra-passe">
                <Input type="password" autoComplete="new-password" minLength={8} value={nova} onChange={(e) => setNova(e.target.value)} required autoFocus />
              </Campo>
              <Campo rotulo="Repetir a palavra-passe">
                <Input type="password" autoComplete="new-password" minLength={8} value={repetir} onChange={(e) => setRepetir(e.target.value)} required />
              </Campo>
            </>
          )}
          <Erro erro={erro} />
          {aviso && <p className="rounded-sm border border-[#3b1159]/20 bg-[#f6f2fa] px-3 py-2 text-sm text-[#3b1159]">{aviso}</p>}
          <Botao type="submit" carregando={aEnviar} className={`w-full py-2.5 ${ROXO}`}>
            {modo === 'entrar' ? 'Entrar' : modo === 'esqueci' ? 'Enviar ligação' : 'Guardar'}
          </Botao>
          <p className="text-center text-sm">
            <button type="button" className="font-medium text-[#3b1159] hover:underline" onClick={() => mudar(modo === 'entrar' ? 'esqueci' : 'entrar')}>
              {modo === 'entrar' ? 'Esqueceu a palavra-passe?' : 'Voltar a entrar'}
            </button>
          </p>
        </form>
      </div>
    </div>
  );
}
