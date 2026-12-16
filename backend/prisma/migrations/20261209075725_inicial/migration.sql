-- CreateEnum
CREATE TYPE "EstadoEmpresa" AS ENUM ('ACTIVA', 'SUSPENSA');

-- CreateEnum
CREATE TYPE "TipoGrupo" AS ENUM ('EMPRESA', 'ASSOCIACAO', 'MERCADO', 'FAMILIA', 'OUTRO');

-- CreateEnum
CREATE TYPE "TipoMulta" AS ENUM ('NENHUMA', 'PERCENTAGEM_PERIODO', 'VALOR_FIXO_UNICO', 'PERCENTAGEM_UNICA');

-- CreateEnum
CREATE TYPE "PeriodoMulta" AS ENUM ('DIA', 'SEMANA', 'MES');

-- CreateEnum
CREATE TYPE "EstadoEmprestimo" AS ENUM ('ACTIVA', 'PARCIALMENTE_PAGA', 'EM_ATRASO', 'RENEGOCIADA', 'LIQUIDADA', 'INCOBRAVEL', 'CANCELADA');

-- CreateEnum
CREATE TYPE "EstadoPagamento" AS ENUM ('REGISTADO', 'COM_COMPROVATIVO', 'VALIDADO', 'ANULADO');

-- CreateEnum
CREATE TYPE "GatilhoLembrete" AS ENUM ('ANTES_VENCIMENTO', 'NO_VENCIMENTO', 'ENTRADA_ATRASO');

-- CreateEnum
CREATE TYPE "EstadoNotificacao" AS ENUM ('ENVIADO', 'FALHADO', 'SIMULADO');

-- CreateTable
CREATE TABLE "Empresa" (
    "id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "nuit" TEXT,
    "email" TEXT,
    "telefone" TEXT,
    "endereco" TEXT,
    "moeda" TEXT NOT NULL DEFAULT 'MT',
    "taxaJuroPadrao" DECIMAL(7,4) NOT NULL DEFAULT 0,
    "tipoMultaPadrao" "TipoMulta" NOT NULL DEFAULT 'PERCENTAGEM_PERIODO',
    "periodoMultaPadrao" "PeriodoMulta" NOT NULL DEFAULT 'DIA',
    "valorMultaPadrao" DECIMAL(14,4) NOT NULL DEFAULT 0,
    "tectoMultaPct" DECIMAL(7,4),
    "diasTolerancia" INTEGER NOT NULL DEFAULT 0,
    "comprovativoObrigatorio" BOOLEAN NOT NULL DEFAULT false,
    "estado" "EstadoEmpresa" NOT NULL DEFAULT 'ACTIVA',
    "proximoRecibo" INTEGER NOT NULL DEFAULT 1,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Empresa_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Utilizador" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT,
    "perfilId" TEXT,
    "nome" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "telefone" TEXT,
    "senhaHash" TEXT NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "superAdmin" BOOLEAN NOT NULL DEFAULT false,
    "ultimoAcesso" TIMESTAMP(3),
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Utilizador_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Perfil" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "descricao" TEXT,
    "permissoes" TEXT[],
    "sistema" BOOLEAN NOT NULL DEFAULT false,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Perfil_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Grupo" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "tipo" "TipoGrupo" NOT NULL DEFAULT 'EMPRESA',
    "contacto" TEXT,
    "telefone" TEXT,
    "criadoPorId" TEXT NOT NULL,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Grupo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Devedor" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "grupoId" TEXT,
    "nomeCompleto" TEXT NOT NULL,
    "documentoIdentificacao" TEXT,
    "telefone" TEXT,
    "email" TEXT,
    "morada" TEXT,
    "observacoes" TEXT,
    "taxaJuroIndividual" DECIMAL(7,4),
    "lembretesActivos" BOOLEAN NOT NULL DEFAULT true,
    "criadoPorId" TEXT NOT NULL,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Devedor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Emprestimo" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "devedorId" TEXT NOT NULL,
    "capital" DECIMAL(14,2) NOT NULL,
    "taxaJuro" DECIMAL(7,4) NOT NULL,
    "juros" DECIMAL(14,2) NOT NULL,
    "dataEmprestimo" DATE NOT NULL,
    "dataDevolucao" DATE NOT NULL,
    "tipoMulta" "TipoMulta" NOT NULL,
    "periodoMulta" "PeriodoMulta" NOT NULL DEFAULT 'DIA',
    "valorMulta" DECIMAL(14,4) NOT NULL DEFAULT 0,
    "tectoMultaPct" DECIMAL(7,4),
    "diasTolerancia" INTEGER NOT NULL DEFAULT 0,
    "multaPerdoada" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "multaAcumulada" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "saldo" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "estado" "EstadoEmprestimo" NOT NULL DEFAULT 'ACTIVA',
    "lembretesActivos" BOOLEAN NOT NULL DEFAULT true,
    "observacoes" TEXT,
    "motivoEstado" TEXT,
    "criadoPorId" TEXT NOT NULL,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "anuladoPorId" TEXT,
    "anuladoEm" TIMESTAMP(3),

    CONSTRAINT "Emprestimo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Pagamento" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "emprestimoId" TEXT NOT NULL,
    "numeroRecibo" INTEGER NOT NULL,
    "valor" DECIMAL(14,2) NOT NULL,
    "dataPagamento" DATE NOT NULL,
    "meioPagamento" TEXT NOT NULL,
    "referencia" TEXT,
    "parteMulta" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "parteJuros" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "parteCapital" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "estado" "EstadoPagamento" NOT NULL DEFAULT 'REGISTADO',
    "registadoPorId" TEXT NOT NULL,
    "registadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "anuladoPorId" TEXT,
    "anuladoEm" TIMESTAMP(3),
    "motivoAnulacao" TEXT,

    CONSTRAINT "Pagamento_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Comprovativo" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "pagamentoId" TEXT NOT NULL,
    "ficheiro" TEXT NOT NULL,
    "nomeOriginal" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "tamanho" INTEGER NOT NULL,
    "carregadoPorId" TEXT NOT NULL,
    "carregadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Comprovativo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ModeloLembrete" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "gatilho" "GatilhoLembrete" NOT NULL DEFAULT 'ANTES_VENCIMENTO',
    "diasAntes" INTEGER NOT NULL DEFAULT 5,
    "horaEnvio" INTEGER NOT NULL DEFAULT 8,
    "assunto" TEXT NOT NULL,
    "corpo" TEXT NOT NULL,
    "copiaColaborador" BOOLEAN NOT NULL DEFAULT true,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ModeloLembrete_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notificacao" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "emprestimoId" TEXT NOT NULL,
    "modeloId" TEXT,
    "destinatario" TEXT NOT NULL,
    "assunto" TEXT NOT NULL,
    "estado" "EstadoNotificacao" NOT NULL,
    "erro" TEXT,
    "enviadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notificacao_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Auditoria" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT,
    "utilizadorId" TEXT,
    "accao" TEXT NOT NULL,
    "entidade" TEXT NOT NULL,
    "entidadeId" TEXT,
    "antes" JSONB,
    "depois" JSONB,
    "detalhe" TEXT,
    "dataHora" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Auditoria_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Utilizador_email_key" ON "Utilizador"("email");

-- CreateIndex
CREATE INDEX "Utilizador_empresaId_idx" ON "Utilizador"("empresaId");

-- CreateIndex
CREATE UNIQUE INDEX "Perfil_empresaId_nome_key" ON "Perfil"("empresaId", "nome");

-- CreateIndex
CREATE INDEX "Grupo_empresaId_idx" ON "Grupo"("empresaId");

-- CreateIndex
CREATE INDEX "Devedor_empresaId_idx" ON "Devedor"("empresaId");

-- CreateIndex
CREATE INDEX "Devedor_empresaId_documentoIdentificacao_idx" ON "Devedor"("empresaId", "documentoIdentificacao");

-- CreateIndex
CREATE INDEX "Emprestimo_empresaId_estado_idx" ON "Emprestimo"("empresaId", "estado");

-- CreateIndex
CREATE INDEX "Emprestimo_devedorId_idx" ON "Emprestimo"("devedorId");

-- CreateIndex
CREATE INDEX "Pagamento_empresaId_dataPagamento_idx" ON "Pagamento"("empresaId", "dataPagamento");

-- CreateIndex
CREATE INDEX "Pagamento_emprestimoId_idx" ON "Pagamento"("emprestimoId");

-- CreateIndex
CREATE UNIQUE INDEX "Pagamento_empresaId_numeroRecibo_key" ON "Pagamento"("empresaId", "numeroRecibo");

-- CreateIndex
CREATE INDEX "Comprovativo_pagamentoId_idx" ON "Comprovativo"("pagamentoId");

-- CreateIndex
CREATE INDEX "ModeloLembrete_empresaId_idx" ON "ModeloLembrete"("empresaId");

-- CreateIndex
CREATE INDEX "Notificacao_empresaId_enviadoEm_idx" ON "Notificacao"("empresaId", "enviadoEm");

-- CreateIndex
CREATE INDEX "Notificacao_emprestimoId_modeloId_idx" ON "Notificacao"("emprestimoId", "modeloId");

-- CreateIndex
CREATE INDEX "Auditoria_empresaId_dataHora_idx" ON "Auditoria"("empresaId", "dataHora");

-- AddForeignKey
ALTER TABLE "Utilizador" ADD CONSTRAINT "Utilizador_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Utilizador" ADD CONSTRAINT "Utilizador_perfilId_fkey" FOREIGN KEY ("perfilId") REFERENCES "Perfil"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Perfil" ADD CONSTRAINT "Perfil_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Grupo" ADD CONSTRAINT "Grupo_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Grupo" ADD CONSTRAINT "Grupo_criadoPorId_fkey" FOREIGN KEY ("criadoPorId") REFERENCES "Utilizador"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Devedor" ADD CONSTRAINT "Devedor_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Devedor" ADD CONSTRAINT "Devedor_grupoId_fkey" FOREIGN KEY ("grupoId") REFERENCES "Grupo"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Devedor" ADD CONSTRAINT "Devedor_criadoPorId_fkey" FOREIGN KEY ("criadoPorId") REFERENCES "Utilizador"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Emprestimo" ADD CONSTRAINT "Emprestimo_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Emprestimo" ADD CONSTRAINT "Emprestimo_devedorId_fkey" FOREIGN KEY ("devedorId") REFERENCES "Devedor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Emprestimo" ADD CONSTRAINT "Emprestimo_criadoPorId_fkey" FOREIGN KEY ("criadoPorId") REFERENCES "Utilizador"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Emprestimo" ADD CONSTRAINT "Emprestimo_anuladoPorId_fkey" FOREIGN KEY ("anuladoPorId") REFERENCES "Utilizador"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Pagamento" ADD CONSTRAINT "Pagamento_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Pagamento" ADD CONSTRAINT "Pagamento_emprestimoId_fkey" FOREIGN KEY ("emprestimoId") REFERENCES "Emprestimo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Pagamento" ADD CONSTRAINT "Pagamento_registadoPorId_fkey" FOREIGN KEY ("registadoPorId") REFERENCES "Utilizador"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Pagamento" ADD CONSTRAINT "Pagamento_anuladoPorId_fkey" FOREIGN KEY ("anuladoPorId") REFERENCES "Utilizador"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Comprovativo" ADD CONSTRAINT "Comprovativo_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Comprovativo" ADD CONSTRAINT "Comprovativo_pagamentoId_fkey" FOREIGN KEY ("pagamentoId") REFERENCES "Pagamento"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Comprovativo" ADD CONSTRAINT "Comprovativo_carregadoPorId_fkey" FOREIGN KEY ("carregadoPorId") REFERENCES "Utilizador"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ModeloLembrete" ADD CONSTRAINT "ModeloLembrete_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notificacao" ADD CONSTRAINT "Notificacao_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notificacao" ADD CONSTRAINT "Notificacao_emprestimoId_fkey" FOREIGN KEY ("emprestimoId") REFERENCES "Emprestimo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notificacao" ADD CONSTRAINT "Notificacao_modeloId_fkey" FOREIGN KEY ("modeloId") REFERENCES "ModeloLembrete"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Auditoria" ADD CONSTRAINT "Auditoria_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Auditoria" ADD CONSTRAINT "Auditoria_utilizadorId_fkey" FOREIGN KEY ("utilizadorId") REFERENCES "Utilizador"("id") ON DELETE SET NULL ON UPDATE CASCADE;
