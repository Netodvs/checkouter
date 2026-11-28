import AdmZip from 'adm-zip';
import { Drop, Liquid } from 'liquidjs';
import { existsSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { renderSternify, sternifyCss, sternifyMediaScript, sternifyType } from './sternify-blocks.mjs';

const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const slug=v=>String(v??'').normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
export const productHandle=item=>item.shopifyHandle||slug(item.name)||item.id;
const mime={css:'text/css',js:'text/javascript',gif:'image/gif',png:'image/png',svg:'image/svg+xml',jpg:'image/jpeg',webp:'image/webp',woff2:'font/woff2'};
const amount=(v,currency=true)=>new Intl.NumberFormat('pt-BR',currency?{style:'currency',currency:'BRL'}:{minimumFractionDigits:2}).format((Number(v)||0)/100);
const image=(src,index=0)=>{
  const picture={src,url:src,id:index+1,position:index+1,width:900,height:900,aspect_ratio:1};
  return {...picture,media_type:'image',preview_image:picture};
};
const imageUrl=value=>value?.src || value?.url ||
  (typeof value==='string' && /^(?:https?:\/\/|\/\/|\/(?!\/)|data:image\/)/i.test(value) ? value : '');
function bundleThemeResources(html) {
  const resources={stylesheet:new Set(),javascript:new Set()};
  const markup=html.replace(/<template data-checkouter-resource="(stylesheet|javascript)">([\s\S]*?)<\/template>/g,
    (_match,type,source)=>{resources[type].add(source.trim());return '';});
  const styles=[...resources.stylesheet].filter(Boolean).map(source=>'<style>'+source+'</style>').join('');
  const scripts=[...resources.javascript].filter(Boolean).map(source=>'<script>'+source+'</script>').join('');
  return markup.replace(/<\/head>/i,()=>styles+'</head>').replace(/<\/body>/i,()=>scripts+'</body>');
}

class ThemeColor extends Drop {
  constructor(value){super();this.value=value;}
  valueOf(){return this.value;}
  get rgb(){return this.value.slice(1).match(/.{2}/g).map(value=>parseInt(value,16)).join(' ');}
  get red(){return parseInt(this.value.slice(1,3),16);}
  get green(){return parseInt(this.value.slice(3,5),16);}
  get blue(){return parseInt(this.value.slice(5,7),16);}
  get alpha(){return 1;}
}
const withColors=values=>Object.fromEntries(Object.entries(values).map(([key,value])=>[
  key, typeof value==='string' && /^#[0-9a-f]{6}$/i.test(value) ? new ThemeColor(value) : value
]));
const placeholders=Object.fromEntries([1,2].map(number=>['lifestyle-'+number,
  readFileSync(new URL('./theme-assets/lifestyle-'+number+'.jpg',import.meta.url))]));

export function loadLiquidTheme(filename, assetsOrigin) {
  const zip=new AdmZip(readFileSync(filename));
  const files=new Map();
  let size=0;
  const archive=zip.getEntries();
  const layout=archive.find(file=>!file.isDirectory&&file.entryName.endsWith('layout/theme.liquid'));
  const prefix=layout?.entryName.slice(0,-'layout/theme.liquid'.length) || '';
  for(const file of archive){
    if(!file.entryName.startsWith(prefix))continue;
    const name=file.entryName.slice(prefix.length);
    if(file.isDirectory || !/^(assets|snippets|sections|templates|locales|layout|config|blocks)\/[\w./-]+$/.test(name) || name.split('/').some(x=>x==='..'))continue;
    size+=file.header.size;
    if(size>40000000 || files.size>1200)throw new Error('Tema excede o limite de leitura.');
    files.set(name,file.getData());
  }
  const importedPath=assetsOrigin || new URL('./theme-assets/st-beauty/',import.meta.url);
  let importedImages={};
  let importedVideos={};
  let importedPosters={};
  if (/[\\/]nimbus\.zip$/i.test(filename)) {
    const importedArchive=new URL('theme.zip',importedPath);
    if (existsSync(importedArchive)) {
      for (const entry of new AdmZip(readFileSync(importedArchive)).getEntries()) {
        if (/^(?:sections\/st_[\w-]+\.liquid|templates\/product\.st-beauty\.json|config\/st-beauty\.json)$/.test(entry.entryName)) {
          files.set(entry.entryName,entry.getData());
        }
      }
      const imageIndex=new URL('images.json',importedPath);
      if (existsSync(imageIndex)) importedImages=JSON.parse(readFileSync(imageIndex,'utf8'));
      const videoIndex=new URL('videos.json',importedPath);
      if (existsSync(videoIndex)) importedVideos=JSON.parse(readFileSync(videoIndex,'utf8'));
      const posterIndex=new URL('posters.json',importedPath);
      if (existsSync(posterIndex)) importedPosters=JSON.parse(readFileSync(posterIndex,'utf8'));
      for(const name of ['paypal','visa','master','maestro','apple_pay','google_pay','american_express','unionpay']){
        const icon=new URL('payment-icons/'+name+'.svg',importedPath);
        if (existsSync(icon)) files.set('assets/st-payment-'+name+'.svg',readFileSync(icon));
      }
    }
  }
  const raw=n=>files.get(n)?.toString('utf8') || '';
  const read=n=>{
    try {
      let value=raw(n).trim();
      if(value.startsWith('/*'))value=value.slice(value.indexOf('*'+'/')+2);
      return JSON.parse(value);
    } catch {return null;}
  };
  if(!raw('layout/theme.liquid') || (!read('templates/index.json') && !raw('templates/index.liquid')))throw new Error('ZIP sem tema Shopify válido.');
  const schema=read('config/settings_schema.json')||[];
  const fields=schema.flatMap(g=>g.settings||[]);
  const defaultSettings=fields=>Object.fromEntries((fields||[]).filter(x=>x.id&&x.default!==undefined).map(x=>[x.id,x.default]));
  const font={family:'Arial',fallback_families:'sans-serif',style:'normal',weight:400,'system?':true};
  const savedSettings=read('config/settings_data.json')?.current || {};
  const settings={...defaultSettings(fields),...savedSettings};
  for(const field of fields)if(field.type==='font_picker')settings[field.id]=font;
  const pt=read('locales/pt-BR.json')||read('locales/pt-PT.json')||{};
  const en=read('locales/en.default.json')||{};
  const schemas=new Map();
  const templateSchema=file=>{
    if(!schemas.has(file)){
      try{schemas.set(file,JSON.parse(raw(file).match(/{%-?\s*schema\s*-?%}([\s\S]*?){%-?\s*endschema\s*-?%}/)?.[1]||'{}'));}
      catch{schemas.set(file,{});}
    }
    return schemas.get(file);
  };
  const transform=s=>s
    .replace(/{{-?\s*-?}}/g,'')
    .replace(/{%-?\s*else\s+if\s+([^%]+)%}/g,'{% elsif $1%}')
    .replace(/{%-?\s*render\s+block\s*-?%}/g,'{{ theme_static_blocks[block.id] }}')
    .replace(/{%-?\s*liquid\b([\s\S]*?)-?%}/g,(_all,body)=>'{% liquid '+body
      .replace(/^[ \t]*comment[ \t]*\r?\n[\s\S]*?^[ \t]*endcomment[ \t]*$/gm,'')
      .split(/\r?\n/).map(line=>line
      .replace(/^\s*render\s+block\s*$/,'echo theme_static_blocks[block.id]')
      .replace(/^\s*sections?\s+['"]([\w-]+)['"]\s*$/,'echo rendered_sections["$1"]')
      .replace(/^\s*content_for\s+['"]blocks['"]\s*$/,'echo theme_blocks_html')
      .replace(/^\s*content_for\s+['"]block['"][^\n]*?\bid:\s*['"]([\w-]+)['"][^\n]*$/,'echo theme_static_blocks["$1"]')
      .replace(/^\s*paginate\s+.*$/,'assign paginate = checkouter_paginate')
      .replace(/^\s*endpaginate\s*$/,'')
      .replace(/^\s*form\s+['"]([\w_]+)['"].*$/,"echo '<form method=\"post\" action=\"/unsupported-form\">'")
      .replace(/^\s*endform\s*$/,"echo '</form>'")
      .replace(/^\s*assign\s+(?:assign\s+|=\s*)/,'assign ')).join('\n')+'%}')
    .replace(/{%-?\s*content_for\s+['"]blocks['"]\s*-?%}/g,'{{ theme_blocks_html }}')
    .replace(/{%-?\s*content_for\s+['"]block['"][^%]*?\bid:\s*['"]([\w-]+)['"][^%]*%}/g,(_m,id)=>'{{ theme_static_blocks["'+id+'"] }}')
    .replace(/{%-?\s*schema\s*-?%}[\s\S]*?{%-?\s*endschema\s*-?%}/g,'')
    .replace(/{%-?\s*(javascript|stylesheet)\s*-?%}([\s\S]*?){%-?\s*end\1\s*-?%}/g,
      (_match,type,source)=>'{% raw %}<template data-checkouter-resource="'+type+'">'+source+'</template>{% endraw %}')
    .replace(/{%-?\s*sections?\s+['"]([\w-]+)['"]\s*-?%}/g,(_m,key)=>`{{ rendered_sections['${key}'] }}`)
    .replace(/{%-?\s*form\s+['"]([\w_]+)['"][^%]*-?%}/g,(_m,key)=>`<form method="post" action="${key==='product'?'/cart/add':key==='cart'?'/cart':'/unsupported-form'}">`)
    .replace(/{%-?\s*endform\s*-?%}/g,'</form>')
    .replace(/{%-?\s*paginate\s+[^%]+%}/g,'{% assign paginate = checkouter_paginate %}').replace(/{%-?\s*endpaginate\s*-?%}/g,'')
    .replace(/{%-?\s*style\s*-?%}/g,'<style>').replace(/{%-?\s*endstyle\s*-?%}/g,'</style>').replace(/{%-?\s*layout\s+[^%]+%}/g,'');
  const sources=new Map([...files.keys()].filter(n=>n.endsWith('.liquid')).map(n=>{
    let source=raw(n);
    if (n==='sections/st_product-information.liquid') source=source.replace(
      'divided_by: current_variant.compare_at_price','divided_by: current_variant.compare_at_price | round');
    if (n==='sections/st_stats-benefits.liquid') source=source.replace(
      /(data-number-value="{{ block.settings.number }}"\s*>\s*)0/, '$1{{ block.settings.number }}');
    if (n==='sections/st_footer.liquid') source=source.replaceAll('linklists[block.settings.menu].links','block.settings.menu.links');
    return [n,transform(source)];
  }));
  const fs={sep:'/',resolve:(root,file,ext)=>root+'/'+String(file ?? '')+(String(file ?? '').endsWith(ext)?'':ext),dirname:file=>file.slice(0,file.lastIndexOf('/')),
    contains:(root,file)=>file.startsWith(root+'/'),exists:async file=>sources.has(file),existsSync:file=>sources.has(file),
    readFile:async file=>sources.get(file),readFileSync:file=>sources.get(file)};
  const liquid=new Liquid({root:['snippets'],partials:['snippets'],extname:'.liquid',fs,cache:200,relativeReference:false});
  const lookup=(obj,key)=>String(key).split('.').reduce((v,k)=>v?.[k],obj);
  const filters={
    t:(key,...args)=>{const v=lookup(pt,key)??lookup(en,key);return (typeof v==='string'?v:typeof v?.other==='string'?v.other:'').replace(/\{\{\s*(\w+)\s*\}\}/g,(_m,k)=>args.find(a=>Array.isArray(a)&&a[0]===k)?.[1]??'');},
    asset_url:v=>'/theme-assets/'+encodeURIComponent(v),
    stylesheet_tag:v=>'<link rel="stylesheet" href="'+esc(v)+'">',
    image_url:imageUrl,
    img_url:imageUrl,
    image_tag:(v,...args)=>{
      if (!v) return '';
      const options=Object.fromEntries(args.filter(Array.isArray));
      const attributes=['alt','loading','class','width','height','sizes','fetchpriority'].flatMap(key=>{
        const value=options[key] ?? (key==='alt'?'':key==='loading'?'lazy':null);
        return value==null ? [] : [' '+key+'="'+esc(value)+'"'];
      }).join('');
      return '<img src="'+esc(v)+'"'+attributes+'>';
    },
    font_modify:v=>v||font,font_face:()=>'',font_url:()=>'',
    money:v=>amount(v),money_with_currency:v=>amount(v),money_without_trailing_zeros:v=>amount(v),money_without_currency:v=>amount(v,false),
    handle:slug,handleize:slug,payment_button:()=>'',payment_type_svg_tag:()=>'',color_brightness:()=>255,
    item_count_for_variant:(items,id)=>Array.isArray(items)?items.filter(x=>String(x.variant_id)===String(id)).reduce((sum,x)=>sum+x.quantity,0):0,
    placeholder_svg_tag:(name,cls)=>Object.hasOwn(placeholders,name) ? '<svg class="'+esc(cls)+'" viewBox="0 0 1600 800" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect width="1600" height="800" fill="#ddd"/><image href="/theme-assets/'+name+'.jpg" width="1600" height="800" opacity=".72" preserveAspectRatio="xMidYMid slice"/></svg>' : '<svg class="'+esc(cls)+'" viewBox="0 0 320 200" role="presentation"><rect width="320" height="200" fill="#efefef"/><path d="M32 165l72-68 48 42 56-66 80 92" fill="none" stroke="#c5c5c5" stroke-width="3"/></svg>'
  };
  for(const [key,filter] of Object.entries(filters))liquid.registerFilter(key,filter);
  const parsed=new Map();
  function render(file,context){
    if(!sources.has(file))return Promise.resolve('');
    if(!parsed.has(file))parsed.set(file,liquid.parse(sources.get(file),file));
    return liquid.render(parsed.get(file),context,{globals:context});
  }
  function resolve(values,rules,context){
    const data={...defaultSettings(rules),...values};
    if(context.brandLogo) for(const field of rules || []) if(field.type==='image_picker' && /^(?:logo|logo_image|header_logo|image_logo|mobile_logo|logo_mobile)$/.test(field.id)) data[field.id]=context.brandLogo;
    for(const field of rules||[]){
      const value=data[field.id];
      if(context.importedImages && field.type==='url' && value==='shopify://collections') {
        data[field.id]=field.id.endsWith('_url') && /^(facebook|instagram|youtube|tiktok)_/.test(field.id) ? '' : '/collections';
      }
      if(field.type==='collection')data[field.id]=context.collections[value]||context.collections.all;
      if(field.type==='product')data[field.id]=context.all_products[value]||context.product||context.collections.all.products[0];
      if(field.type==='link_list')data[field.id]=context.linklists[value]||context.linklists['main-menu'];
      if(field.type==='image_picker'&&typeof value==='string'&&value.startsWith('shopify:')) {
        const url=context.importedImages?.[value.split('/').at(-1)];
        if (url) data[field.id]=image(url);
        else delete data[field.id];
      }
    }
    return withColors(data);
  }
  async function renderBlocks(data,context,depth=0){
    if(depth>8)return {theme_blocks_html:'',theme_static_blocks:{}};
    const ordering=data.block_order || Object.keys(data.blocks || {});
    const staticBlocks={};
    const output=await Promise.all(ordering.map(async id=>{
      const item=data.blocks?.[id];
      const app=sternifyType(item?.type);
      if (app && !item.disabled && context.importedImages) {
        staticBlocks[id]=renderSternify(app,item.settings || {},context);
        return '';
      }
      if(!item || item.disabled || !/^[\w-]+$/.test(item.type||''))return '';
      const file='blocks/'+item.type+'.liquid';
      if(!sources.has(file))return '';
      const schema=templateSchema(file);
      try {
        const scope={...context,...await renderBlocks(item,context,depth+1),block:{
          id,type:item.type,settings:resolve(item.settings,schema.settings,context),shopify_attributes:''
        }};
        const html=await render(file,scope);
        staticBlocks[id]=html;
        return item.static ? '' : html;
      }catch(error){console.warn('Liquid bloco:',file,error.message.split('\n')[0]);return '';}
    }));
    return {theme_blocks_html:output.join(''),theme_static_blocks:staticBlocks};
  }
  async function section(id,data,context){
    const file='sections/'+data.type+'.liquid';
    const schema=templateSchema(file);
    const blocks=(data.block_order||Object.keys(data.blocks||{})).flatMap(key=>{
      const item=data.blocks?.[key];
      if (!item || item.disabled) return [];
      const app=sternifyType(item.type);
      if (item.type.startsWith('shopify://apps/') && !(app && context.importedImages)) return [];
      return [{id:key,type:app?'@app':item.type,settings:resolve({...item.settings,...context.sectionValues?.[id+"--"+key]},schema.blocks?.find(x=>x.type===item.type)?.settings,context),shopify_attributes:''}];
    });
    try{
      const value={id,type:data.type,index:context.sectionIndex||1,location:'template',settings:resolve({...data.settings,...context.sectionValues?.[id]},schema.settings,context),blocks};
      const scope={...context,section:value};
      const html=await render(file,{...scope,...await renderBlocks(data,scope)});
      const tag=/^(section|header|footer|aside|main|div)$/.test(schema.tag)?schema.tag:'div';
      return '<'+tag+' id="shopify-section-'+esc(id)+'" class="shopify-section '+esc([schema.class,context.groupClass].filter(Boolean).join(' '))+'">'+html+'</'+tag+'>';
    }catch(error){console.warn('Liquid:',file,error.message.split('\n')[0]);return '';}
  }
  const getTemplate=n=>read('templates/'+n+'.json')||read('templates/404.json');
  const hasTemplate=n=>sources.has('templates/'+n+'.liquid') || files.has('templates/'+n+'.json');
  const importedProduct=hasTemplate('product.st-beauty') && existsSync(new URL('product.json',importedPath))
    ? JSON.parse(readFileSync(new URL('product.json',importedPath),'utf8')) : null;
  const productTemplates=[...new Set([...files.keys()].flatMap(name=>{
    const match=/^templates\/product(?:\.([\w-]+))?\.(?:json|liquid)$/.exec(name);
    return match ? [match[1] || ''] : [];
  }))].sort().map(suffix=>({suffix,previewHandle:suffix==='st-beauty' && importedProduct ? productHandle(importedProduct) : null}));
  const legacyIndex={order:savedSettings.content_for_index,sections:savedSettings.sections || {}};
  const staticSections=source=>[...source.matchAll(/{%-?\s*section\s+['"]([\w-]+)['"]\s*-?%}/g)].map(match=>match[1]);
  const group=async (source,context)=>(await Promise.all((source?.order||[]).map((id,index)=>{
    const data=source.sections[id];return data&&!data.disabled?section(id,data,{...context,sectionIndex:index+1}):'';
  }))).join('');
  async function page(template,context,overrides={},requested=[]){
    const legacy=sources.has('templates/'+template+'.liquid');
    const imported=template==='product.st-beauty';
    let base=legacy?null:getTemplate(template);
    if (imported && base) {
      const sampleSections=new Set(['press_strip','ugc_reviews','customer_stories']);
      base={...base,order:base.order.filter(id=>!sampleSections.has(id) &&
        (id!=='related_products' || context.recommendations?.products?.length))};
    }
    const names=[...files.keys()].filter(name=>/^sections\/[\w-]+\.json$/.test(name) && read(name)?.sections).map(name=>name.slice(9,-5));
    const groups=names.map(name=>imported && name==='footer-group' && base?.order.includes('footer')
      ? null : read('sections/'+name+'.json'));
    const originalLogo=template==='product.st-beauty' && importedImages['Logo_LissGlow_em_Rose_Gold.png'];
    const logoUrl=overrides.logo ? '/theme-logo' : originalLogo;
    const brandLogo=logoUrl ? {...image(logoUrl),width:600,height:200,aspect_ratio:3,alt:originalLogo?'LissGlow':context.shop.name} : null;
    const importedContext=template==='product.st-beauty' ? {importedImages,importedVideos,importedPosters} : {};
    const scope={...context,...importedContext,template:template.split('.')[0],brandLogo,sectionValues:overrides.sections,
      settings:resolve({...settings,...(template==='product.st-beauty' && read('config/st-beauty.json')?.current),...overrides.globals},fields,{...context,brandLogo,...importedContext})};
    if(requested.length)return Object.fromEntries(await Promise.all(requested.map(async id=>{
      if(id==='cart-drawer')return [id,await render('snippets/cart-drawer.liquid',scope)];
      const data=[base,...groups,legacy ? legacyIndex : null].map(group=>group?.sections?.[id]).find(Boolean)||(sources.has('sections/'+id+'.liquid')?{type:id}:null);
      return [id,data?await section(id,data,scope):null];
    })));
    const [body,...chunks]=await Promise.all([group(legacy && template==='index'?legacyIndex:base,scope),...groups.map((data,i)=>group(data,{...scope,groupClass:'shopify-section-group-'+names[i]}))]);
    const rendered_sections=Object.fromEntries(names.map((name,i)=>[name,chunks[i]]));
    if (legacy || /{%-?\s*section\s+['"]/.test(raw('layout/theme.liquid'))) {
      const staticFiles=[raw('layout/theme.liquid'),legacy ? raw('templates/'+template+'.liquid') : ''];
      const statics=new Set(staticFiles.flatMap(staticSections));
      await Promise.all([...statics].map(async id=>{
        const stored=savedSettings.sections?.[id];
        rendered_sections[id]=await section(id,{...stored,type:id},scope);
      }));
    }
    const content=legacy ? await render('templates/'+template+'.liquid',{...scope,rendered_sections,content_for_index:body}) : body;
    let html=await render('layout/theme.liquid',{...scope,content_for_layout:content,rendered_sections});
    if (template==='product.st-beauty') html=html.replace('</head>',sternifyCss+'<style>#shopify-section-header{--color-background:27,24,24;--color-foreground:255,247,239}#shopify-section-header .header-wrapper{background:#1b1818;color:#fff7ef}#shopify-section-header a,#shopify-section-header button,#shopify-section-header summary{color:inherit}</style></head>')
      .replace('</body>',sternifyMediaScript+'</body>')
      .replace(/<script\b[^>]*\bsrc="https:\/\/app\.sternify\.com\/verifier\.js[^"]*"[^>]*>\s*<\/script>/gi,'');
    if (overrides.logo && !html.includes('/theme-logo')) {
      const brandScript=`<style>.checkouter-theme-brand{display:block;max-width:180px;max-height:68px;object-fit:contain}</style><script>document.addEventListener("DOMContentLoaded",()=>{const el=document.querySelector("header a[href='/']");if(el){const img=document.createElement("img");img.className="checkouter-theme-brand";img.src="/theme-logo";img.alt=el.textContent.trim()||"Loja";el.replaceChildren(img);}});</script>`;
      html=html.replace('</head>',brandScript+'</head>');
    }
    return bundleThemeResources(html);
  }
  function asset(name){
    const placeholder=/^(lifestyle-[12])\.jpg$/.exec(name);
    if(placeholder) return [placeholders[placeholder[1]],'image/jpeg'];
    const type=mime[name.split('.').at(-1)?.toLowerCase()];
    return type&&files.has('assets/'+name)?[files.get('assets/'+name),type]:null;
  }
  const layoutSections=staticSections(raw('layout/theme.liquid'));
  const legacyGroup=order=>({order,sections:Object.fromEntries(order.map(id=>[id,{...savedSettings.sections?.[id],type:id}]))});
  const editorSections=[
    read('sections/header-group.json') || legacyGroup(layoutSections.filter(id=>/header|navbar|topbar|announcement/.test(id))),
    read('templates/index.json') || legacyIndex,
    read('sections/footer-group.json') || legacyGroup(layoutSections.filter(id=>/footer/.test(id)))
  ].flatMap((data,index)=>{
    return (data?.order || []).flatMap(id=>{
      const row=data.sections[id];
      if(!row || row.disabled)return [];
      const schema=templateSchema('sections/'+row.type+'.liquid');
      const getFields=(definitions,values)=>(definitions||[]).filter(field=>field.id&&['text','textarea','color','checkbox','range','number','select'].includes(field.type)).map(field=>({
        id:field.id,type:field.type,label:filters.t(String(field.label||'').replace(/^t:/,'')) || field.label || field.id,
        value:values?.[field.id] ?? field.default ?? (field.type==='checkbox'?false:''),
        options:(field.options||[]).map(option=>({value:option.value,label:option.label})),
        min:field.min,max:field.max,step:field.step
      }));
      const name=filters.t(String(schema.name||'').replace(/^t:/,''))|| (String(schema.name||'').startsWith('t:') ? '' : schema.name) || row.type;
            const blocks=(row.block_order || Object.keys(row.blocks || {})).flatMap(key=>{
        const block=row.blocks?.[key];
        if(!block || block.disabled || block.type.startsWith('shopify://apps/'))return [];
        const definition=schema.blocks?.find(item=>item.type===block.type);
        return [{id:id+'--'+key,name:filters.t(String(definition?.name||'').replace(/^t:/,'')) || definition?.name || block.type,
          fields:getFields(definition?.settings,block.settings)}];
      });
      return [{id,name,group:['Cabeçalho','Página inicial','Rodapé'][index],fields:getFields(schema.settings,row.settings),blocks}];
    });
  });
  return {page,asset,editorSections,hasTemplate,productTemplates,importedProduct};
}

export function liquidProducts(items) {
  return items.filter(x=>x.active&&x.type==='principal').map(item=>{
    const handle=productHandle(item);
    const variantImages=new Set(item.variants?.map(row=>row.image).filter(Boolean));
    const images=(item.images||[]).map((src,index)=>({...image(src,index),'attached_to_variant?':variantImages.has(src)}));
    const variants=(item.variants?.length?item.variants:[{id:item.id,name:'Default Title',price:item.price,stock:item.stock}]).map(row=>{
      const id=parseInt(createHash('sha256').update(row.id).digest('hex').slice(0,12),16);
      const options=row.options?.length?row.options.map(x=>x.value):[row.name];
      const featured=row.image ? images.find(media=>media.src===row.image) || image(row.image,images.length) : images[0];
      return {id,checkouterVariant:row.id,title:row.name,name:row.name,price:row.price,available:row.stock==null||row.stock>0,inventory_quantity:row.stock,
        compare_at_price:row.compareAtPrice ?? null,
        sku:row.sku||'',options,option1:options[0],option2:options[1],option3:options[2],featured_image:featured,
        featured_media:featured,url:'/products/'+encodeURIComponent(handle)+'?variant='+id};
    });
    const options=item.variants?.[0]?.options?.length?item.variants[0].options.map(x=>x.name):[variants.length>1?'Variante':'Title'];
    return {id:variants[0].id,checkouterId:item.id,handle,template_suffix:item.templateSuffix || '',title:esc(item.name),description:esc(item.description||'').replace(/\r?\n/g,'<br>'),url:'/products/'+encodeURIComponent(handle),
      variants,options,options_with_values:options.map((name,i)=>({name,position:i+1,values:[...new Set(variants.map(x=>x.options[i]).filter(Boolean))]})),
      selected_or_first_available_variant:variants.find(x=>x.available)||variants[0],has_only_default_variant:variants.length===1&&!item.variants?.[0]?.options?.length,
      available:variants.some(x=>x.available),price:Math.min(...variants.map(x=>x.price)),price_min:Math.min(...variants.map(x=>x.price)),
      compare_at_price:variants[0].compare_at_price,
      price_max:Math.max(...variants.map(x=>x.price)),price_varies:new Set(variants.map(x=>x.price)).size>1,images,media:images,featured_image:images[0],featured_media:images[0],
      vendor:esc(item.vendor),type:esc(item.productType),tags:item.tags||[],metafields:{}};
  });
}









