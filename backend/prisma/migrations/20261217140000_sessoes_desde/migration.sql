-- Sessões abertas antes deste instante deixam de valer (mudança de senha, redefinição, terminar sessão).
ALTER TABLE "Utilizador" ADD COLUMN "sessoesDesde" TIMESTAMP(3);
