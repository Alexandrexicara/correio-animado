# Correio Animado

Plataforma para criar cartões animados personalizados, com mensagens, música e compartilhamento por arquivo ou link surpresa.

## Estrutura
- `client/`: React + Vite (Netlify).
- `server/`: API Node.js + Express (Render).
- PostgreSQL no Neon; mídia no Cloudinary; pagamentos recorrentes via Mercado Pago.

## Desenvolvimento local
1. Instale Node.js 20 ou superior.
2. Na raiz: `npm install`.
3. Copie `server/.env.example` para `server/.env` e preencha as credenciais.
4. Execute `npm run dev`.

Frontend: http://localhost:5173  
API: http://localhost:3333/api/health

## Banco
Execute `server/db/schema.sql` no banco PostgreSQL/Neon.

## Estado
Base inicial em desenvolvimento. Cadastro/autenticação, upload real, renderização MP4/GIF, links de surpresa e integração de assinatura ainda precisam ser implementados e testados. Não configurar produção sem autorização.
