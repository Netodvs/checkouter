import { randomUUID } from 'node:crypto';
import { parseShopifyProducts } from './shopify-products.mjs';

const defaults = {
  products: [{ id: 'demo', name: 'Produto de demonstração', price: 12990, type: 'principal', active: true, parent: '' }],
  settings: { domain: '', gateway: 'simulador', methods: ['cartao'], style: 'loja', title: '', banner: '', image: '' }
};
const methods = ['cartao', 'pix', 'boleto'];
const asset = /^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/;
const fail = message => { throw Object.assign(new Error(message), { status: 400 }); };

export function createCatalog(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS catalog (id INTEGER PRIMARY KEY CHECK(id=1), value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS checkout_quotes (session TEXT PRIMARY KEY, value TEXT NOT NULL);`);
  const get = db.prepare('SELECT value FROM catalog WHERE id=1');
  const save = db.prepare('INSERT INTO catalog VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET value=excluded.value');
  const quotes = db.prepare('SELECT value FROM checkout_quotes WHERE session=?');
  const writeQuote = db.prepare('INSERT INTO checkout_quotes VALUES (?, ?) ON CONFLICT(session) DO UPDATE SET value=excluded.value');
  const read = () => {
    const result = get.get();
    return result ? JSON.parse(result.value) : structuredClone(defaults);
  };
  const store = data => { save.run(JSON.stringify(data)); return data; };
  const string = (value, limit) => typeof value === 'string' ? value.trim().slice(0,limit) : '';
  const validPrice = value => Number.isSafeInteger(value) && value >= 0 && value <= 100000000;
  const validStock = value => Number.isSafeInteger(value) && Math.abs(value) <= 99999999 ? value : null;
  const cleanImage = value => typeof value === 'string' && ((value.length <= 1500 && /^https?:\/\/[^\s]+$/i.test(value)) || (value.length <= 1400000 && asset.test(value))) ? value : '';
  function saveProduct(input) {
    const state = read();
    const existing = input.id && state.products.find(item => item.id === input.id);
    if (input.id && !existing) fail('Produto não encontrado.');
    const name = typeof input.name === 'string' ? input.name.trim() : '';
    if (!name || name.length > 255 || !validPrice(input.price)) fail('Informe um nome e um preço válido.');
    if (!['principal', 'bump'].includes(input.type)) fail('Tipo de produto inválido.');
    const id = existing?.id || randomUUID();
    const parent = input.type === 'bump' ? input.parent : '';
    if (input.type === 'bump' && !state.products.some(item => item.id === parent && item.id !== id && item.type === 'principal')) fail('Vincule o order bump a um produto principal.');
    if (input.type === 'bump' && state.products.some(item => item.parent === id)) fail('Mova os order bumps vinculados antes de alterar o tipo deste produto.');
    const status = ['active','draft','archived'].includes(input.status) ? input.status : input.active === true ? 'active' : 'draft';
    const variants = Array.isArray(input.variants) ? input.variants.slice(0,2048).map(item => {
      if (!validPrice(item.price) || !string(item.name,250)) fail('Informe o nome e o preço de cada variante.');
      return { id:typeof item.id === 'string' && /^[a-f0-9-]{36}$/i.test(item.id) ? item.id : randomUUID(),
        name:string(item.name,250), sku:string(item.sku,100), price:item.price, stock:validStock(item.stock), image:cleanImage(item.image),
        options:Array.isArray(item.options) ? item.options.slice(0,3).map(option => ({ name:string(option.name,80), value:string(option.value,100) })).filter(option => option.name && option.value) : [] };
    }) : existing?.variants || [];
    if (new Set(variants.map(item => item.id)).size !== variants.length) fail('Há variantes duplicadas.');
    const product = { ...existing, id, name, price:input.price, type:input.type, parent, status, active:status === 'active',
      templateSuffix:Object.hasOwn(input,'templateSuffix') && /^[\w-]{0,100}$/.test(String(input.templateSuffix)) ? String(input.templateSuffix) : existing?.templateSuffix || '',
      description:string(input.description ?? existing?.description,30000), category:string(input.category ?? existing?.category,200),
      vendor:string(input.vendor ?? existing?.vendor,150), productType:string(input.productType ?? existing?.productType,150),
      tags:Array.isArray(input.tags) ? input.tags.map(tag=>string(tag,80)).filter(Boolean).slice(0,80) : existing?.tags || [],
      images:Array.isArray(input.images) ? [...new Set(input.images.map(cleanImage).filter(Boolean))].slice(0,30) : existing?.images || [],
      stock:Object.hasOwn(input,'stock') ? validStock(input.stock) : existing?.stock ?? null, variants };
    state.products = existing ? state.products.map(item => item.id === id ? product : item) : [...state.products, product];
    return store(state);
  }
  function importProducts(csv, preview) {
    const state = read();
    const current = new Set(state.products.map(item => item.shopifyHandle).filter(Boolean));
    const { products, issues } = parseShopifyProducts(csv);
    const fresh = products.filter(item => !current.has(item.shopifyHandle));
    if (!preview && fresh.length) store({ ...state, products:[...state.products,...fresh] });
    return { count:fresh.length, skipped:products.length-fresh.length, issues,
      samples:fresh.slice(0,12).map(item => ({ id:item.id, name:item.name, handle:item.shopifyHandle, variants:item.variants.length, price:item.price })) };
  }
  function saveSettings(area, input) {
    const data = read();
    const settings = data.settings;
    if (area === 'editor') {
      if (!['loja', 'compacto'].includes(input.style)) fail('Estilo inválido.');
      settings.style = input.style;
      settings.title = typeof input.title === 'string' ? input.title.trim().slice(0, 100) : '';
      settings.accent = /^#[0-9a-f]{6}$/i.test(input.accent) ? input.accent : '';
      settings.payLabel = typeof input.payLabel === 'string' ? input.payLabel.trim().slice(0,60) : '';
      for (const key of ['banner', 'image', 'logo']) {
        const value = input[key] ?? settings[key] ?? '';
        if (typeof value !== 'string' || value.length > 1400000 || (value && !asset.test(value))) fail('Use uma imagem PNG, JPEG, WebP ou GIF de até 1 MB.');
        settings[key] = value;
      }
    }
    if (area === 'gateways') {
      if (input.gateway !== 'simulador' || !Array.isArray(input.methods) || !input.methods.length || input.methods.some(method => !methods.includes(method))) fail('Selecione pelo menos um meio de pagamento.');
      settings.gateway = input.gateway;
      settings.methods = [...new Set(input.methods)];
    }
    if (area === 'dominio') {
      const domain = typeof input.domain === 'string' ? input.domain.trim().toLowerCase() : '';
      if (domain && (domain.length > 253 || !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(domain))) fail('Informe apenas um domínio, por exemplo checkout.sualoja.com.');
      settings.domain = domain;
    }
    return store(data);
  }
  function buildQuote(productId) {
    const { products, settings } = read();
    const active = products.filter(item => item.type === 'principal' && item.active);
    const product = productId ? active.find(item => item.id === productId) : active[0];
    if (!product) fail('Este produto está indisponível. Ative um produto principal para abrir o checkout.');
    return {
      product: { ...product, currency: 'BRL' },
      bumps: products.filter(item => item.type === 'bump' && item.active && item.parent === product.id),
      settings
    };
  }
  function buildBasket(lines) {
    if (!Array.isArray(lines) || !lines.length || lines.length>50) fail('Carrinho inválido.');
    const {products,settings}=read();
    const items=lines.map(line=>{
      const product=products.find(item=>item.id===line.productId && item.active && item.type==='principal');
      if (!product || !Number.isInteger(line.quantity) || line.quantity<1 || line.quantity>99) fail('Um produto do carrinho está indisponível.');
      const variant=product.variants?.find(item=>item.id===line.variantId);
      if (product.variants?.length && !variant) fail('Uma variante do carrinho está indisponível.');
      const stock=variant ? variant.stock : product.stock;
      if (stock!=null && stock<line.quantity) fail('O estoque de um item do carrinho mudou.');
      return {name:product.name,variant:variant?.name || '',quantity:line.quantity,price:variant?.price ?? product.price,image:variant?.image || product.images?.[0] || ''};
    });
    return {product:{id:'basket',name:'Carrinho da loja',price:items.reduce((sum,line)=>sum+line.price*line.quantity,0),currency:'BRL',lines:items},bumps:[],settings};
  }
  function storeQuote(session, quote) {
    const { product, bumps, settings } = quote;
    writeQuote.run(session, JSON.stringify({ product, bumps, settings: { methods: settings.methods } }));
    return quote;
  }
  return { read, saveProduct, importProducts, saveSettings, buildQuote, buildBasket, storeQuote, quote: session => {
    const row = quotes.get(session);
    if (!row) return null;
    const quote = JSON.parse(row.value);
    return { ...quote, settings: { ...read().settings, methods: quote.settings.methods } };
  } };
}






