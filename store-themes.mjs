import { randomUUID } from 'node:crypto';
import { productHandle } from './liquid-store.mjs';

const defaults = {
  logo:'', storeName:'Minha loja', announcement:'', heading:'Conheça nossos produtos',
  subtitle:'', button:'Ver catálogo', heroImage:'', accent:'#222222',
  background:'#f6f5f3', text:'#191919', showAnnouncement:true, showBanner:true, showCatalog:true
};
const fail = (message,status=400) => { throw Object.assign(new Error(message),{status}); };
const text = (value,limit) => typeof value === 'string' ? value.trim().slice(0,limit) : '';
const color = (value,fallback) => /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
const validImage = value => /^https:\/\/[^\s<>"']{1,1500}$/i.test(value) || (value.length <= 1400000 && /^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+=*$/i.test(value));

function normalize(input={}) {
  const heroImage = typeof input.heroImage === 'string' ? input.heroImage.trim() : '';
  const logo = typeof input.logo === 'string' ? input.logo.trim() : '';
  if (logo && !validImage(logo)) fail('Use uma imagem válida para o logo.');
  if (heroImage && !validImage(heroImage)) fail('Use uma URL HTTPS ou uma imagem PNG, JPEG, WebP ou GIF de até 1 MB.');
  return {
    customCss:typeof input.customCss === 'string' ? input.customCss.slice(0,50000) : '',
    logo, storeName:text(input.storeName,100) || defaults.storeName,
    announcement:text(input.announcement,140), heading:text(input.heading,150) || defaults.heading,
    subtitle:text(input.subtitle,450), button:text(input.button,60) || defaults.button, heroImage,
    accent:color(input.accent,defaults.accent), background:color(input.background,defaults.background), text:color(input.text,defaults.text),
    liquidSections:Object.fromEntries(Object.entries(input.liquidSections || {}).slice(0,100)
      .filter(([id,fields])=>/^[a-zA-Z0-9_-]{1,100}$/.test(id) && fields && typeof fields==='object')
      .map(([id,fields])=>[id,Object.fromEntries(Object.entries(fields).slice(0,100)
        .filter(([key,value])=>/^[a-zA-Z0-9_-]{1,90}$/.test(key) && ['string','number','boolean'].includes(typeof value))
        .map(([key,value])=>[key,typeof value==='string' ? value.slice(0,1200) : value]))])),
    showAnnouncement:input.showAnnouncement !== false, showBanner:input.showBanner !== false, showCatalog:input.showCatalog !== false
  };
}

export function createStoreThemes(db,catalog) {
  db.exec(`CREATE TABLE IF NOT EXISTS store_themes (id TEXT PRIMARY KEY, name TEXT NOT NULL, config TEXT NOT NULL, published INTEGER NOT NULL DEFAULT 0, updated TEXT NOT NULL);
    CREATE UNIQUE INDEX IF NOT EXISTS store_one_theme ON store_themes(published) WHERE published=1;
    CREATE TABLE IF NOT EXISTS store_visits (id TEXT PRIMARY KEY, device TEXT NOT NULL, created TEXT NOT NULL);`);
  const time = () => new Date().toISOString();
  const insert = db.prepare('INSERT INTO store_themes VALUES (?,?,?,?,?)');
  if (!db.prepare('SELECT 1 FROM store_themes LIMIT 1').get()) insert.run('padrao','Tema padrão',JSON.stringify(defaults),1,time());
  const liquidIds=new Set(['nimbus']);
  db.exec('CREATE TABLE IF NOT EXISTS store_theme_seeds (id TEXT PRIMARY KEY)');
  const format = ({config,published,...row}) => ({...row,config:JSON.parse(config),published:Boolean(published),engine:liquidIds.has(row.id)?'liquid':'native'});
  function registerLiquid(id) { liquidIds.add(id); }
  function addLiquid(id,name) {
    liquidIds.add(id);
    if (!db.prepare('SELECT 1 FROM store_themes WHERE id=?').get(id)) insert.run(id,name,JSON.stringify(defaults),0,time());
    return get(id);
  }
  const previewLiquid=(id,name)=>({id,name,config:defaults,published:false,engine:'liquid'});
  function seedLiquid(id,name) {
    if (db.prepare('SELECT 1 FROM store_theme_seeds WHERE id=?').get(id)) return;
    addLiquid(id,name);
    db.prepare('INSERT INTO store_theme_seeds VALUES (?)').run(id);
  }
  function get(id) {
    const row = db.prepare('SELECT * FROM store_themes WHERE id=?').get(id);
    if (!row) fail('Tema não encontrado.',404);
    return format(row);
  }
  const listing = () => db.prepare('SELECT * FROM store_themes ORDER BY published DESC, updated DESC').all().map(format);
  const publicProducts = () => catalog.read().products.filter(item => item.active && item.type === 'principal').map(item => ({
    id:item.id,name:item.name,handle:productHandle(item),templateSuffix:item.templateSuffix || '',price:item.variants?.[0]?.price ?? item.price, image:item.images?.[0] || ''
  }));
  function create(input) {
    if (listing().length >= 30) fail('O limite é de 30 temas.');
    const name = text(input.name,85);
    if (!name) fail('Informe o nome do tema.');
    const id = randomUUID();
    insert.run(id,name,JSON.stringify(normalize(input.config || defaults)),0,time());
    return get(id);
  }
  function rename(id,name) {
    const value=text(name,85);
    if (!value) fail('Informe o nome do tema.');
    get(id);
    db.prepare('UPDATE store_themes SET name=?,updated=? WHERE id=?').run(value,time(),id);
    return get(id);
  }
  function duplicate(id,source) {
    const current=get(id);
    if (listing().length>=30) fail('O limite é de 30 temas.');
    const copy=randomUUID();
    if (source) liquidIds.add(copy);
    const config={...current.config,...(source && {librarySource:source})};
    insert.run(copy,(current.name+' (cópia)').slice(0,85),JSON.stringify(config),0,time());
    return get(copy);
  }
  function removeDraft(id) {
    if (!db.prepare('DELETE FROM store_themes WHERE id=? AND published=0').run(id).changes) {
      get(id);
      fail('O tema publicado não pode ser excluído.',409);
    }
    return {ok:true};
  }
  function save(id,input) {
    const current = get(id);
    const name = text(input.name,85) || current.name;
    if (!input.config || typeof input.config !== 'object' || Array.isArray(input.config)) fail('Configuração inválida.');
    db.prepare('UPDATE store_themes SET name=?, config=?, updated=? WHERE id=?').run(name,JSON.stringify({...normalize(input.config),...(current.config.librarySource && {librarySource:current.config.librarySource})}),time(),id);
    return get(id);
  }
  function publish(id) {
    get(id);
    db.exec('BEGIN');
    try {
      db.prepare('UPDATE store_themes SET published=0 WHERE published=1 AND id<>?').run(id);
      db.prepare('UPDATE store_themes SET published=1,updated=? WHERE id=?').run(time(),id);
      db.exec('COMMIT');
    } catch (error) { db.exec('ROLLBACK'); throw error; }
    return get(id);
  }
  function visit(input) {
    if (!/^[a-f0-9-]{36}$/i.test(input.id) || !['desktop','mobile'].includes(input.device)) fail('Sessão inválida.');
    db.prepare('INSERT OR IGNORE INTO store_visits VALUES (?,?,?)').run(input.id,input.device,time());
  }
  function stats() {
    const since = new Date(Date.now()-30*86400000).toISOString();
    return db.prepare('SELECT device, count(*) total FROM store_visits WHERE created>=? GROUP BY device').all(since);
  }
  return { registerLiquid, addLiquid, seedLiquid, previewLiquid, get, listing, create, rename, duplicate, removeDraft, save, publish, visit, stats, publicProducts,
    storefront:() => ({theme:format(db.prepare('SELECT * FROM store_themes WHERE published=1').get()),products:publicProducts()}) };
}





