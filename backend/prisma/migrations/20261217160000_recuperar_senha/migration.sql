-- Pedido de nova palavra-passe por email: guarda-se só o resumo do código e até quando vale.
ALTER TABLE "Utilizador" ADD COLUMN "recuperacaoHash" TEXT;
ALTER TABLE "Utilizador" ADD COLUMN "recuperacaoAte" TIMESTAMP(3);
