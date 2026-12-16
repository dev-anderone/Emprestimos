/**
 * Cria o Super Administrador e, opcionalmente (SEED_DEMO=1), uma empresa de
 * demonstração com devedores e empréstimos.
 */
import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';
import { calcularJuros, paraCents, somarDias, deCents } from '../src/calc.js';
import { criarEmpresa } from '../src/servicos/empresas.js';
import { recalcularEPersistir } from '../src/servicos/emprestimos.js';
import { hoje, dDate } from '../src/util.js';

const prisma = new PrismaClient();

async function main() {
  const email = (process.env.SEED_ADMIN_EMAIL ?? 'admin@sgcd.local').toLowerCase();
  const senha = process.env.SEED_ADMIN_PASSWORD ?? 'admin123';
  const existe = await prisma.utilizador.findUnique({ where: { email } });
  if (!existe && process.env.NODE_ENV === 'production' && (senha === 'admin123' || senha.length < 10)) {
    throw new Error('Em produção defina SEED_ADMIN_PASSWORD com pelo menos 10 caracteres (não use admin123).');
  }
  if (!existe) {
    await prisma.utilizador.create({ data: { nome: 'Super Administrador', email, senhaHash: await bcrypt.hash(senha, 10), superAdmin: true } });
    console.log(`Super Administrador criado: ${email}`);
  } else console.log(`Super Administrador já existe: ${email}`);

  if (process.env.SEED_DEMO !== '1') return;
  if (await prisma.empresa.findFirst({ where: { nome: 'Crédito Demo, Lda' } })) {
    console.log('Empresa demo já existe.');
    return;
  }

  const { empresa, dono } = await prisma.$transaction((tx) =>
    criarEmpresa(tx, {
      nome: 'Crédito Demo, Lda',
      nuit: '400000000',
      telefone: '+258 84 000 0000',
      email: 'geral@credito-demo.co.mz',
      endereco: 'Beira, Moçambique',
      taxaJuroPadrao: 20,
      proprietario: { nome: 'Proprietário Demo', email: 'dono@demo.co.mz', senha: 'demo12345' },
    }),
  );
  const perfis = await prisma.perfil.findMany({ where: { empresaId: empresa.id } });
  const colab = await prisma.utilizador.create({
    data: {
      empresaId: empresa.id,
      perfilId: perfis.find((p) => p.nome === 'Colaborador')!.id,
      nome: 'Colaborador Demo',
      email: 'colab@demo.co.mz',
      senhaHash: await bcrypt.hash('demo12345', 10),
    },
  });
  const grupo = await prisma.grupo.create({
    data: { empresaId: empresa.id, nome: 'Trabalhadores da Fábrica X', tipo: 'EMPRESA', contacto: 'RH — Sra. Maria', criadoPorId: dono.id },
  });
  const h = hoje();
  const nomes = ['Ana Machava', 'Bento Cossa', 'Carla Nhantumbo', 'Dércio Langa', 'Ermelinda Sitoe', 'Fernando Muianga', 'Graça Tembe', 'Hélio Chissano'];
  let recibo = 1;
  for (const [i, nome] of nomes.entries()) {
    const dev = await prisma.devedor.create({
      data: {
        empresaId: empresa.id,
        grupoId: i % 2 === 0 ? grupo.id : null,
        nomeCompleto: nome,
        documentoIdentificacao: `1101000${i}${i}${i}B`,
        telefone: `+258 84 12${i} 45${i}${i}`,
        email: i % 3 === 0 ? null : `${nome.split(' ')[0].toLowerCase()}@exemplo.co.mz`,
        criadoPorId: i % 2 ? colab.id : dono.id,
        criadoEm: dDate(somarDias(h, -200 + i * 20)),
      },
    });
    // Vários empréstimos ao longo dos últimos meses
    for (let k = 0; k < 3; k++) {
      const inicio = somarDias(h, -180 + i * 15 + k * 45);
      if (inicio > h) continue;
      const capital = paraCents(5000 + i * 2500 + k * 1000);
      const devolucao = somarDias(inicio, 30);
      const e = await prisma.emprestimo.create({
        data: {
          empresaId: empresa.id,
          devedorId: dev.id,
          capital: deCents(capital),
          taxaJuro: 20,
          juros: deCents(calcularJuros(capital, 20)),
          dataEmprestimo: dDate(inicio),
          dataDevolucao: dDate(devolucao),
          tipoMulta: 'PERCENTAGEM_PERIODO',
          periodoMulta: 'DIA',
          valorMulta: 1,
          tectoMultaPct: 30,
          criadoPorId: k % 2 ? colab.id : dono.id,
          criadoEm: dDate(inicio),
        },
      });
      // Padrões de pagamento variados
      const total = capital + calcularJuros(capital, 20);
      const padrao = (i + k) % 4;
      const pagar = async (valor: number, data: string) => {
        if (data > h) return;
        await prisma.pagamento.create({
          data: {
            empresaId: empresa.id,
            emprestimoId: e.id,
            numeroRecibo: recibo++,
            valor: deCents(valor),
            dataPagamento: dDate(data),
            meioPagamento: ['M-Pesa', 'Numerário', 'e-Mola', 'Transferência'][(i + k) % 4],
            registadoPorId: dono.id,
          },
        });
      };
      if (padrao === 0) await pagar(total, somarDias(devolucao, -2));
      if (padrao === 1) await pagar(Math.round(total / 2), somarDias(inicio, 15));
      if (padrao === 2) {
        await pagar(Math.round(total / 3), somarDias(inicio, 10));
        await pagar(Math.round(total / 3), somarDias(inicio, 25));
      }
      await recalcularEPersistir(prisma, empresa.id, e.id);
    }
  }
  await prisma.empresa.update({ where: { id: empresa.id }, data: { proximoRecibo: recibo } });
  console.log('Empresa demo criada: dono@demo.co.mz / demo12345 (colaborador: colab@demo.co.mz / demo12345)');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
