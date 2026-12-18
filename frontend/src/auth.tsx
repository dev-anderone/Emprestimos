import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, useContext, useEffect, type ReactNode } from 'react';
import { api, type Me } from './api';
import { definirMoeda } from './fmt';

interface AuthCtx {
  me: Me | null;
  carregando: boolean;
  pode: (p: string) => boolean;
  sair: () => Promise<void>;
  recarregar: () => Promise<unknown>;
}

const Ctx = createContext<AuthCtx>(null!);

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ['me'],
    queryFn: () => api.get<Me>('/auth/me').catch(() => null),
    staleTime: 5 * 60_000,
  });
  const me = q.data ?? null;
  if (me?.empresa) definirMoeda(me.empresa.moeda);

  useEffect(() => {
    const f = () => {
      // Nada do utilizador anterior fica em memória para quem entrar a seguir.
      qc.clear();
      qc.setQueryData(['me'], null);
    };
    window.addEventListener('sgcd:sessao-expirada', f);
    return () => window.removeEventListener('sgcd:sessao-expirada', f);
  }, [qc]);

  const valor: AuthCtx = {
    me,
    carregando: q.isLoading,
    pode: (p) => !!me?.permissoes.includes(p),
    sair: async () => {
      await api.post('/auth/logout');
      qc.clear();
      qc.setQueryData(['me'], null);
    },
    recarregar: () => q.refetch(),
  };
  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>;
}

export const useAuth = () => useContext(Ctx);
