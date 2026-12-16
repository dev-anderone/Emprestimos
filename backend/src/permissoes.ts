/** Catálogo de permissões e perfis padrão (secção 3.2 da documentação). */

export const PERMISSOES = {
  EMPRESA_CONFIG: 'Alterar dados e condições padrão da empresa',
  UTILIZADORES_GERIR: 'Adicionar colaboradores e definir permissões',
  GRUPOS_GERIR: 'Criar e editar grupos',
  DEVEDORES_GERIR: 'Registar e editar devedores',
  EMPRESTIMOS_CRIAR: 'Registar empréstimos',
  TAXA_INDIVIDUAL: 'Definir taxa de juro individual e ajustar condições do empréstimo',
  PAGAMENTOS_REGISTAR: 'Registar pagamentos',
  COMPROVATIVOS_CARREGAR: 'Carregar comprovativos',
  MULTA_PERDOAR: 'Perdoar multa ou renegociar dívida',
  REGISTOS_ANULAR: 'Anular empréstimo ou pagamento / marcar incobrável',
  CONSULTAR: 'Consultar dívidas e relatórios',
  PDF_DESCARREGAR: 'Descarregar PDF (histórico e lista de devedores)',
  ANALISE_VER: 'Consultar análise e facturação',
  LEMBRETES_CONFIG: 'Configurar lembretes por email',
  AUDITORIA_VER: 'Consultar registo de auditoria',
  DESPESAS_GERIR: 'Registar e apagar despesas da empresa',
} as const;

export type Permissao = keyof typeof PERMISSOES;
export const TODAS: Permissao[] = Object.keys(PERMISSOES) as Permissao[];

export const PERFIS_PADRAO: { nome: string; descricao: string; sistema: boolean; permissoes: Permissao[] }[] = [
  {
    nome: 'Proprietário',
    descricao: 'Dono da empresa. Acesso total.',
    sistema: true,
    permissoes: TODAS,
  },
  {
    nome: 'Gestor',
    descricao: 'Colaborador de confiança: gere grupos, taxas individuais e renegociações.',
    sistema: false,
    permissoes: [
      'GRUPOS_GERIR',
      'DEVEDORES_GERIR',
      'EMPRESTIMOS_CRIAR',
      'TAXA_INDIVIDUAL',
      'PAGAMENTOS_REGISTAR',
      'MULTA_PERDOAR',
      'CONSULTAR',
      'PDF_DESCARREGAR',
    ],
  },
  {
    nome: 'Colaborador',
    descricao: 'Regista devedores, empréstimos e pagamentos.',
    sistema: false,
    permissoes: ['DEVEDORES_GERIR', 'EMPRESTIMOS_CRIAR', 'PAGAMENTOS_REGISTAR', 'CONSULTAR', 'PDF_DESCARREGAR'],
  },
  {
    nome: 'Leitor',
    descricao: 'Apenas consulta (sócios, contabilistas).',
    sistema: false,
    permissoes: ['CONSULTAR', 'PDF_DESCARREGAR'],
  },
];

export const MODELO_LEMBRETE_PADRAO = {
  nome: 'Lembrete 5 dias antes',
  gatilho: 'ANTES_VENCIMENTO' as const,
  diasAntes: 5,
  horaEnvio: 8,
  assunto: 'Lembrete de pagamento — {empresa}',
  corpo:
    'Caro(a) {nome_devedor},\n\n' +
    'Lembramos que o seu pagamento de {valor_a_pagar} vence em {data_devolucao} (faltam {dias_restantes} dias).\n\n' +
    'Se já efectuou o pagamento, por favor ignore esta mensagem.\n\n' +
    'Com os melhores cumprimentos,\n{empresa}',
};
