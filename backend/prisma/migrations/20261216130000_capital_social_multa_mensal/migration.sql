-- Multa "% ao mês, cobrada por dia de atraso" (ex.: 30% ao mês = 1% por dia).
ALTER TYPE "TipoMulta" ADD VALUE 'PERCENTAGEM_MES_DIARIA';

-- Capital social da empresa: o dinheiro que tem para emprestar.
ALTER TABLE "Empresa" ADD COLUMN "capitalSocial" DECIMAL(14,2) NOT NULL DEFAULT 0;

-- Empresas que já emprestavam: começam com o que já emprestaram, para o
-- disponível não ficar negativo (fica igual ao capital já recuperado).
UPDATE "Empresa" e
SET "capitalSocial" = COALESCE((SELECT SUM(capital) FROM "Emprestimo" WHERE "empresaId" = e.id AND estado <> 'CANCELADA'), 0);
