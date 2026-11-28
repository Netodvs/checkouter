# Checkouter

Com Node.js 22.18 ou superior, execute `npm start` e abra [o painel](http://localhost:4173). O [checkout de demonstração](http://localhost:4173/checkout) simula o pagamento e registra os eventos e pedidos em SQLite. A administração é local e usa o acesso ao computador. A interface React usa componentes shadcn e primitivas Animate UI. Para reaplicar a migração de componentes, execute `npx @animate-ui/cli@latest animate all`.

## TikTok Ads

1. No aplicativo aprovado do TikTok for Business, configure a URL de retorno `http://localhost:4173/api/tiktok/callback` e gere a URL de autorização do anunciante. Se alterar a porta, use a mesma porta na URL de retorno.
2. Copie `.env.example` para `.env` e preencha `TIKTOK_APP_ID`, `TIKTOK_APP_SECRET` e `TIKTOK_AUTH_URL`.
3. Reinicie o servidor e use **Conectar com TikTok** na área **TikTok Ads**. Escolha uma conta autorizada para listar, pausar ou ativar campanhas padrão. A sessão do TikTok fica em memória e precisa ser refeita após reiniciar o servidor.
4. Para habilitar a Events API, configure também `TIKTOK_PIXEL_ID` e `TIKTOK_EVENTS_TOKEN`. O servidor encaminha visualização, início e envio simulado de pagamento quando há um `ttclid`. Use um pixel de teste para a demonstração. A conclusão de um pedido simulado aparece localmente.

Links com `utm_source`, `utm_campaign` e `ttclid` registram a atribuição na primeira visita da sessão de checkout.


## Widgets de Ofertas para Shopify

Em **Checkout → Widgets de Ofertas**, escolha um produto principal, cadastre ofertas com um ou mais grupos de variantes e salve o rascunho ou publique. Os preços são valores exibidos pelo widget. A Shopify precisa retornar o mesmo total estimado para o carrinho antes do redirecionamento. Configure os descontos e o frete grátis na loja e informe os códigos no editor. O endereço do comprador pode alterar a elegibilidade e o total final na Shopify.

Para conectar a loja, preencha as variáveis abaixo no `.env` e reinicie o servidor:

- `WIDGET_PUBLIC_ORIGIN`: origem HTTPS pública do SDK, como `https://ofertas.sualoja.com`, sem barra no final.
- `SHOPIFY_SHOP`: domínio canônico `sualoja.myshopify.com`.
- `SHOPIFY_STOREFRONT_TOKEN`: token **privado** da Storefront API, com `unauthenticated_read_product_listings` e `unauthenticated_read_product_inventory`. Publique os produtos no canal vinculado ao token.
- `SHOPIFY_WEBHOOK_SECRET`: segredo do app responsável pela entrega HTTPS de `orders/paid`. Configure a inscrição com acesso a pedidos (`read_orders`) e destino `WIDGET_PUBLIC_ORIGIN/webhooks/shopify/orders-paid`.

Mantenha o servidor ligado ao loopback. No proxy HTTPS, encaminhe **somente** `/sdk/widget.js`, `/api/widgets/*`, `/w/*` e `/webhooks/shopify/orders-paid`, preservando o `Host` público. O painel administrativo continua local. Cadastre no editor a origem exata da página da loja e, depois de publicar, cole o snippet em **Custom Liquid** no tema. Mudanças publicadas usam o mesmo identificador. Temas com CSP personalizada precisam permitir o SDK e as conexões à origem pública.

O SDK consulta o consentimento da loja antes de enviar eventos de navegação e UTMs. Identificadores de clique também exigem permissão de marketing. As compras confirmadas ficam registradas a partir do webhook assinado e vinculadas à sessão da oferta. `view_item`, `select_offer`, `begin_checkout` e `purchase` são armazenados com chaves de deduplicação para futuras integrações de analytics. A confirmação do pedido é nativa da Shopify.

Referências: [Storefront API e carrinhos](https://shopify.dev/docs/storefronts/headless/building-with-the-storefront-api/cart/manage), [Webhooks da Shopify](https://shopify.dev/docs/apps/build/webhooks).

## Tema Nimbus local

Coloque o ZIP fornecido em `data/nimbus.zip` e reinicie o servidor. Em **Loja**, o Nimbus aparece como rascunho. A prévia Liquid abre em um servidor local separado, na porta seguinte à do painel. Ao publicar o tema, `/loja` encaminha para essa vitrine. As mídias existentes no catálogo são usadas quando associadas aos produtos. URLs `shopify://shop_images/` referem-se a arquivos da loja de origem que não estão dentro do ZIP.

A compatibilidade cobre as rotas locais de página inicial, catálogo, produto, busca e carrinho, com transferência de itens, quantidades e variantes ao checkout do Checkouter. O editor permite salvar propriedades de seções do Nimbus de tipos suportados. O carrinho da vitrine fica em memória e o checkout continua em modo de teste. Contas de clientes, cálculo de frete e todos os recursos de Liquid e do editor da Shopify ainda não têm paridade.

### Biblioteca de temas

Os arquivos enviados ficam em `data/theme-library/<id>.zip`. Os identificadores e nomes usados na interface estão em `theme-library.mjs`. A página **Loja → Descobrir temas** permite adicionar cada arquivo aos rascunhos. O editor do tema oferece upload de logo e acesso ao editor do checkout. Cada tema Liquid roda em uma origem local separada e usa o carrinho e checkout nativos do Checkouter. A prévia renderiza os arquivos do pacote; mídias externas ausentes e alguns recursos específicos da Shopify continuam sujeitos à compatibilidade do tema.
