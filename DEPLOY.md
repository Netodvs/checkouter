# Checkouter na Vercel e no Supabase

O projeto usa Node 22. O Vite compila a interface e a função em `api/index.mjs` atende as rotas dinâmicas. O comando `npm start` lê as credenciais do `.env` local e usa o mesmo PostgreSQL e Supabase Auth da aplicação hospedada.

## Produção

1. Importe `Netodvs/checkouter` como projeto na Vercel. Selecione Node 22.
2. Em **Connect** no painel do Supabase, obtenha a URL do **Session pooler** do PostgreSQL. Use TLS.
3. Cadastre as variáveis protegidas da Vercel conforme a tabela e faça o deploy.

| Variável | Valor |
| --- | --- |
| `APP_ORIGIN` | Origem HTTPS do painel, por exemplo `https://checkouter.vercel.app`. Se vazia, usa o domínio de produção informado pela Vercel em `VERCEL_PROJECT_PRODUCTION_URL`. |
| `DATABASE_URL` | URL do Session pooler do Supabase, com `sslmode=require`. |
| `SUPABASE_URL` | URL HTTPS do projeto Supabase. |
| `SUPABASE_ANON_KEY` | Chave anon do Supabase ou chave publicável equivalente. |
| `ADMIN_EMAIL` | E-mail da conta administrativa criada no Supabase Auth. |

Na primeira execução o backend cria o esquema `checkouter` e suas tabelas no Postgres. A conexão precisa de permissão para criá-lo. O banco SQLite existente é local e requer uma migração separada se houver dados a transferir.

Verifique `/api/health`, a página `/login` e o painel. O catálogo começa vazio. A conclusão de pedidos depende da integração com um gateway real.

Se `/api/health` responder HTTP 503 com uma lista de variáveis, corrija as chaves indicadas no ambiente do deploy e faça um novo deploy. Se a resposta indicar falha de inicialização, abra os Runtime Logs da Vercel e confira a conexão com o Supabase.

## Temas Liquid

O catálogo, o painel e a visualização do checkout funcionam com o tema nativo sem um segundo domínio. Para os temas Liquid, acrescente ao mesmo projeto Vercel um domínio HTTPS dedicado à vitrine. Cadastre `THEME_ORIGIN`, `THEME_SIGNING_SECRET` (segredo aleatório com ao menos 32 caracteres), `SUPABASE_SERVICE_ROLE_KEY` e, opcionalmente, `SUPABASE_THEME_BUCKET` (padrão `checkouter-themes`).

Crie o bucket privado no Supabase Storage e envie o conteúdo de `data/theme-library/` com os nomes originais. Se usar o modelo LissGlow importado, envie também os arquivos locais de `theme-assets/st-beauty/` sob o prefixo `st-beauty/`. O repositório é público e esses arquivos da loja ficam no Storage privado.

Os arquivos são lidos no início de cada instância da função. Faça um novo deploy após alterar o conteúdo do bucket. Use domínios estáveis para testar previews e o retorno do checkout.

## Integrações

As variáveis opcionais de TikTok e Shopify estão em `.env.example`. Configure as URLs de retorno e webhooks para o domínio publicado. A fila de eventos TikTok do modo local não tem agendamento automático em produção nesta versão.
