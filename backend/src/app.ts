import fs from 'node:fs';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import express from 'express';
import { z } from 'zod';
import { autenticar, exigirEmpresa } from './auth.js';
import { adminRouter } from './rotas/admin.js';
import { analiseRouter } from './rotas/analise.js';
import { authRouter } from './rotas/auth.js';
import { despesasRouter } from './rotas/despesas.js';
import { devedoresRouter } from './rotas/devedores.js';
import { emprestimosRouter } from './rotas/emprestimos.js';
import { empresaRouter } from './rotas/empresa.js';
import { lembretesRouter } from './rotas/lembretes.js';
import { relatoriosRouter } from './rotas/relatorios.js';
import { config } from './config.js';
import { errorHandler } from './util.js';

// Mensagens de validação em português.
z.config(z.locales.pt());

export function criarApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());
  app.use((_req, res, next) => {
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (config.cookieSecure) res.setHeader('Strict-Transport-Security', 'max-age=15552000');
    next();
  });

  const api = express.Router();
  api.get('/saude', (_req, res) => res.json({ ok: true }));
  api.use('/auth', authRouter);
  api.use('/admin', autenticar, adminRouter);
  // Todas as rotas de negócio exigem sessão e empresa; o empresaId vem SEMPRE da sessão.
  api.use(autenticar, exigirEmpresa, empresaRouter, devedoresRouter, emprestimosRouter, analiseRouter, relatoriosRouter, lembretesRouter, despesasRouter);
  app.use('/api', api);
  app.use('/api', (_req, res) => res.status(404).json({ erro: 'Rota não encontrada.' }));

  // Em produção, a API serve também o frontend compilado.
  const web = path.resolve(process.env.WEB_DIR ?? '../frontend/dist');
  if (fs.existsSync(web)) {
    app.use(express.static(web, { index: false, maxAge: '1h' }));
    app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(path.join(web, 'index.html')));
  }

  app.use(errorHandler);
  return app;
}
