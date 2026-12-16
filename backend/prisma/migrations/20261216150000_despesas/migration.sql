-- Despesas da empresa (renda, salários, transporte…). Líquido = rendimento − despesas.
CREATE TABLE "Despesa" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "descricao" TEXT NOT NULL,
    "categoria" TEXT,
    "valor" DECIMAL(14,2) NOT NULL,
    "data" DATE NOT NULL,
    "criadoPorId" TEXT NOT NULL,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Despesa_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "Despesa_empresaId_data_idx" ON "Despesa"("empresaId", "data");
ALTER TABLE "Despesa" ADD CONSTRAINT "Despesa_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Despesa" ADD CONSTRAINT "Despesa_criadoPorId_fkey" FOREIGN KEY ("criadoPorId") REFERENCES "Utilizador"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- O perfil Proprietário (de sistema) tem acesso total: recebe a nova permissão.
UPDATE "Perfil" SET "permissoes" = array_append("permissoes", 'DESPESAS_GERIR')
WHERE "sistema" = true AND NOT ('DESPESAS_GERIR' = ANY("permissoes"));
