import { createServer } from 'node:http';
import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { createStoreThemes } from './store-themes.mjs';
import { createCatalog } from './catalog.mjs';
import { createWidgets } from './widgets.mjs';
import { openDatabase, persistentMap } from './database.mjs';
import { existsSync } from 'node:fs';
import { themeLibrary } from './theme-library.mjs';
import { startLiquidStore } from './liquid-site.mjs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const port = Number(process.env.PORT || 4173);
const hosted = Boolean(process.env.VERCEL);
const origin = hosted ? new URL(process.env.APP_ORIGIN).origin : 'http://localhost:' + port;
const product = { name: 'Produto de demonstração', price: 12990, currency: 'BRL' };
const env = process.env;
const themeOrigin=hosted && env.THEME_ORIGIN ? new URL(env.THEME_ORIGIN).origin : null;
if(hosted && (!env.DATABASE_URL || !env.ADMIN_PASSWORD || env.ADMIN_PASSWORD.length<16 || !origin.startsWith('https:')))throw new Error('Configure APP_ORIGIN HTTPS, DATABASE_URL e ADMIN_PASSWORD (mínimo de 16 caracteres).');
if(themeOrigin && (themeOrigin===origin || !themeOrigin.startsWith('https:')))throw new Error('THEME_ORIGIN deve ser uma origem HTTPS separada.');
const tiktokReady = Boolean(env.TIKTOK_APP_ID && env.TIKTOK_APP_SECRET && env.TIKTOK_AUTH_URL);
if(!hosted)await mkdir(new URL('./data/', import.meta.url), { recursive: true });
const db = openDatabase(process.env.CHECKOUT_DB_PATH || fileURLToPath(new URL('./data/checkouter.sqlite', import.meta.url)),env.DATABASE_URL);
db.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, source TEXT, campaign TEXT, click_id TEXT);
  CREATE TABLE IF NOT EXISTS orders (id TEXT PRIMARY KEY, session TEXT UNIQUE, customer TEXT, amount INT, created TEXT);
  CREATE TABLE IF NOT EXISTS order_product_variants (order_id TEXT PRIMARY KEY, variant_id TEXT);
  CREATE TABLE IF NOT EXISTS events (id TEXT PRIMARY KEY, session TEXT, name TEXT, order_id TEXT, created TEXT, delivery TEXT);
`);
const catalog = createCatalog(db);
const widgets = createWidgets(db,catalog);
const storeThemes = createStoreThemes(db,catalog);
db.exec('CREATE TABLE IF NOT EXISTS theme_checkout_tickets (id TEXT PRIMARY KEY, created INTEGER NOT NULL, lines TEXT NOT NULL)');
const storeBasket = db.prepare('INSERT INTO theme_checkout_tickets VALUES (?,?,?)');
function createThemeCheckout(lines,themeName) {
  catalog.buildBasket(lines);
  const id=randomUUID();
  storeBasket.run(id,Date.now(),JSON.stringify({lines,source:'Loja '+themeName}));
  return origin+'/checkout?sacola='+id;
}
const liquidSites = new Map();
let importedAssets;
const routePrefix=id=>'/t/'+id+'.'+createHmac('sha256',env.ADMIN_PASSWORD || 'local').update(id).digest('hex').slice(0,24);
const themeOptions=id=>themeOrigin?{publicOrigin:themeOrigin,routePrefix:routePrefix(id),cartStore:persistentMap(db,'cart:'+id,86400000),importedAssets}:{};
async function storageFile(name) {
  const dir=join(tmpdir(),'checkouter-themes');
  const file=join(dir,name);
  if(!existsSync(file)){
    await mkdir(join(file,'..'),{recursive:true});
    const base=new URL(env.SUPABASE_URL);
    const bucket=encodeURIComponent(env.SUPABASE_THEME_BUCKET || 'checkouter-themes');
    const key=env.SUPABASE_SERVICE_ROLE_KEY;
    const res=await fetch(new URL('/storage/v1/object/authenticated/'+bucket+'/'+name.split('/').map(encodeURIComponent).join('/'),base),{headers:{Authorization:'Bearer '+key,apikey:key},signal:AbortSignal.timeout(8000)});
    if(res.status===404)return null;
    if(!res.ok)throw new Error('Não foi possível ler o tema no Supabase Storage.');
    const asset=Buffer.from(await res.arrayBuffer());
    if(asset.length>40000000)throw new Error('Arquivo do tema excede o limite.');
    await writeFile(file,asset);
  }
  return file;
}
const hostedThemes=Boolean(themeOrigin && env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY);
const hostedFiles=hostedThemes ? new Map(await Promise.all(themeLibrary.map(async ({id})=>{
  try{return [id,await storageFile(id+'.zip')];}catch(error){console.error(id+': '+error.message);return [id,null];}
}))) : new Map();
if(hostedFiles.get('nimbus')){
  const icons=['paypal','visa','master','maestro','apple_pay','google_pay','american_express','unionpay'];
  const files=['theme.zip','product.json','images.json','videos.json','posters.json',...icons.map(icon=>'payment-icons/'+icon+'.svg')];
  await Promise.allSettled(files.map(name=>storageFile('st-beauty/'+name)));
  importedAssets=pathToFileURL(join(tmpdir(),'checkouter-themes','st-beauty')+'/');
}
for (const [index, entry] of themeLibrary.entries()) {
  try {
    const filename=hosted ? hostedFiles.get(entry.id) : fileURLToPath(new URL('./data/theme-library/'+entry.id+'.zip',import.meta.url));
    if (!filename || !existsSync(filename)) continue;
    const site=startLiquidStore({filename,themeId:entry.id,themeName:entry.name,catalog,storeThemes,adminOrigin:origin,port:port+1+index,createThemeCheckout,...themeOptions(entry.id)});
    liquidSites.set(entry.id,{...entry,...site,filename,source:entry.id});
    storeThemes.registerLiquid(entry.id);
    if (entry.id==='nimbus') storeThemes.seedLiquid(entry.id,entry.name);
  } catch (error) { console.error('Não foi possível carregar '+entry.name+':',error.message); }
}
let nextCopyPort=port+1+themeLibrary.length;
function startThemeCopy(theme) {
  const original=liquidSites.get(theme.config.librarySource);
  if (!original) return;
  const site=startLiquidStore({filename:original.filename,themeId:theme.id,themeName:theme.name,catalog,storeThemes,adminOrigin:origin,port:nextCopyPort++,createThemeCheckout,...themeOptions(theme.id)});
  liquidSites.set(theme.id,{...original,...site,id:theme.id,name:theme.name,copy:true});
  storeThemes.registerLiquid(theme.id);
}
for (const theme of storeThemes.listing().filter(item=>item.config.librarySource)) {
  try { startThemeCopy(theme); } catch (error) { console.error('Falha ao carregar cópia de tema:',error.message); }
}
const visits = db.prepare('SELECT * FROM sessions WHERE id = ?');
const orders = db.prepare('SELECT * FROM orders WHERE session = ?');
const connections = hosted ? persistentMap(db,'tiktok:connections',2592000000) : new Map();
const pending = hosted ? persistentMap(db,'tiktok:pending',600000) : new Map();
const standard = { checkout_view: 'ViewContent', checkout_start: 'InitiateCheckout', payment_submit: 'AddPaymentInfo' };
const tracked = ['checkout_view', 'checkout_start', 'validation_error', 'payment_submit', 'order_completed', 'bump_selected'];

function record(session, name, order = null) {
  const id = order ? order.id + ':' + name : session + ':' + name;
  const visit = visits.get(session);
  const deliver = Boolean(standard[name] && env.TIKTOK_PIXEL_ID && env.TIKTOK_EVENTS_TOKEN && visit.click_id);
  db.prepare('INSERT OR IGNORE INTO events VALUES (?, ?, ?, ?, ?, ?)').run(
    id, session, name, order?.id || null, new Date().toISOString(), deliver ? 'Pendente' : 'Local'
  );
}

async function tik(path, { params, data, token } = {}) {
  const url = new URL('https://business-api.tiktok.com/open_api/v1.3/' + path + '/');
  for (const [key, value] of Object.entries(params || {})) url.searchParams.set(key, value);
  const response = await fetch(url, {
    method: data ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', ...(token && { 'Access-Token': token }) },
    body: data ? JSON.stringify(data) : undefined,
    signal: AbortSignal.timeout(10000)
  });
  const result = await response.json();
  if (!response.ok || result.code !== 0) throw new Error('O TikTok recusou a operação (código ' + (result.code ?? response.status) + ').');
  return result.data;
}

let delivering = false;
async function deliverEvents() {
  if (delivering || !env.TIKTOK_PIXEL_ID || !env.TIKTOK_EVENTS_TOKEN) return;
  delivering = true;
  try {
    const rows = db.prepare("SELECT e.*, s.click_id FROM events e JOIN sessions s ON s.id=e.session WHERE e.delivery='Pendente' ORDER BY e.created LIMIT 50").all();
    for (const row of rows) {
      await tik('event/track', {
        token: env.TIKTOK_EVENTS_TOKEN,
        data: { event_source: 'web', event_source_id: env.TIKTOK_PIXEL_ID, data: [{
          event: standard[row.name], event_id: row.id, event_time: Math.floor(Date.parse(row.created) / 1000),
          user: { ttclid: row.click_id }, page: { url: origin + '/checkout' },
          properties: { currency: 'BRL', value: (catalog.quote(row.session)?.product.price ?? product.price) / 100 }
        }] }
      });
      db.prepare("UPDATE events SET delivery='Enviado' WHERE id=?").run(row.id);
    }
  } catch (error) {
    console.warn('Fila de eventos TikTok:', error.message);
  } finally {
    delivering = false;
  }
}
if(!hosted)setInterval(deliverEvents, 30000).unref();

function cookie(req, name) {
  return req.headers.cookie?.split('; ').find(value => value.startsWith(name + '='))?.slice(name.length + 1);
}

async function rawBody(req, limit = 8192) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw Object.assign(new Error('Requisição muito grande.'), { status:413 });
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
async function body(req, limit) {
  try { return JSON.parse((await rawBody(req, limit)).toString('utf8') || '{}'); }
  catch (error) { throw error.status ? error : Object.assign(new Error('JSON inválido.'), { status:400 }); }
}

function json(res, data, status = 200) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

function redirect(res, location) {
  res.writeHead(303, { Location: location, 'Cache-Control': 'no-store' });
  res.end();
}

const assetTypes = {
  '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.woff': 'font/woff', '.png': 'image/png'
};

const secretDigest=value=>createHash('sha256').update(value).digest();
const isAdmin=req=>timingSafeEqual(secretDigest(req.headers.authorization || ''),
  secretDigest('Basic '+Buffer.from('admin:'+env.ADMIN_PASSWORD).toString('base64')));
const themeRouteFrom=path=>/^\/t\/([a-z0-9-]+)\.([a-f0-9]{24})(\/.*)?$/.exec(path);

export default async function handler(req, res) {
  try {
    const host=req.headers.host;
    const localHost = hosted ? host===new URL(origin).host : host === 'localhost:' + port || host === '127.0.0.1:' + port;
    const publicHost = widgets.publicHost && req.headers.host === widgets.publicHost;
    if(themeOrigin && host===new URL(themeOrigin).host){
      const target=new URL(req.url,themeOrigin);
      const match=themeRouteFrom(target.pathname);
      const ref=req.headers.referer && new URL(req.headers.referer);
      const referred=ref?.origin===themeOrigin && themeRouteFrom(ref.pathname);
      const signed=match || referred;
      if(signed && routePrefix(signed[1])!=='/t/'+signed[1]+'.'+signed[2])return json(res,{error:'Prévia inválida.'},404);
      if(target.pathname.startsWith('/t/') && !match)return json(res,{error:'Tema indisponível.'},404);
      if(!signed && target.searchParams.has('preview'))return json(res,{error:'Prévia indisponível.'},404);
      const site=liquidSites.get(signed?.[1] || storeThemes.storefront().theme.id);
      return site?.handler ? site.handler(req,res,(match ? match[3] || '/' : target.pathname)+target.search,signed?routePrefix(signed[1]):'') :
        json(res,{error:'Tema indisponível.'},404);
    }
    if (!localHost && !publicHost) return json(res, { error: 'Host inválido.' }, 403);
    const url = new URL(req.url, origin);
    const path = url.pathname;
    const query = url.searchParams;
    if (await widgets.route(req, res, path, json, body, rawBody, redirect)) return;
    if (!localHost) return json(res, { error:'Página não encontrada.' }, 404);
    const customerApi=/^\/api\/(?:checkout(?:\/(?:event|complete))?|storefront(?:\/visit)?)$/.test(path) && !query.has('tema');
    if(path==='/api/health' && req.method==='GET')return json(res,{ok:true,database:hosted?'postgresql':(env.DATABASE_URL?'postgresql':'sqlite')});
    if(hosted && (path==='/' || (path.startsWith('/api/') && !customerApi)) && !isAdmin(req)){
      res.setHeader('WWW-Authenticate','Basic realm="Checkouter", charset="UTF-8"');
      return json(res,{error:'Entre com a conta administrativa.'},401);
    }
    const adminWidget = /^\/api\/widget-admin\/([a-z0-9-]+)$/.exec(path);
    if (path === '/api/widget-admin/shopify-products' && req.method === 'GET') return json(res, await widgets.products(query.get('q')));
    if (adminWidget && req.method === 'GET') return json(res, widgets.admin(adminWidget[1]));
    const post = req.method === 'POST';
    if (post && ![origin, ...(!hosted?['http://127.0.0.1:' + port]:[])].includes(req.headers.origin)) return json(res, { error: 'Origem inválida.' }, 403);
    if (path === '/loja' && req.method === 'GET' && !query.has('tema')) {
      const site=liquidSites.get(storeThemes.storefront().theme.id);
      if (site) return redirect(res,hosted ? themeOrigin+'/' : site.url+'/');
    }
    const html = ['/', '/checkout', '/loja'].includes(path);
    const asset = /^\/assets\/[\w.-]+$/.test(path) && path.split('.').pop();
    const assetType = asset && Object.hasOwn(assetTypes, '.' + asset) && assetTypes['.' + asset];
    if (req.method === 'GET' && (html || assetType)) {
      const file = html ? './dist/index.html' : './dist' + path;
      const headers = {
        'Content-Type': html ? 'text/html; charset=utf-8' : assetType,
        'Cache-Control': html ? 'no-cache' : 'public, max-age=31536000, immutable',
        'Referrer-Policy': 'no-referrer',
        'X-Content-Type-Options': 'nosniff'
      };
      try {
        const content = await readFile(new URL(file, import.meta.url));
        res.writeHead(200, headers);
        return res.end(content);
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
        return json(res, { error: 'Arquivo da interface indisponível.' }, 404);
      }
    }
    if (adminWidget && post) return json(res, await widgets.publish(adminWidget[1], await body(req, 150000)));
    if (path === '/api/storefront' && req.method === 'GET') return json(res, query.has('tema') ?
      {theme:storeThemes.get(query.get('tema')),products:storeThemes.publicProducts()} : storeThemes.storefront());
    if (path === '/api/storefront/visit' && post) { storeThemes.visit(await body(req)); return json(res,{ok:true}); }
    if (path === '/api/store-themes' && req.method === 'GET') return json(res,{themes:storeThemes.listing(),stats:storeThemes.stats(),products:storeThemes.publicProducts(),library:[...liquidSites.values()].filter(site=>!site.copy).map(({id,name,url})=>({id,name,url})),previews:Object.fromEntries([...liquidSites.values()].map(({id,url})=>[id,url]))});
    if (path === '/api/store-themes' && post) return json(res,storeThemes.create(await body(req,2900000)),201);
    const libraryRoute=/^\/api\/store-themes\/library\/([a-z0-9-]+)$/.exec(path);
    if (libraryRoute && req.method === 'GET') {
      const site=liquidSites.get(libraryRoute[1]);
      return site ? json(res,{url:site.url,sections:site.sections,productTemplates:site.productTemplates}) : json(res,{error:'Tema indisponível.'},404);
    }
    if (libraryRoute && post) {
      const site=liquidSites.get(libraryRoute[1]);
      return site ? json(res,storeThemes.addLiquid(site.id,site.name),201) : json(res,{error:'Tema indisponível.'},404);
    }
    const themeAction=/^\/api\/store-themes\/([a-z0-9-]+)\/(rename|duplicate|download|delete)$/.exec(path);
    if (themeAction) {
      const [,id,action]=themeAction;
      const theme=storeThemes.get(id);
      if (action==='delete' && post) {
        const result=storeThemes.removeDraft(id);
        const site=liquidSites.get(id);
        if (site?.copy) {
          site.close();
          liquidSites.delete(id);
        }
        return json(res,result);
      }
      if (action==='rename' && post) return json(res,storeThemes.rename(id,(await body(req)).name));
      if (action==='duplicate' && post) {
        const copy=storeThemes.duplicate(id,liquidSites.get(id)?.source);
        if (copy.engine==='liquid') startThemeCopy(copy);
        return json(res,copy,201);
      }
      if (action==='download' && req.method==='GET') {
        const site=liquidSites.get(id);
        if (!site) return json(res,{error:'Arquivo ZIP indisponível.'},404);
        const file=await readFile(site.filename);
        res.writeHead(200,{'Content-Type':'application/zip','Content-Disposition':"attachment; filename*=UTF-8''"+encodeURIComponent(theme.name+'.zip')});
        return res.end(file);
      }
    }
    const themeRoute = /^\/api\/store-themes\/([a-z0-9-]+)(\/publish)?$/.exec(path);
    if (themeRoute && post) return json(res,themeRoute[2] ? storeThemes.publish(themeRoute[1]) : storeThemes.save(themeRoute[1],await body(req,2900000)));
    if (path === '/api/catalog' && req.method === 'GET') return json(res, {...catalog.read(),
      productTemplates:liquidSites.get(storeThemes.storefront().theme.id)?.productTemplates || []});
    if (path === '/api/catalog/import' && post) {
      const input = await body(req, 12500000);
      return json(res, catalog.importProducts(input.csv, input.preview === true));
    }
    if (path === '/api/catalog/product' && post) return json(res, catalog.saveProduct(await body(req, 12000000)));
    const settingsRoute = /^\/api\/catalog\/(editor|gateways|dominio)$/.exec(path);
    if (settingsRoute && post) return json(res, catalog.saveSettings(settingsRoute[1], await body(req, settingsRoute[1] === 'editor' ? 2900000 : 8192)));
    if (path === '/api/checkout' && post) {
      const input = await body(req);
      if (input.basket) {
        const ticket = typeof input.basket==='string' && db.prepare('SELECT * FROM theme_checkout_tickets WHERE id=?').get(input.basket);
        if (!ticket || Date.now()-ticket.created>86400000) return json(res,{error:'Este carrinho expirou. Volte à loja para continuar.'},400);
        const order=orders.get(ticket.id);
        const snapshot=JSON.parse(ticket.lines);
        const quote=order ? catalog.quote(ticket.id) : catalog.buildBasket(snapshot.lines || snapshot);
        if (!quote) return json(res,{error:'Carrinho indisponível.'},400);
        db.prepare('INSERT OR IGNORE INTO sessions VALUES (?,?,?,?)').run(ticket.id,snapshot.source || 'Loja Nimbus','','');
        if (!order) catalog.storeQuote(ticket.id,quote);
        res.setHeader('Set-Cookie','checkout='+ticket.id+'; Path=/; HttpOnly; SameSite=Lax; Max-Age=86400');
        record(ticket.id,'checkout_view');
        return json(res,{...quote,order:order?.id || null,orderAmount:order?.amount ?? null});
      }
      let session = cookie(req, 'checkout');
      const previousQuote = session ? catalog.quote(session) : null;
      const previousOrder = session ? orders.get(session) : null;
      const reuseReceipt = previousOrder && !input.fresh && (!input.productId || input.productId === previousQuote?.product.id);
      const quote = reuseReceipt && previousQuote ? previousQuote : catalog.buildQuote(input.productId);
      if (!session || !visits.get(session) || (!reuseReceipt && (previousOrder || previousQuote?.product.id !== quote.product.id))) {
        session = randomUUID();
        db.prepare('INSERT INTO sessions VALUES (?, ?, ?, ?)').run(session,
          String(input.source || 'Direto').slice(0, 100), String(input.campaign || '').slice(0, 100), String(input.click || '').slice(0, 512));
        res.setHeader('Set-Cookie', 'checkout=' + session + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=86400');
      }
      if (!reuseReceipt || !previousQuote) catalog.storeQuote(session, quote);
      record(session, 'checkout_view');
      const order = orders.get(session);
      return json(res, { ...quote, order: order?.id || null, orderAmount: order?.amount ?? null, variantId: order ? db.prepare('SELECT variant_id FROM order_product_variants WHERE order_id=?').get(order.id)?.variant_id : undefined });
    }
    if (path === '/api/checkout/event' && post) {
      const session = cookie(req, 'checkout');
      const { name } = await body(req);
      if (!visits.get(session || '') || !['checkout_start', 'validation_error', 'bump_selected'].includes(name)) return json(res, { error: 'Evento inválido.' }, 400);
      record(session, name);
      return json(res, { ok: true });
    }
    if (path === '/api/checkout/complete' && post) {
      const session = cookie(req, 'checkout');
      if (!visits.get(session || '')) return json(res, { error: 'Abra o checkout novamente.' }, 400);
      const { name, email, selectedBumps = [], method, variantId } = await body(req);
      if (typeof name !== 'string' || !name.trim() || typeof email !== 'string' || !/^\S+@\S+\.\S+$/.test(email) || email.length > 254) {
        record(session, 'validation_error');
        return json(res, { error: 'Informe um nome e um e-mail válidos.' }, 400);
      }
      let order = orders.get(session);
      if (!order) {
        const quote = catalog.quote(session) || catalog.storeQuote(session, catalog.buildQuote());
        if (!Array.isArray(selectedBumps) || selectedBumps.some(id => !quote.bumps.some(item => item.id === id))) return json(res, { error: 'Oferta adicional inválida.' }, 400);
        if (method && !quote.settings.methods.includes(method)) return json(res, { error: 'Meio de pagamento indisponível.' }, 400);
        const variants = quote.product.variants || [];
        const variant = variantId ? variants.find(item => item.id === variantId) : variants[0];
        if (variantId && !variant) return json(res, { error:'Variante inválida.' }, 400);
        order = { id: randomUUID(), variantId:variant?.id || '', amount: (variant?.price ?? quote.product.price) + quote.bumps.filter(item => selectedBumps.includes(item.id)).reduce((sum, item) => sum + item.price, 0) };
        db.exec('BEGIN');
        try {
          db.prepare('INSERT INTO orders VALUES (?, ?, ?, ?, ?)').run(order.id, session, name.trim().slice(0, 100), order.amount, new Date().toISOString());
          if (order.variantId) db.prepare('INSERT INTO order_product_variants VALUES (?,?)').run(order.id, order.variantId);
          record(session, 'checkout_start');
          record(session, 'payment_submit');
          record(session, 'order_completed', order);
          db.exec('COMMIT');
        } catch (error) {
          db.exec('ROLLBACK');
          throw error;
        }
      }
      return json(res, { id: order.id, amount: order.amount, variantId: order.variantId || db.prepare('SELECT variant_id FROM order_product_variants WHERE order_id=?').get(order.id)?.variant_id });
    }
    if (path === '/api/dashboard' && req.method === 'GET') {
      const days = [7, 30, 90].includes(Number(query.get('days'))) ? Number(query.get('days')) : 7;
      const since = new Date(Date.now() - (days - 1) * 86400000).toISOString().slice(0, 10);
      const daily = db.prepare('SELECT substr(created,1,10) AS day, count(*) total, sum(amount) revenue FROM orders WHERE created >= ? GROUP BY substr(created,1,10)').all(since);
      const counts = Object.fromEntries(tracked.map(name => [name, 0]));
      for (const row of db.prepare('SELECT name,count(*) total FROM events WHERE created >= ? GROUP BY name').all(since)) counts[row.name] = row.total;
      const events = db.prepare('SELECT e.name,e.created,e.delivery,s.source,s.campaign FROM events e JOIN sessions s ON s.id=e.session WHERE e.created >= ? ORDER BY e.created DESC,e.rowid DESC LIMIT 100').all(since);
      const recentOrders = db.prepare('SELECT o.id,o.customer,o.amount,o.created,s.source FROM orders o JOIN sessions s ON s.id=o.session WHERE o.created >= ? ORDER BY o.created DESC LIMIT 100').all(since);
      return json(res, { counts, daily, events, orders: recentOrders, days });
    }
    const identity = cookie(req, 'tiktok_session');
    const connection = connections.get(identity);
    if (path === '/api/tiktok/status' && req.method === 'GET') return json(res, {
      configured: tiktokReady, connected: Boolean(connection), accounts: connection?.accounts || [],
      eventsEnabled: Boolean(env.TIKTOK_PIXEL_ID && env.TIKTOK_EVENTS_TOKEN)
    });
    if (path === '/api/tiktok/connect' && post) {
      if (!tiktokReady) return json(res, { error: 'Configure o aplicativo TikTok for Business no .env para conectar.' }, 400);
      const auth = new URL(env.TIKTOK_AUTH_URL);
      if (auth.protocol !== 'https:' || !['business-api.tiktok.com', 'ads.tiktok.com'].includes(auth.hostname)) throw new Error('URL de autorização do TikTok inválida.');
      const id = identity || randomUUID();
      const state = randomUUID();
      pending.set(id, { state, expires: Date.now() + 600000 });
      setTimeout(() => { if (pending.get(id)?.state === state) pending.delete(id); }, 600000).unref();
      res.setHeader('Set-Cookie', 'tiktok_session=' + id + '; Path=/; HttpOnly; SameSite=Lax');
      auth.searchParams.set('state', state);
      return json(res, { authorization: auth.toString() });
    }
    if (path === '/api/tiktok/callback' && req.method === 'GET') {
      const request = pending.get(identity);
      const state = query.get('state') || '';
      pending.delete(identity);
      if (!request || Date.now() > request.expires || Buffer.byteLength(state) !== request.state.length ||
        !timingSafeEqual(Buffer.from(state), Buffer.from(request.state)) || !query.get('auth_code')) {
        return redirect(res, '/?tiktok=error#campanhas');
      }
      try {
        const access = await tik('oauth2/access_token', {
          data: { app_id: env.TIKTOK_APP_ID, secret: env.TIKTOK_APP_SECRET, auth_code: query.get('auth_code') }
        });
        connections.set(identity, { token: access.access_token, accounts: (access.advertiser_ids || []).map(String) });
        return redirect(res, '/#campanhas');
      } catch {
        return redirect(res, '/?tiktok=error#campanhas');
      }
    }
    if (path === '/api/tiktok/disconnect' && post) {
      connections.delete(identity);
      pending.delete(identity);
      return json(res, { ok: true });
    }
    if (path === '/api/tiktok/campaigns' && (post || req.method === 'GET')) {
      const input = post ? await body(req) : Object.fromEntries(query);
      const advertiser = String(input.advertiser || '');
      if (!connection?.accounts.includes(advertiser)) return json(res, { error: 'Selecione uma conta de anúncios autorizada.' }, 403);
      if (post) {
        if (!/^\d+$/.test(input.campaign) || !['ENABLE', 'DISABLE'].includes(input.status)) return json(res, { error: 'Alteração inválida.' }, 400);
        const result = await tik('campaign/status/update', { token: connection.token,
          data: { advertiser_id: advertiser, campaign_ids: [input.campaign], operation_status: input.status } });
        if (result.error_list?.length) throw new Error('O TikTok recusou a mudança de status.');
        return json(res, { ok: true });
      }
      const page = Math.max(1, Number.parseInt(input.page, 10) || 1);
      const result = await tik('campaign/get', { token: connection.token, params: { advertiser_id: advertiser, page, page_size: 20 } });
      return json(res, {
        pages: result.page_info?.total_page || 0,
        campaigns: (result.list || []).map(item => ({
          id: String(item.campaign_id), name: item.campaign_name, budget: item.budget,
          status: item.operation_status, delivery: item.secondary_status
        }))
      });
    }
    return json(res, { error: 'Página não encontrada.' }, 404);
  } catch (error) {
    if (Number.isInteger(error.status)) return json(res, { error: error.message }, error.status);
    console.error(error.message);
    return json(res, { error: error.message.startsWith('O TikTok') ? error.message : 'Não foi possível concluir a operação.' }, 500);
  }
}
if(!hosted)createServer(handler).listen(port, 'localhost', () => console.log('Checkouter disponível em ' + origin));

















