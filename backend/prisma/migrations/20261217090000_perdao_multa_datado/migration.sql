-- Cada perdão de multa passa a ter data: só conta a partir desse dia e não mexe
-- na imputação dos pagamentos anteriores. "Emprestimo.multaPerdoada" fica como total.
CREATE TABLE "PerdaoMulta" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "emprestimoId" TEXT NOT NULL,
    "valor" DECIMAL(14,2) NOT NULL,
    "data" DATE NOT NULL,
    "justificacao" TEXT,
    "criadoPorId" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PerdaoMulta_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "PerdaoMulta_emprestimoId_idx" ON "PerdaoMulta"("emprestimoId");
ALTER TABLE "PerdaoMulta" ADD CONSTRAINT "PerdaoMulta_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PerdaoMulta" ADD CONSTRAINT "PerdaoMulta_emprestimoId_fkey" FOREIGN KEY ("emprestimoId") REFERENCES "Emprestimo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PerdaoMulta" ADD CONSTRAINT "PerdaoMulta_criadoPorId_fkey" FOREIGN KEY ("criadoPorId") REFERENCES "Utilizador"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Perdões já concedidos: a data e o valor de cada um estão no registo de auditoria.
INSERT INTO "PerdaoMulta" ("id", "empresaId", "emprestimoId", "valor", "data", "justificacao", "criadoPorId", "criadoEm")
SELECT 'pm_' || a."id", e."empresaId", e."id",
       (a."depois"->>'multaPerdoada')::numeric - COALESCE((a."antes"->>'multaPerdoada')::numeric, 0),
       (a."dataHora" AT TIME ZONE 'UTC' AT TIME ZONE 'Africa/Maputo')::date,
       a."detalhe", a."utilizadorId", a."dataHora"
FROM "Auditoria" a
JOIN "Emprestimo" e ON e."id" = a."entidadeId"
WHERE a."accao" = 'PERDOAR_MULTA' AND a."entidade" = 'Emprestimo'
  AND (a."depois"->>'multaPerdoada')::numeric - COALESCE((a."antes"->>'multaPerdoada')::numeric, 0) > 0;

-- Se algum total não bater certo com a auditoria, a diferença entra com a data de hoje.
INSERT INTO "PerdaoMulta" ("id", "empresaId", "emprestimoId", "valor", "data", "justificacao", "criadoPorId")
SELECT 'pm_dif_' || e."id", e."empresaId", e."id", e."multaPerdoada" - COALESCE(s.total, 0), CURRENT_DATE, 'Acerto da migração', NULL
FROM "Emprestimo" e
LEFT JOIN (SELECT "emprestimoId", SUM("valor") AS total FROM "PerdaoMulta" GROUP BY "emprestimoId") s ON s."emprestimoId" = e."id"
WHERE e."multaPerdoada" - COALESCE(s.total, 0) > 0;
