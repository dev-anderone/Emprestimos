# SGCD — Sistema de Gestão de Crédito e Devedores

Fase 1 inclui:
- várias empresas (multi-empresa), utilizadores e perfis
- grupos e devedores
- empréstimos com juros e multas calculados automaticamente
- pagamentos com comprovativos e recibos
- análise de facturação
- alertas e lembretes por email
- relatórios em PDF e Excel
- auditoria

- `backend/`: API em Node + Express + Prisma (PostgreSQL)
- `frontend/`: React + Vite + Tailwind
- Em produção corre **um só contentor**: a API serve também o frontend. Ao lado corre a base de dados.

## Desenvolvimento (no seu computador)

Precisa de Node 22 ou mais recente e de Docker.

```bash
docker compose up -d db                 # só a base de dados (porta 55432)

cd backend
cp .env.example .env
npm install
npm run db:deploy                       # cria as tabelas
SEED_DEMO=1 npm run db:seed             # super admin + empresa de demonstração
npm run dev                             # API em http://localhost:3000

cd ../frontend
npm install
npm run dev                             # abra http://localhost:5173
```

Contas de demonstração:

| Conta | Email | Senha |
|---|---|---|
| Super admin | admin@sgcd.local | admin123 |
| Proprietário | dono@demo.co.mz | demo12345 |
| Colaborador | colab@demo.co.mz | demo12345 |

Testes do motor de cálculo: `cd backend && npm test`.

**Para poupar memória**, desligue o que não está a usar:
- `docker compose stop` desliga a base de dados.
- Feche os terminais do `npm run dev`.
- Em alternativa, use só a versão compilada: `cd frontend && npm run build`, depois `cd backend && npm run build && npm start`. A API serve o frontend em http://localhost:3000, num só processo.

## Alojamento (produção)

Precisa de um servidor Linux com Docker (VPS de 1–2 GB de RAM chega) e de um domínio.

1. Copie o projecto para o servidor e crie a configuração:
   ```bash
   cp .env.production.example .env.production
   nano .env.production
   ```
   Preencha `JWT_SECRET`, `POSTGRES_PASSWORD`, `SEED_ADMIN_EMAIL`/`SEED_ADMIN_PASSWORD` e o SMTP.
2. Arranque:
   ```bash
   docker compose --env-file .env.production --profile prod up -d --build
   ```
   No arranque, o contentor aplica as migrações e cria o Super Administrador.
3. **HTTPS é obrigatório.** O cookie de sessão só funciona em HTTPS. A forma mais simples é o [Caddy](https://caddyserver.com) à frente, que obtém o certificado sozinho. O `Caddyfile` fica assim:
   ```
   sgcd.suaempresa.co.mz {
       reverse_proxy localhost:3000
   }
   ```
   Para um teste rápido sem HTTPS, ponha `COOKIE_SECURE=0` em `.env.production`. Não o deixe assim.
4. Entre com o Super Administrador e crie as empresas em **Empresas**. Cada empresa recebe o seu Proprietário, que depois cria a equipa.

Para actualizar: `git pull`, depois o mesmo comando `docker compose ... up -d --build`.

### Cópias de segurança

```bash
# Base de dados
docker compose exec db pg_dump -U sgcd sgcd | gzip > backup-$(date +%F).sql.gz

# Comprovativos
docker run --rm -v microcredito_uploads:/d -v $PWD:/b alpine tar czf /b/uploads-$(date +%F).tgz -C /d .
```

Agende-as diariamente (cron) e guarde-as fora do servidor.

## Regras assumidas (doc., secção "Assumido aqui")

- O juro é cobrado uma vez, sobre o capital.
- A multa é calculada sobre o capital inicial, com tecto opcional em % do capital. A tolerância é configurável (0 dias por omissão).
- Cada pagamento abate primeiro a multa, depois os juros e por fim o capital.
- O comprovativo obrigatório é configurável por empresa.
- O lembrete vai ao devedor (se tiver email), com cópia ao colaborador. Por omissão é enviado 5 dias antes, às 08h.
- Facturação = tudo o que foi recebido. O rendimento (juros + multas) aparece em separado.

## Fica para fases seguintes

- renegociação
- recuperação de senha por email (hoje o proprietário redefine a senha em Equipa, e o Super Administrador redefine a do proprietário em Empresas)
- SMS e WhatsApp
- portal do devedor
