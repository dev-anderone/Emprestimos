import cron from 'node-cron';
import { config } from './config.js';
import { prisma } from './db.js';
import { actualizarAtrasos, processarLembretes } from './servicos/lembretes.js';

/** Processamento automático (actor «Tempo» — secção 9.3). */
export function iniciarTarefas() {
  // Actualiza atrasos e multas logo após a meia-noite.
  cron.schedule('10 0 * * *', () => void correr('atrasos', actualizarAtrasos), { timezone: config.tz });
  // Lembretes: verifica de hora a hora (cada modelo tem a sua hora de envio).
  cron.schedule('5 * * * *', () => void correr('lembretes', (id) => processarLembretes(id)), { timezone: config.tz });
  // Ao arrancar, garante que os estados estão actualizados.
  void correr('atrasos', actualizarAtrasos);
}

async function correr(nome: string, fn: (empresaId: string) => Promise<unknown>) {
  const empresas = await prisma.empresa.findMany({ where: { estado: 'ACTIVA' }, select: { id: true, nome: true } });
  for (const e of empresas) {
    try {
      await fn(e.id);
    } catch (err) {
      console.error(`[tarefa ${nome}] empresa ${e.nome}:`, err);
    }
  }
}
