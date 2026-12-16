import bcrypt from 'bcryptjs';
import { Prisma } from '@prisma/client';
import { MODELO_LEMBRETE_PADRAO, PERFIS_PADRAO } from '../permissoes.js';

export interface NovaEmpresa {
  nome: string;
  nuit?: string | null;
  email?: string | null;
  telefone?: string | null;
  endereco?: string | null;
  moeda?: string;
  taxaJuroPadrao?: number;
  proprietario: { nome: string; email: string; senha: string; telefone?: string | null };
}

/** Cria a empresa, os perfis padrão, o proprietário e o modelo de lembrete padrão. */
export async function criarEmpresa(tx: Prisma.TransactionClient, d: NovaEmpresa) {
  const empresa = await tx.empresa.create({
    data: {
      nome: d.nome,
      nuit: d.nuit ?? null,
      email: d.email ?? null,
      telefone: d.telefone ?? null,
      endereco: d.endereco ?? null,
      moeda: d.moeda ?? 'MT',
      taxaJuroPadrao: d.taxaJuroPadrao ?? 20,
      // Multa padrão: 30% ao mês sobre o capital, cobrada por dia de atraso (1% por dia).
      tipoMultaPadrao: 'PERCENTAGEM_MES_DIARIA',
      periodoMultaPadrao: 'DIA',
      valorMultaPadrao: 30,
    },
  });
  let perfilProprietario = '';
  for (const p of PERFIS_PADRAO) {
    const criado = await tx.perfil.create({ data: { ...p, empresaId: empresa.id } });
    if (p.sistema) perfilProprietario = criado.id;
  }
  const dono = await tx.utilizador.create({
    data: {
      empresaId: empresa.id,
      perfilId: perfilProprietario,
      nome: d.proprietario.nome,
      email: d.proprietario.email.toLowerCase().trim(),
      telefone: d.proprietario.telefone ?? null,
      senhaHash: await bcrypt.hash(d.proprietario.senha, 10),
    },
  });
  await tx.modeloLembrete.create({ data: { ...MODELO_LEMBRETE_PADRAO, empresaId: empresa.id } });
  return { empresa, dono };
}
