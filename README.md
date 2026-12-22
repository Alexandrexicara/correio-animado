# Correio Animado

Plataforma para criar cartões personalizados com mensagens, animações e compartilhamento por link surpresa e arquivos de vídeo/imagem.

## Estrutura
- `client/`: React + Vite.
- `server/`: Node.js + Express.
- PostgreSQL/Neon: usuários, assinaturas, modelos e cartões.
- Cloudinary: armazenamento de mídia.
- Mercado Pago: assinatura recorrente de R$ 5,00/mês.

## Desenvolvimento local
1. Use Node.js 20 ou superior.
2. Na raiz, execute `npm install`.
3. Copie `server/.env.example` para `server/.env`.
4. Preencha as credenciais locais; nunca publique o arquivo `.env`.
5. Execute `npm run dev`.

Frontend: http://localhost:5173  
API: http://localhost:3333/api/health


## Frontend Netlify
O arquivo `netlify.toml` configura a pasta `client`, comando `npm run build` e publicação de `dist`. No painel do Netlify, defina `VITE_API_URL` com a URL HTTPS do serviço de API no Render antes do build.

## Variáveis de ambiente por serviço
- **Render (API):** `DATABASE_URL`, `SESSION_SECRET` (32+ caracteres aleatórios), `CLIENT_URL` (domínio exato do Netlify), `PUBLIC_APP_URL` (URL pública do Correio Animado), `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `MERCADOPAGO_ACCESS_TOKEN` e `MERCADOPAGO_WEBHOOK_SECRET`.
- **Netlify (frontend):** `VITE_API_URL` deve apontar para a URL pública do serviço Render, sem barra no final. Em desenvolvimento local, deixe em branco para usar o proxy do Vite.
- Não coloque Access Token, segredo de webhook, senha do Neon ou segredo de sessão no Netlify/frontend.

## Banco de dados
Execute `server/db/schema.sql` no PostgreSQL/Neon antes de iniciar a API. Para inserir as 100 fichas iniciais do catálogo, execute também `server/db/seed-animations.sql`. Os registros são títulos/categorias, não arquivos de arte prontos; as animações finais, miniaturas e trilhas precisam ser enviadas pelo administrador com os direitos de uso.

## Mercado Pago
- Configure `MERCADOPAGO_ACCESS_TOKEN` somente no backend.
- Configure `MERCADOPAGO_WEBHOOK_SECRET` com a chave secreta de Webhooks da mesma aplicação.
- Cadastre a URL pública `/api/webhooks/mercadopago` na aplicação e habilite os eventos **Planos e assinaturas** e **Pagamentos** para reconciliar autorizações, renovações e cobranças.
- O checkout é criado por `POST /api/subscriptions/checkout`; o retorno do checkout não ativa a conta. A API consulta a assinatura diretamente no Mercado Pago após validar o webhook.
- Não use credenciais de teste em produção nem compartilhe tokens.

## Endpoints principais
- `GET /api/health`
- `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/me`
- `GET /api/templates`, `GET /api/plans`
- `POST /api/subscriptions/checkout`, `GET /api/subscriptions/me`, `POST /api/subscriptions/cancel`
- `POST /api/webhooks/mercadopago`
- `POST /api/media/signature`, `POST /api/cards`, `GET /api/cards/mine`, `GET /api/cards/shared/:token`
- `GET /api/admin/overview`, `GET /api/admin/subscriptions`, `GET /api/admin/payments`, `GET/POST /api/admin/animations`, `PATCH /api/admin/animations/:id`, `POST /api/admin/media/signature`


## Primeiro administrador
Por segurança, não existe cadastro público de administrador. Depois de criar a conta que será administradora, um operador com acesso ao Neon deve executar uma única vez, substituindo o e-mail pelo e-mail exato dessa conta:

```sql
UPDATE users SET role = 'admin' WHERE email = 'seu-email@exemplo.com';
```

Depois, saia e entre novamente para renovar o token de sessão. Nunca adicione uma rota pública para promover contas a administrador.

## Situação real do desenvolvimento
Na branch `develop): cadastro/login via API, leitura do catálogo, consulta de assinatura, criação de checkout recorrente, validação HMAC de webhook, gravação de cartões e página pública de surpresa estão implementados no código. Ainda precisam de execução e validação com credenciais e banco reais.

Ainda não está concluído: renderização MP4/GIF, upload de mídia pelo painel, biblioteca real de áudio/licenças, painel administrativo completo, carga dos 100 modelos com assets, cancelamento/gestão da assinatura e testes de ponta a ponta. Não considerar a plataforma pronta até esses itens serem implementados e os testes passarem.

Nenhum deploy de produção está autorizado por este repositório.
