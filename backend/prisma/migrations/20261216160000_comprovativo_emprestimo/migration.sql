-- Um comprovativo passa a poder pertencer ao empréstimo (prova da entrega do dinheiro)
-- em vez de a um pagamento.
ALTER TABLE "Comprovativo" ALTER COLUMN "pagamentoId" DROP NOT NULL;
ALTER TABLE "Comprovativo" ADD COLUMN "emprestimoId" TEXT;
CREATE INDEX "Comprovativo_emprestimoId_idx" ON "Comprovativo"("emprestimoId");
ALTER TABLE "Comprovativo" ADD CONSTRAINT "Comprovativo_emprestimoId_fkey" FOREIGN KEY ("emprestimoId") REFERENCES "Emprestimo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
