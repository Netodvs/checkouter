import { createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';

export const VARIANTS_QUERY = `query WidgetVariants($ids: [ID!]!) {
  nodes(ids: $ids) { ... on ProductVariant {
    id title availableForSale quantityAvailable image { url }
    product { id title featuredImage { url } }
    price { amount currencyCode }
  } }
}`;
export const PRODUCTS_QUERY = `query WidgetProducts($search: String!) {
  products(first: 10, query: $search) { nodes {
    id title featuredImage { url }
    variants(first: 25) { nodes { id title availableForSale price { amount currencyCode } } }
  } }
}`;
export const CART_MUTATION = `mutation WidgetCart($input: CartInput!) {
  cartCreate(input: $input) {
    cart { checkoutUrl discountCodes { code applicable } cost { totalAmount { amount currencyCode } }
      lines(first: 50) { nodes { quantity merchandise { ... on ProductVariant { id } } } }
    }
    userErrors { message }
  }
}`;

const idPattern = /^gid:\/\/shopify\/ProductVariant\/[1-9]\d*$/;
const widgetPattern = /^chk_[a-z0-9]{24}$/;
const consentEvents = new Set(['view_item', 'select_offer']);
const error = (status, message) => Object.assign(new Error(message), { status });
const demand = (ok, message, status = 400) => { if (!ok) throw error(status, message); };
const str = (value, max) => typeof value === 'string' ? value.trim().slice(0, max) : '';
const integer = (value, low, high) => Number.isInteger(value) && value >= low && value <= high;
const hex = (value, fallback) => /^#[a-f0-9]{6}$/i.test(value) ? value : fallback;
const defaults = { color:'#332169', background:'#ffffff', text:'#181324', border:'#d9d2e5', selected:'#f1eaff', radius:12, gap:10, font:'system', layout:'vertical', images:true, savings:true };
const fonts = ['system', 'serif', 'mono'];
const decimal = value => /^(?:0|[1-9]\d{0,8})(?:\.\d{1,2}0*)?$/.test(value) ? Math.round(Number(value) * 100) : null;

function site(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.origin === value ? url.origin : '';
  } catch { return ''; }
}
function token() { return randomBytes(24).toString('base64url'); }
function cleanOffer(offer) {
  const title = str(offer.title, 100);
  demand(title && Array.isArray(offer.groups) && offer.groups.length > 0 && offer.groups.length <= 10, 'Informe o nome e ao menos um grupo de variantes.');
  demand(integer(offer.price, 1, 100000000), 'Informe um preço promocional válido.');
  demand(!offer.original || integer(offer.original, offer.price, 100000000), 'O preço original deve ser maior ou igual à oferta.');
  const groups = offer.groups.map(group => {
    const variants = [...new Set(Array.isArray(group.variants) ? group.variants : [])];
    demand(integer(group.quantity, 1, 20) && variants.length && variants.length <= 20 && variants.every(id => idPattern.test(id)), 'Informe quantidades e IDs válidos de variantes Shopify.');
    return { quantity:group.quantity, variants, individual:group.individual === true };
  });
  demand(groups.reduce((sum, group) => sum + group.quantity, 0) <= 40, 'Use até 40 unidades por oferta.');
  const image = str(offer.image, 700);
  demand(!image || /^https:\/\/[^\s<>"']+$/i.test(image), 'Use uma URL HTTPS para a imagem.');
  const discount = str(offer.discount, 100);
  const shippingCode = str(offer.shippingCode, 100);
  demand(!offer.freeShipping || shippingCode, 'Configure um código de frete grátis da Shopify.');
  return { id:/^[a-f0-9-]{36}$/.test(offer.id) ? offer.id : randomUUID(), title, groups, image, discount, shippingCode,
    price:offer.price, original:offer.original || null, badge:str(offer.badge, 50), freeShipping:offer.freeShipping === true };
}

export function createWidgets(db, catalog, env = process.env, request = fetch) {
  const host = str(env.SHOPIFY_SHOP, 200);
  const version = '2026-10';
  const publicOrigin = site(env.WIDGET_PUBLIC_ORIGIN);
  const storefrontReady = /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(host) && Boolean(env.SHOPIFY_STOREFRONT_TOKEN);
  db.exec(`
    CREATE TABLE IF NOT EXISTS offer_widgets (id TEXT PRIMARY KEY, product TEXT UNIQUE, config TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS offer_sessions (id TEXT PRIMARY KEY, widget TEXT, offer TEXT, checkout TEXT, created INTEGER, details TEXT);
    CREATE TABLE IF NOT EXISTS offer_events (key TEXT PRIMARY KEY, widget TEXT, offer TEXT, name TEXT, created INTEGER, detail TEXT);
    CREATE TABLE IF NOT EXISTS offer_purchases (order_id TEXT PRIMARY KEY, event_id TEXT UNIQUE, session TEXT, widget TEXT, amount TEXT, currency TEXT, created INTEGER);
  `);
  const widgetById = db.prepare('SELECT * FROM offer_widgets WHERE id=?');
  const widgetByProduct = db.prepare('SELECT * FROM offer_widgets WHERE product=?');
  const getSession = db.prepare('SELECT * FROM offer_sessions WHERE id=?');
  const insertEvent = db.prepare('INSERT OR IGNORE INTO offer_events VALUES (?,?,?,?,?,?)');
  const limits = new Map();
  const rate = (key, max, now = Date.now()) => {
    const bucket = limits.get(key);
    if (!bucket || bucket.until <= now) {
      if (limits.size >= 5000) for (const [id, item] of limits) if (item.until <= now) limits.delete(id);
      demand(limits.size < 5000, 'Tente novamente em instantes.', 429);
      limits.set(key, { count:1, until:now + 60000 });
    } else demand(++bucket.count <= max, 'Tente novamente em instantes.', 429);
  };
  const mine = product => catalog.read().products.some(item => item.id === product && item.type === 'principal');
  const active = product => catalog.read().products.some(item => item.id === product && item.type === 'principal' && item.active);
  const newConfig = () => ({ origins:[], offers:[], selected:'', button:'Comprar agora', currency:'BRL', theme:defaults, published:false });
  const stats = id => db.prepare('SELECT name, count(*) total FROM offer_events WHERE widget=? GROUP BY name').all(id);
  const admin = product => {
    demand(mine(product), 'Produto principal não encontrado.', 404);
    if (!widgetByProduct.get(product)) {
      db.prepare('INSERT OR IGNORE INTO offer_widgets VALUES (?,?,?)').run('chk_' + randomBytes(12).toString('hex'), product, JSON.stringify(newConfig()));
    }
    const widget = widgetByProduct.get(product);
    return { id:widget?.id, config:widget ? JSON.parse(widget.config) : newConfig(), stats:widget ? stats(widget.id) : [],
      publicOrigin, shop:storefrontReady ? host : '', webhookConfigured:Boolean(env.SHOPIFY_WEBHOOK_SECRET) };
  };
  async function shopify(query, variables, buyerIp) {
    demand(storefrontReady, 'Configure a Storefront API da Shopify no servidor.', 503);
    let response;
    try {
      response = await request('https://' + host + '/api/' + version + '/graphql.json', {
        method:'POST', headers:{ 'Content-Type':'application/json', 'Shopify-Storefront-Private-Token':env.SHOPIFY_STOREFRONT_TOKEN,
          ...(buyerIp && { 'Shopify-Storefront-Buyer-IP':buyerIp }) },
        body:JSON.stringify({ query, variables }), signal:AbortSignal.timeout(9000)
      });
      const payload = await response.json();
      if (response.ok && !payload.errors && payload.data) return payload.data;
    } catch {}
    throw error(502, 'Não foi possível consultar a Shopify. Confira a conexão da loja.');
  }
  async function variants(ids, buyerIp) {
    const { nodes } = await shopify(VARIANTS_QUERY, { ids:[...new Set(ids)] }, buyerIp);
    return new Map(nodes.filter(node => node?.id).map(node => [node.id, node]));
  }
  const offerIds = offers => [...new Set(offers.flatMap(offer => offer.groups.flatMap(group => group.variants)))];
  async function publish(product, input) {
    demand(mine(product), 'Produto principal não encontrado.', 404);
    const current = admin(product);
    const origins = [...new Set(Array.isArray(input.origins) ? input.origins.map(site) : [])];
    demand(!origins.includes('') && origins.length <= 20, 'Informe origens HTTPS exatas, sem caminhos.');
    demand(Array.isArray(input.offers) && input.offers.length <= 20, 'Use até 20 ofertas.');
    const offers = input.offers.map(cleanOffer);
    demand(new Set(offers.map(offer => offer.id)).size === offers.length && offerIds(offers).length <= 120, 'Use IDs únicos e até 120 variantes no widget.');
    const config = { origins, offers, selected:offers.some(offer => offer.id === input.selected) ? input.selected : offers[0]?.id || '',
      button:str(input.button, 50) || 'Comprar agora', currency:/^[A-Z]{3}$/.test(input.currency) ? input.currency : 'BRL',
      published:input.published === true, theme:normalizeTheme(input.theme) };
    if (config.published) {
      demand(publicOrigin && storefrontReady && env.SHOPIFY_WEBHOOK_SECRET, 'Configure a origem pública, a Storefront API e o webhook antes de publicar.', 409);
      demand(active(product) && origins.length && offers.length, 'Ative o produto e cadastre ao menos um domínio e uma oferta.');
      const fresh = await variants(offerIds(offers));
      demand(offerIds(offers).every(id => fresh.has(id)), 'Há variantes que não estão disponíveis no canal da Shopify.');
    }
    db.prepare(`INSERT INTO offer_widgets VALUES (?,?,?) ON CONFLICT(product) DO UPDATE SET config=excluded.config`).run(
      current.id || 'chk_' + randomBytes(12).toString('hex'), product, JSON.stringify(config));
    return admin(product);
  }
  function lookup(id, origin) {
    const widget = widgetPattern.test(id) && widgetById.get(id);
    demand(widget && active(widget.product), 'Widget indisponível.', 404);
    const config = JSON.parse(widget.config);
    demand(config.published, 'Widget indisponível.', 404);
    demand(config.origins.includes(origin), 'Domínio não autorizado.', 403);
    return config;
  }
  async function view(config) {
    const data = await variants(offerIds(config.offers));
    return { selected:config.selected, button:config.button, currency:config.currency, theme:config.theme, offers:config.offers.map(offer => {
      const { discount, shippingCode, ...safe } = offer;
      return { ...safe, groups:offer.groups.map(group => ({
        ...group, variants:group.variants.map(id => data.get(id)).filter(Boolean).map(variant =>
          ({ id:variant.id, title:variant.product.title + (variant.title === 'Default Title' ? '' : ' · ' + variant.title),
            available:variant.availableForSale && variant.quantityAvailable !== 0, image:variant.image?.url || variant.product.featuredImage?.url }))
      })) };
    }) };
  }
  function record(id, offer, name, key, detail = {}) {
    insertEvent.run(key, id, offer, name, Date.now(), JSON.stringify(detail));
  }
  function interaction(id, config, input) {
    demand(input.consent === true && consentEvents.has(input.name) && /^[a-f0-9-]{36}$/.test(input.visit), 'Evento inválido.');
    const offer = config.offers.find(item => item.id === input.offer);
    demand(input.name === 'view_item' || offer, 'Oferta inválida.');
    record(id, offer?.id || '', input.name, [id, input.visit, input.name, offer?.id || ''].join(':'));
  }
  async function begin(id, config, input, buyerIp) {
    const offer = config.offers.find(item => item.id === input.offer);
    demand(offer && Array.isArray(input.selections) && input.selections.length === offer.groups.length, 'Selecione uma oferta válida.');
    const quantities = new Map();
    offer.groups.forEach((group, i) => {
      const selected = input.selections[i];
      demand(Array.isArray(selected) && selected.length === (group.individual ? group.quantity : 1)
        && selected.every(variant => group.variants.includes(variant)), 'Selecione as variantes válidas para todas as unidades.');
      for (const variant of selected) quantities.set(variant, (quantities.get(variant) || 0) + (group.individual ? 1 : group.quantity));
    });
    const fresh = await variants([...quantities.keys()], buyerIp);
    const lines = [...quantities].map(([merchandiseId, quantity]) => {
      const variant = fresh.get(merchandiseId);
      demand(variant?.availableForSale && (variant.quantityAvailable == null || variant.quantityAvailable >= quantity), 'Uma variante não tem estoque suficiente.', 409);
      demand(variant.price.currencyCode === config.currency, 'A moeda da oferta diverge da Shopify.', 409);
      return { merchandiseId, quantity };
    });
    const session = token();
    const attribution = {};
    if (input.consent === true && input.attribution && typeof input.attribution === 'object') {
      for (const key of ['utm_source','utm_medium','utm_campaign','utm_content','utm_term','ttclid','fbclid','gclid']) {
        const marketing = key.endsWith('clid');
        const value = str(input.attribution[key], 250);
        if (value && (!marketing || input.marketing === true)) attribution[key] = value;
      }
    }
    const codes = [...new Set([offer.discount, offer.shippingCode].filter(Boolean))];
    const { cartCreate } = await shopify(CART_MUTATION, { input:{ lines, discountCodes:codes,
      attributes:[{ key:'checkouter_session', value:session }, ...Object.entries(attribution).map(([key,value]) => ({ key,value }))] } }, buyerIp);
    const cart = cartCreate.cart;
    demand(cart && !cartCreate.userErrors.length, 'A Shopify não aceitou os itens desta oferta.', 409);
    const actual = new Map();
    for (const line of cart.lines.nodes) actual.set(line.merchandise.id, (actual.get(line.merchandise.id) || 0) + line.quantity);
    demand(actual.size === quantities.size && [...quantities].every(([id, qty]) => actual.get(id) === qty), 'O estoque da oferta mudou.', 409);
    demand(codes.every(code => cart.discountCodes.some(item => item.applicable && item.code.toLowerCase() === code.toLowerCase())), 'O desconto da oferta não está disponível para o carrinho.', 409);
    demand(cart.cost.totalAmount.currencyCode === config.currency && decimal(cart.cost.totalAmount.amount) === offer.price, 'O preço na Shopify mudou. Atualize a oferta no painel.', 409);
    let checkout;
    try { checkout = new URL(cart.checkoutUrl); } catch { throw error(502, 'A Shopify retornou um endereço de checkout inválido.'); }
    demand(checkout.protocol === 'https:' && !checkout.username && !checkout.password, 'Endereço de checkout inválido.', 502);
    db.prepare('INSERT INTO offer_sessions VALUES (?,?,?,?,?,?)').run(session, id, offer.id, checkout.href, Date.now(),
      JSON.stringify({ lines:lines.map(line => ({ ...line, product:fresh.get(line.merchandiseId).product.id })), attribution, amount:offer.price, currency:config.currency }));
    if (input.consent === true) record(id, offer.id, 'begin_checkout', session + ':begin_checkout', attribution);
    return session;
  }
  async function products(search) {
    const query = str(search, 100).replace(/[^a-zA-Z0-9 À-ÿ_-]/g, ' ').trim();
    demand(query.length >= 2, 'Digite ao menos dois caracteres.');
    const data = await shopify(PRODUCTS_QUERY, { search: 'title:"' + query + '"' });
    return data.products.nodes;
  }
  function paid(req, raw) {
    demand(env.SHOPIFY_WEBHOOK_SECRET && storefrontReady, 'Webhook indisponível.', 404);
    const provided = Buffer.from(String(req.headers['x-shopify-hmac-sha256'] || ''), 'base64');
    const expected = createHmac('sha256', env.SHOPIFY_WEBHOOK_SECRET).update(raw).digest();
    demand(provided.length === expected.length && timingSafeEqual(provided, expected), 'Assinatura inválida.', 401);
    demand(req.headers['x-shopify-shop-domain'] === host && req.headers['x-shopify-topic'] === 'orders/paid', 'Origem do webhook inválida.', 403);
    const webhookId = req.headers['x-shopify-event-id'] || req.headers['x-shopify-webhook-id'];
    demand(typeof webhookId === 'string' && webhookId.length <= 200, 'Evento inválido.');
    const data = JSON.parse(raw);
    const attribute = Array.isArray(data.note_attributes) && data.note_attributes.find(item => item.name === 'checkouter_session');
    const session = typeof attribute?.value === 'string' && getSession.get(attribute.value);
    if (!session || data.financial_status !== 'paid') return;
    const orderId = /^gid:\/\/shopify\/Order\/[1-9]\d*$/.test(data.admin_graphql_api_id) ? data.admin_graphql_api_id : '';
    const amount = String(data.current_total_price ?? data.total_price ?? '');
    const details = JSON.parse(session.details);
    const orderLines = new Map();
    if (Array.isArray(data.line_items)) for (const line of data.line_items) {
      const variant = String(line.variant_id);
      if (/^[1-9]\d*$/.test(variant) && integer(line.quantity, 1, 100000)) {
        const id = 'gid://shopify/ProductVariant/' + variant;
        orderLines.set(id, (orderLines.get(id) || 0) + line.quantity);
      }
    }
    if (orderLines.size !== details.lines.length || !details.lines.every(line => orderLines.get(line.merchandiseId) === line.quantity)) return;
    demand(orderId && decimal(amount) !== null && /^[A-Z]{3}$/.test(data.currency), 'Pedido inválido.');
    db.exec('BEGIN');
    try {
      const insert = db.prepare('INSERT OR IGNORE INTO offer_purchases SELECT ?,?,?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM offer_purchases WHERE session=?)').run(
        orderId, webhookId, session.id, session.widget, amount, data.currency, Date.now(), session.id);
      if (insert.changes) record(session.widget, session.offer, 'purchase', orderId + ':purchase', { amount, currency:data.currency, ...details.attribution });
      db.exec('COMMIT');
    } catch (failure) { db.exec('ROLLBACK'); throw failure; }
  }
  async function route(req, res, path, json, body, rawBody, redirect) {
    if (path === '/sdk/widget.js' && req.method === 'GET') {
      const sdk = await readFile(new URL('./sdk-widget.js', import.meta.url));
      res.writeHead(200, { 'Content-Type':'text/javascript; charset=utf-8', 'Cache-Control':'public, max-age=300', 'X-Content-Type-Options':'nosniff' });
      res.end(sdk);
      return true;
    }
    if (path === '/webhooks/shopify/orders-paid' && req.method === 'POST') {
      paid(req, await rawBody(req, 2097152));
      json(res, { ok:true }); return true;
    }
    const session = /^\/w\/([A-Za-z0-9_-]{32})$/.exec(path);
    if (session && req.method === 'GET') {
      const row = getSession.get(session[1]);
      demand(row && Date.now() - row.created < 1800000, 'Sessão expirada. Reabra a oferta na loja.', 410);
      redirect(res, row.checkout); return true;
    }
    const match = /^\/api\/widgets\/(chk_[a-z0-9]{24})(?:\/(events|session))?$/.exec(path);
    if (!match) return false;
    const [, id, action] = match;
    const origin = req.headers.origin;
    rate('global:' + (action || 'load'), action === 'session' ? 120 : 900);
    const config = lookup(id, origin);
    rate(origin + ':' + (action || 'load'), action === 'session' ? 45 : 240);
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    if (req.method === 'OPTIONS') {
      res.writeHead(204, { 'Access-Control-Allow-Methods':'GET, POST, OPTIONS', 'Access-Control-Allow-Headers':'Content-Type', 'Access-Control-Max-Age':'600' });
      res.end(); return true;
    }
    if (!action && req.method === 'GET') json(res, await view(config));
    else if (action === 'events' && req.method === 'POST') { interaction(id, config, await body(req)); json(res, { ok:true }); }
    else if (action === 'session' && req.method === 'POST') {
      const key = await begin(id, config, await body(req, 24000), undefined);
      json(res, { url:publicOrigin + '/w/' + key });
    } else json(res, { error:'Método inválido.' }, 405);
    return true;
  }
  return { admin, publish, route, products, publicHost: publicOrigin && new URL(publicOrigin).host };
}
function normalizeTheme(theme = {}) {
  return {
    color:hex(theme.color, defaults.color), background:hex(theme.background, defaults.background), text:hex(theme.text, defaults.text),
    border:hex(theme.border, defaults.border), selected:hex(theme.selected, defaults.selected),
    radius:integer(theme.radius, 0, 28) ? theme.radius : defaults.radius, gap:integer(theme.gap, 4, 24) ? theme.gap : defaults.gap,
    font:fonts.includes(theme.font) ? theme.font : defaults.font, layout:theme.layout === 'horizontal' ? 'horizontal' : 'vertical',
    images:theme.images !== false, savings:theme.savings !== false
  };
}


