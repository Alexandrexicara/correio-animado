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

Ainda não está concluído: testes automatizados aprovados, testes ponta a ponta com cobranças reais/de teste, validação de conversão MP4/GIF nos navegadores-alvo, artes e miniaturas finais dos 100 modelos, trilhas com licença e revisão de segurança/privacidade antes da publicação. Os 100 itens de catálogo são fichas iniciais, não 100 animações artísticas prontas. Não considerar a plataforma pronta até os testes passarem.

Nenhum deploy de produção está autorizado por este repositório.
