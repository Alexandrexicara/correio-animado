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
4. Preencha as credenciais locais; nunca publique arquivos `.env`.
5. Para o frontend local, copie `client/.env.example` para `client/.env` apenas se precisar apontar para outra API; sem isso o Vite usa o proxy local.
6. Execute `npm run dev`.

Frontend: http://localhost:5173  
API: http://localhost:3333/api/health


## Frontend Netlify
O arquivo `netlify.toml` configura a instalação das dependências na raiz do monorepo, compila `client` e publica `client/dist`, com fallback SPA para as rotas `/surpresa/:token` e `/assinatura/retorno`. No Netlify, defina `VITE_API_URL` com a URL HTTPS pública do serviço de API no Render, sem barra no final, antes do build. O deploy ainda não foi executado.

## Backend no Render\nO arquivo `render.yaml` prepara um Web Service Node para a API, com comando de inicialização do workspace e health check em `/api/health`. Crie o serviço pelo Blueprint do Render a partir da branch `develop`. Preencha os campos marcados como `sync: false` com os valores reais; não cole segredos no GitHub. O plano gratuito pode suspender o serviço após inatividade e apresentar demora na primeira chamada.\n\n## Variáveis de ambiente por serviço
- **Render (API):** `DATABASE_URL`, `SESSION_SECRET` (32+ caracteres aleatórios), `CLIENT_URL` (domínio exato do Netlify), `PUBLIC_APP_URL` (URL pública do Correio Animado), `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `MERCADOPAGO_ACCESS_TOKEN` e `MERCADOPAGO_WEBHOOK_SECRET`.
- **Netlify (frontend):** `VITE_API_URL` deve apontar para a URL pública do serviço Render, sem barra no final. Em desenvolvimento local, deixe em branco para usar o proxy do Vite.
- Não coloque Access Token, segredo de webhook, senha do Neon ou segredo de sessão no Netlify/frontend.

## Banco de dados
Configure `DATABASE_URL` localmente ou no ambiente seguro e execute `npm run db:setup -w server`. O comando aplica `server/db/schema.sql` e insere as 100 fichas de `server/db/seed-animations.sql`; o seed evita duplicar títulos/categorias. Rode apenas no banco correto e faça backup antes de aplicar em um banco com dados importantes. Os registros são títulos/categorias, não arquivos de arte prontos; as animações finais, miniaturas e trilhas precisam ser enviadas pelo administrador com os direitos de uso.

## Mercado Pago
- Configure `MERCADOPAGO_ACCESS_TOKEN` somente no backend.
- Configure `MERCADOPAGO_WEBHOOK_SECRET` com a chave secreta de Webhooks da mesma aplicação.
- Cadastre a URL pública `/api/webhooks/mercadopago` na aplicação e habilite os eventos **Planos e assinaturas** e **Pagamentos** para reconciliar autorizações, renovações e cobranças.
- O checkout é criado por `POST /api/subscriptions/checkout`; o retorno do checkout não ativa a conta. O acesso é concedido somente após uma cobrança aprovada e permanece até o fim do período pago, inclusive quando a renovação é cancelada. A API consulta a assinatura diretamente no Mercado Pago após validar o webhook.
- Não use credenciais de teste em produção nem compartilhe tokens.

## Endpoints principais
- `GET /api/health`
- `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/me`
- `GET /api/templates`, `GET /api/plans`
- `POST /api/subscriptions/checkout`, `GET /api/subscriptions/me`, `POST /api/subscriptions/cancel`
- `POST /api/webhooks/mercadopago`
- `POST /api/admin/bootstrap` (ativação única do primeiro administrador)
- `POST /api/media/signature`, `POST /api/cards`, `GET /api/cards/mine`, `GET /api/cards/shared/:token`
- `GET /api/admin/overview`, `GET /api/admin/subscriptions`, `GET /api/admin/payments`, `GET/POST /api/admin/animations`, `PATCH /api/admin/animations/:id`, `POST /api/admin/media/signature`


## Primeiro administrador
A primeira conta administrativa é ativada por um procedimento de uso único, sem promoção pública de usuários:

1. Crie uma conta normal na plataforma com o e-mail que será o administrador.
2. No Render, configure temporariamente `ADMIN_EMAIL` com esse mesmo e-mail e `ADMIN_BOOTSTRAP_TOKEN` com um segredo aleatório forte (mínimo de 32 caracteres).
3. Em um terminal confiável, defina `API_URL` e `ADMIN_BOOTSTRAP_TOKEN` localmente e execute:

```bash
curl -X POST "$API_URL/api/admin/bootstrap" \
  -H "Content-Type: application/json" \
  -H "x-admin-bootstrap-token: $ADMIN_BOOTSTRAP_TOKEN" \
  -d '{"email":"seu-email@exemplo.com"}'
```

4. A resposta bem-sucedida entrega o token de sessão do administrador. Entre na plataforma com a conta.
5. **Remova imediatamente `ADMIN_BOOTSTRAP_TOKEN` do Render** e faça o redeploy. O endpoint também se bloqueia depois que já existe um administrador.

Não compartilhe o segredo nem o token de sessão. A ativação é transacional e permite apenas o primeiro administrador.

## Situação real do desenvolvimento
Na branch `develop` já existem no código: cadastro/login, leitura do catálogo, checkout recorrente de R$ 5,00, webhook HMAC com consulta da cobrança, cancelamento de assinatura, upload assinado para Cloudinary, editor com gravação pelo navegador, página surpresa, compartilhamento por WhatsApp/e-mail, painel inicial de catálogo/assinaturas/pagamentos e ativação protegida do primeiro administrador. O código ainda precisa de execução em ambiente real e validação com Neon, Cloudinary e Mercado Pago configurados.

Ainda não está concluído: build e testes executados com sucesso (o executor de Actions ainda não iniciou os jobs neste repositório), testes ponta a ponta com Neon/Cloudinary/Mercado Pago, validação de conversão MP4/GIF nos navegadores-alvo, artes e miniaturas finais dos 100 modelos, trilhas com licença e revisão de segurança/privacidade antes da publicação. Os testes do backend podem ser executados com `npm test -w server`; a verificação de sintaxe com `npm run check -w server`; e a compilação com `npm run build -w client`. Os 100 itens de catálogo são fichas iniciais, não 100 animações artísticas prontas. Não considerar a plataforma pronta até os testes passarem.

Nenhum deploy de produção está autorizado por este repositório.
