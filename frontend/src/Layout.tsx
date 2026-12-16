import {
  BarChart3,
  Building2,
  FileText,
  HandCoins,
  LayoutDashboard,
  LogOut,
  Mail,
  Menu,
  PanelLeft,
  Receipt,
  ScrollText,
  Search,
  Settings,
  ShieldCheck,
  UserCog,
  Users,
  UsersRound,
} from 'lucide-react';
import { useEffect, useRef, useState, type ComponentType } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from './auth';
import { Sino } from './Sino';

interface Item {
  to: string;
  rotulo: string;
  icone: ComponentType<{ className?: string }>;
  perm?: string;
}

const ITENS: Item[] = [
  { to: '/', rotulo: 'Painel', icone: LayoutDashboard, perm: 'CONSULTAR' },
  { to: '/devedores', rotulo: 'Devedores', icone: Users, perm: 'CONSULTAR' },
  { to: '/grupos', rotulo: 'Grupos', icone: UsersRound, perm: 'CONSULTAR' },
  { to: '/emprestimos', rotulo: 'Empréstimos', icone: HandCoins, perm: 'CONSULTAR' },
  { to: '/despesas', rotulo: 'Despesas', icone: Receipt, perm: 'CONSULTAR' },
  { to: '/analise', rotulo: 'Análise', icone: BarChart3, perm: 'ANALISE_VER' },
  { to: '/relatorios', rotulo: 'Relatórios', icone: FileText, perm: 'PDF_DESCARREGAR' },
  { to: '/lembretes', rotulo: 'Lembretes', icone: Mail, perm: 'CONSULTAR' },
  { to: '/equipa', rotulo: 'Equipa', icone: UserCog, perm: 'UTILIZADORES_GERIR' },
  { to: '/auditoria', rotulo: 'Auditoria', icone: ScrollText, perm: 'AUDITORIA_VER' },
  { to: '/empresa', rotulo: 'Empresa', icone: Settings, perm: 'EMPRESA_CONFIG' },
];

export function Layout() {
  const { me, pode, sair } = useAuth();
  const [aberto, setAberto] = useState(false); // menu no telemóvel
  const [recolhido, setRecolhido] = useState(false); // menu no computador
  const loc = useLocation();
  const ir = useNavigate();
  const [pesquisa, setPesquisa] = useState('');
  const [perfilAberto, setPerfilAberto] = useState(false);
  const caixaPerfil = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!perfilAberto) return;
    const fora = (e: MouseEvent) => !caixaPerfil.current?.contains(e.target as Node) && setPerfilAberto(false);
    document.addEventListener('mousedown', fora);
    return () => document.removeEventListener('mousedown', fora);
  }, [perfilAberto]);
  const admin = me?.utilizador.superAdmin && !me.empresa;
  const itens = admin ? [{ to: '/admin', rotulo: 'Empresas', icone: Building2 }] : ITENS.filter((i) => !i.perm || pode(i.perm));
  const nome = me?.utilizador.nome ?? '';
  const iniciais = nome
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((n) => n[0]!.toUpperCase())
    .join('');

  const nav = (
    <nav className="flex flex-1 flex-col overflow-y-auto p-2">
      <div className="px-2.5 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Menu</div>
      {itens.map((i) => (
        <NavLink
          key={i.to}
          to={i.to}
          end={i.to === '/'}
          onClick={() => setAberto(false)}
          className={({ isActive }) =>
            `flex h-8 items-center gap-2.5 rounded-sm px-2.5 text-sm transition-colors ${
              isActive ? 'bg-gray-200 font-semibold text-foreground shadow-xs' : 'text-foreground hover:bg-muted'
            }`
          }
        >
          <i.icone className="size-4.5" />
          {i.rotulo}
        </NavLink>
      ))}
    </nav>
  );

  const marca = (
    <div className="flex h-16 shrink-0 items-center gap-2.5 border-b px-4">
      <div className="grid size-9 shrink-0 place-items-center rounded-sm bg-primary text-sm font-bold text-primary-foreground">
        {admin ? <ShieldCheck className="size-5" /> : 'SG'}
      </div>
      <div className="min-w-0">
        <div className="truncate text-sm font-semibold text-foreground">{admin ? 'SGCD — Plataforma' : me?.empresa?.nome}</div>
        <div className="text-[11px] text-muted-foreground">Gestão de dívidas</div>
      </div>
    </div>
  );

  const botaoTopo = 'grid size-8 shrink-0 place-items-center rounded-sm border bg-card text-foreground shadow-xs transition-colors hover:bg-accent';

  return (
    <div className="flex h-full">
      {/* Barra lateral (computador) */}
      {!recolhido && (
        <aside className="hidden w-60 shrink-0 flex-col border-r bg-card lg:flex">
          {marca}
          {nav}
        </aside>
      )}

      {/* Menu móvel */}
      {aberto && (
        <div className="fixed inset-0 z-40 lg:hidden" onClick={() => setAberto(false)}>
          <div className="absolute inset-0 bg-black/50" />
          <aside className="absolute inset-y-0 left-0 flex w-64 flex-col bg-card" onClick={(e) => e.stopPropagation()}>
            {marca}
            {nav}
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Barra de topo */}
        <header className="flex h-16 shrink-0 items-center gap-3 border-b bg-card px-4 sm:gap-4">
          <button className={`${botaoTopo} lg:hidden`} onClick={() => setAberto(true)} aria-label="Abrir menu">
            <Menu className="size-4" />
          </button>
          <button className={`${botaoTopo} hidden lg:grid`} onClick={() => setRecolhido(!recolhido)} aria-label={recolhido ? 'Mostrar menu' : 'Esconder menu'}>
            <PanelLeft className="size-4" />
          </button>
          <div className="h-6 w-px bg-border" />
          {!admin && pode('CONSULTAR') && (
            <form
              className="relative w-full flex-1 md:w-40 md:flex-none lg:w-56 xl:w-64"
              onSubmit={(e) => {
                e.preventDefault();
                ir(`/devedores${pesquisa.trim() ? `?busca=${encodeURIComponent(pesquisa.trim())}` : ''}`);
              }}
            >
              <Search aria-hidden className="pointer-events-none absolute left-2 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <input
                value={pesquisa}
                onChange={(e) => setPesquisa(e.target.value)}
                placeholder="Pesquisar devedor"
                aria-label="Pesquisar devedor"
                className="h-8 w-full rounded-md border bg-muted/25 pl-8 pr-2 text-sm outline-none transition-colors placeholder:text-muted-foreground hover:bg-muted/50 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
              />
            </form>
          )}

          <div className="ml-auto flex items-center gap-1 sm:gap-2">
            {!admin && pode('CONSULTAR') && <Sino />}
            <div ref={caixaPerfil} className="relative">
              <button onClick={() => setPerfilAberto(!perfilAberto)} aria-label="Conta" className="grid size-8 place-items-center rounded-full bg-gray-200 text-xs font-semibold text-foreground transition-colors hover:bg-gray-300">
                {iniciais}
              </button>
              {perfilAberto && (
                <div className="absolute right-0 top-full z-50 mt-2 w-72 rounded-md border bg-popover p-1 shadow-md">
                  <div className="flex flex-col gap-1 px-2 py-1.5">
                    <p className="truncate text-sm font-medium leading-none">{nome}</p>
                    <p className="truncate text-xs leading-none text-muted-foreground">{me?.utilizador.email}</p>
                    <p className="truncate text-xs leading-none text-muted-foreground">{admin ? 'Super Administrador' : me?.utilizador.perfil}</p>
                  </div>
                  <div className="-mx-1 my-1 h-px bg-border" />
                  <NavLink to="/conta" onClick={() => setPerfilAberto(false)} className="flex items-center gap-2 rounded-sm px-2 py-1.5 text-sm hover:bg-accent">
                    <UserCog className="size-4" /> A minha conta
                  </NavLink>
                  <div className="-mx-1 my-1 h-px bg-border" />
                  <button onClick={sair} className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-sm hover:bg-accent">
                    <LogOut className="size-4" /> Terminar sessão
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>
        <main key={loc.pathname} className="flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-[1600px] px-4 py-6 lg:px-8">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
