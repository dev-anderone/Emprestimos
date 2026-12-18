-- Base da multa por empréstimo: sobre o valor emprestado (como até aqui) ou só sobre o capital que falta devolver.
CREATE TYPE "BaseMulta" AS ENUM ('CAPITAL_INICIAL', 'CAPITAL_EM_DIVIDA');
ALTER TABLE "Emprestimo" ADD COLUMN "baseMulta" "BaseMulta" NOT NULL DEFAULT 'CAPITAL_INICIAL';
