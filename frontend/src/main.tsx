import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode, Suspense } from 'react';
import { preguica } from './preguica';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './auth';
import './index.css';
import { Layout } from './Layout';
import { Carregando } from './ui';
import Admin from './paginas/Admin';
import Alertas from './paginas/Alertas';
const Analise = preguica(() => import('./paginas/Analise'));
import Auditoria from './paginas/Auditoria';
import Conta from './paginas/Conta';
import Devedor from './paginas/Devedor';
import Despesas from './paginas/Despesas';
import Devedores from './paginas/Devedores';
import Emprestimo from './paginas/Emprestimo';
import Emprestimos from './paginas/Emprestimos';
import EmpresaConfig from './paginas/EmpresaConfig';
import Equipa from './paginas/Equipa';
import Grupos from './paginas/Grupos';
import Lembretes from './paginas/Lembretes';
import Login from './paginas/Login';
import NovoEmprestimo from './paginas/NovoEmprestimo';
import Painel from './paginas/Painel';
import Relatorios from './paginas/Relatorios';

const qc = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false, staleTime: 15_000 } },
});

function Rotas() {
  const { me, carregando } = useAuth();
  if (carregando) return <Carregando />;
  if (!me) return <Login />;
  if (me.utilizador.superAdmin && !me.empresa) {
    return (
      <Routes>
        <Route element={<Layout />}>
          <Route path="/admin" element={<Admin />} />
          <Route path="/conta" element={<Conta />} />
          <Route path="*" element={<Navigate to="/admin" replace />} />
        </Route>
      </Routes>
    );
  }
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<Painel />} />
        <Route path="/devedores" element={<Devedores />} />
        <Route path="/devedores/:id" element={<Devedor />} />
        <Route path="/grupos" element={<Grupos />} />
        <Route path="/despesas" element={<Despesas />} />
        <Route path="/emprestimos" element={<Emprestimos />} />
        <Route path="/emprestimos/novo" element={<NovoEmprestimo />} />
        <Route path="/emprestimos/:id" element={<Emprestimo />} />
        <Route path="/alertas" element={<Alertas />} />
        <Route path="/analise" element={<Suspense fallback={<Carregando />}><Analise /></Suspense>} />
        <Route path="/relatorios" element={<Relatorios />} />
        <Route path="/lembretes" element={<Lembretes />} />
        <Route path="/equipa" element={<Equipa />} />
        <Route path="/auditoria" element={<Auditoria />} />
        <Route path="/empresa" element={<EmpresaConfig />} />
        <Route path="/conta" element={<Conta />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={qc}>
      <AuthProvider>
        <BrowserRouter>
          <Rotas />
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  </StrictMode>,
);
