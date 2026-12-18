import 'dotenv/config';
import path from 'node:path';

function req(name: string, fallback?: string): string {
  const v = process.env[name] ?? fallback;
  if (v === undefined || v === '') throw new Error(`Variável de ambiente em falta: ${name}`);
  return v;
}

export const config = {
  port: Number(process.env.PORT ?? 3000),
  jwtSecret: req('JWT_SECRET', process.env.NODE_ENV === 'production' ? undefined : 'dev-secret'),
  tz: process.env.TZ_NEGOCIO ?? 'Africa/Maputo',
  uploadDir: path.resolve(process.env.UPLOAD_DIR ?? './uploads'),
  appUrl: process.env.APP_URL ?? 'http://localhost:5173',
  isProd: process.env.NODE_ENV === 'production',
  /** Cookie só por HTTPS. Em produção é obrigatório, salvo COOKIE_SECURE=0 (só para testes sem HTTPS). */
  cookieSecure: process.env.NODE_ENV === 'production' && process.env.COOKIE_SECURE !== '0',
  sessionHours: Number(process.env.SESSION_HOURS ?? 12),
  smtp: {
    host: process.env.SMTP_HOST ?? '',
    port: Number(process.env.SMTP_PORT ?? 587),
    user: process.env.SMTP_USER ?? '',
    pass: process.env.SMTP_PASS ?? '',
    from: process.env.SMTP_FROM ?? 'SGCD <no-reply@sgcd.local>',
  },
  maxUploadBytes: 5 * 1024 * 1024,
};

if (config.isProd && /:\/\/sgcd:sgcd@/.test(process.env.DATABASE_URL ?? '')) {
  console.warn('AVISO: a base de dados está com a senha de exemplo (sgcd). Defina POSTGRES_PASSWORD no ambiente do docker compose.');
}
