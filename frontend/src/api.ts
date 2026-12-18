export class ApiError extends Error {
  constructor(public status: number, message: string, public data: Record<string, unknown> = {}) {
    super(message);
  }
}

async function req<T>(method: string, url: string, body?: unknown): Promise<T> {
  const init: RequestInit = { method, credentials: 'same-origin', headers: {} };
  if (body instanceof FormData) init.body = body;
  else if (body !== undefined) {
    init.body = JSON.stringify(body);
    (init.headers as Record<string, string>)['Content-Type'] = 'application/json';
  }
  const res = await fetch(`/api${url}`, init);
  const data = res.headers.get('content-type')?.includes('json') ? await res.json() : null;
  if (!res.ok) {
    if (res.status === 401 && !url.startsWith('/auth/')) window.dispatchEvent(new Event('sgcd:sessao-expirada'));
    throw new ApiError(res.status, data?.erro ?? `Erro ${res.status}`, data ?? {});
  }
  return data as T;
}

export const api = {
  get: <T>(url: string) => req<T>('GET', url),
  post: <T>(url: string, body?: unknown) => req<T>('POST', url, body ?? {}),
  put: <T>(url: string, body: unknown) => req<T>('PUT', url, body),
  patch: <T>(url: string, body: unknown) => req<T>('PATCH', url, body),
  del: <T>(url: string) => req<T>('DELETE', url),
};

/** Monta query string ignorando valores vazios. */
export function qs(params: Record<string, string | number | undefined | null>) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : '';
}

// ---------- Tipos ----------

export type Estado = 'ACTIVA' | 'PARCIALMENTE_PAGA' | 'EM_ATRASO' | 'RENEGOCIADA' | 'LIQUIDADA' | 'INCOBRAVEL' | 'CANCELADA';
export type TipoMulta = 'NENHUMA' | 'PERCENTAGEM_PERIODO' | 'VALOR_FIXO_UNICO' | 'PERCENTAGEM_UNICA' | 'PERCENTAGEM_MES_DIARIA';
export type PeriodoMulta = 'DIA' | 'SEMANA' | 'MES';
export type BaseMulta = 'CAPITAL_INICIAL' | 'CAPITAL_EM_DIVIDA';

export interface Me {
  utilizador: { id: string; nome: string; email: string; superAdmin: boolean; perfil: string | null };
  permissoes: string[];
  empresa: { id: string; nome: string; moeda: string } | null;
}

export interface Emprestimo {
  id: string;
  devedorId: string;
  devedor?: { id: string; nomeCompleto: string; telefone: string | null; email: string | null; grupo: { id: string; nome: string } | null };
  capital: number;
  taxaJuro: number;
  juros: number;
  totalNoPrazo: number;
  dataEmprestimo: string;
  dataDevolucao: string;
  diasAtraso: number;
  multa: number;
  multaPerdoada: number;
  totalDivida: number;
  pago: number;
  pagoMulta: number;
  pagoJuros: number;
  pagoCapital: number;
  saldo: number;
  estado: Estado;
  liquidadoEm: string | null;
  regraMulta: { tipo: TipoMulta; periodo: PeriodoMulta; valor: number; tectoPct: number | null; diasTolerancia: number; base: BaseMulta };
  lembretesActivos: boolean;
  observacoes: string | null;
  motivoEstado: string | null;
  criadoPor: string | null;
  criadoEm: string;
  diasRestantes?: number;
}

export interface Pagamento {
  id: string;
  numeroRecibo: number;
  valor: number;
  dataPagamento: string;
  meioPagamento: string;
  referencia: string | null;
  parteMulta: number;
  parteJuros: number;
  parteCapital: number;
  estado: 'REGISTADO' | 'COM_COMPROVATIVO' | 'VALIDADO' | 'ANULADO';
  registadoPor: string;
  registadoEm: string;
  anuladoPor: string | null;
  anuladoEm: string | null;
  motivoAnulacao: string | null;
  comprovativos: { id: string; nomeOriginal: string; tipo: string; carregadoEm: string; carregadoPor: string }[];
}

export interface EmprestimoDetalhe extends Emprestimo {
  anuladoPor: string | null;
  anuladoEm: string | null;
  pagamentos: Pagamento[];
  /** Comprovativos do próprio empréstimo (prova da entrega do dinheiro). */
  comprovativos: { id: string; nomeOriginal: string; tipo: string; carregadoEm: string; carregadoPor: string }[];
  notificacoes: { id: string; destinatario: string; assunto: string; estado: string; erro: string | null; enviadoEm: string }[];
}

export interface Grupo {
  id: string;
  nome: string;
  tipo: 'EMPRESA' | 'ASSOCIACAO' | 'MERCADO' | 'FAMILIA' | 'OUTRO';
  contacto: string | null;
  telefone: string | null;
  criadoPor: string;
  devedores: number;
  totalEmprestado: number;
  saldo: number;
  emAtraso: number;
}

export interface DevedorLinha {
  id: string;
  nomeCompleto: string;
  documentoIdentificacao: string | null;
  telefone: string | null;
  email: string | null;
  grupo: { id: string; nome: string } | null;
  criadoPor: string;
  criadoEm: string;
  emprestimosAbertos: number;
  deviaPagar: number;
  multas: number;
  pago: number;
  saldo: number;
  emAtraso: boolean;
  maxDiasAtraso: number;
}

export interface DevedorFicha {
  id: string;
  nomeCompleto: string;
  documentoIdentificacao: string | null;
  telefone: string | null;
  email: string | null;
  morada: string | null;
  observacoes: string | null;
  grupoId: string | null;
  grupo: { id: string; nome: string } | null;
  taxaJuroIndividual: number | null;
  lembretesActivos: boolean;
  criadoPor: string;
  criadoEm: string;
  emprestimos: Emprestimo[];
  totais: { emprestado: number; juros: number; multas: number; pago: number; saldo: number };
}

export interface Empresa {
  id: string;
  nome: string;
  nuit: string | null;
  email: string | null;
  telefone: string | null;
  endereco: string | null;
  moeda: string;
  taxaJuroPadrao: number;
  tipoMultaPadrao: TipoMulta;
  periodoMultaPadrao: PeriodoMulta;
  valorMultaPadrao: number;
  tectoMultaPct: number | null;
  diasTolerancia: number;
  comprovativoObrigatorio: boolean;
  /** Dinheiro que a empresa tem para emprestar. */
  capitalSocial: number;
  capitalEmCirculacao: number;
  capitalDisponivel: number;
}
