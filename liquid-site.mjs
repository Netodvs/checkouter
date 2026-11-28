import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { liquidProducts, loadLiquidTheme } from './liquid-store.mjs';

const send=(res,status,data,headers={})=>{res.writeHead(status,{'Content-Type':'text/html; charset=utf-8','X-Content-Type-Options':'nosniff',...headers});res.end(data);};
const json=(res,status,data)=>send(res,status,JSON.stringify(data),{'Content-Type':'application/json; charset=utf-8'});
const redirect=(res,href)=>send(res,303,'',{Location:href});
async function input(req){
  const chunks=[];let size=0;
  for await(const chunk of req){size+=chunk.length;if(size>65536)throw new Error('Requisição muito grande.');chunks.push(chunk);}
  const raw=Buffer.concat(chunks);
  const type=req.headers['content-type']||'';
  if(type.includes('application/json'))return JSON.parse(raw);
  if(type.includes('multipart/form-data'))return Object.fromEntries(await new Request('http://localhost',{method:'POST',headers:{'Content-Type':type},body:raw}).formData());
  const params=new URLSearchParams(raw.toString());
  return {...Object.fromEntries(params),updates:params.has('updates[]')?params.getAll('updates[]'):undefined};
}
const homeFragment = '<p><a href="/collections/all">Ir ao catálogo</a></p>';
const escape=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const brazilianStates=['Acre','Alagoas','Amapá','Amazonas','Bahia','Ceará','Distrito Federal','Espírito Santo','Goiás','Maranhão',
  'Mato Grosso','Mato Grosso do Sul','Minas Gerais','Pará','Paraíba','Paraná','Pernambuco','Piauí','Rio de Janeiro',
  'Rio Grande do Norte','Rio Grande do Sul','Rondônia','Roraima','Santa Catarina','São Paulo','Sergipe','Tocantins'];
const countryOptions='<option value="Brazil" data-provinces="'+escape(JSON.stringify(brazilianStates.map(name=>[name,name])))+'">Brasil</option>';

export function startLiquidStore({filename,themeId,themeName,storeThemes,catalog,adminOrigin,port,publicOrigin,routePrefix='',cartStore,importedAssets,createThemeCheckout}) {
  const bundle=loadLiquidTheme(filename,importedAssets);
  const carts=cartStore || new Map();
  const cookiePrefix='theme_'+themeId.replace(/-/g,'_')+'_';
  const origin=publicOrigin || 'http://127.0.0.1:'+port;
  const responseHeaders={'Content-Security-Policy':`default-src 'self'; script-src 'self' 'unsafe-inline' https://cdnjs.cloudflare.com/ajax/libs/Swiper/8.4.7/swiper-bundle.min.js https://cdn.jsdelivr.net/npm/swiper@8.4.7/swiper-bundle.min.js https://app.sternify.com/storefront/st-product-information.js; style-src 'self' 'unsafe-inline' https://cdnjs.cloudflare.com/ajax/libs/Swiper/8.4.7/swiper-bundle.min.css https://cdn.jsdelivr.net/npm/swiper@8.4.7/swiper-bundle.min.css; img-src 'self' data: https:; media-src 'self' https://cdn.shopify.com; font-src 'self' https://fonts.shopifycdn.com; connect-src 'self'; frame-ancestors ${adminOrigin} ${adminOrigin.replace('localhost','127.0.0.1')}; form-action 'self' ${adminOrigin}; object-src 'none'; base-uri 'none'`};
  const handler=async (req,res,themePath,requestPrefix=routePrefix)=>{
    const page=(res,status,html)=>send(res,status,requestPrefix ? html.replace(/\b(href|src|action)=(["'])\/(?!\/)/g,
      (_match,attribute,quote)=>attribute+'='+quote+requestPrefix+'/') : html,
      requestPrefix?{...responseHeaders,'Cache-Control':'private, no-store','Referrer-Policy':'same-origin'}:responseHeaders);
    try {
      if(!publicOrigin && !['127.0.0.1:'+port,'localhost:'+port].includes(req.headers.host))return page(res,403,'Host inválido.');
      const url=new URL(themePath || req.url,origin);
      const path=url.pathname;
      if(path.startsWith('/theme-assets/')&&req.method==='GET'){
        const asset=bundle.asset(decodeURIComponent(path.slice('/theme-assets/'.length)));
        return asset?send(res,200,asset[0],{'Content-Type':asset[1],'Cache-Control':'public,max-age=3600'}):page(res,404,'');
      }
      const theme=storeThemes.listing().find(item=>item.id===themeId) || storeThemes.previewLiquid(themeId,themeName);
      if(!theme || (!theme.published && !url.searchParams.has('preview') && !req.headers.cookie?.includes(cookiePrefix+'preview=1')))return page(res,404,'Tema em rascunho. Abra a prévia pelo painel.');
      if(url.searchParams.has('preview'))res.setHeader('Set-Cookie',cookiePrefix+'preview=1; Path=/; HttpOnly; SameSite=Lax'+(publicOrigin?'; Secure':''));
      if (path==='/theme-custom.css' && req.method==='GET') return send(res,200,theme.config.customCss || '',
        {'Content-Type':'text/css; charset=utf-8','Cache-Control':'no-store'});
      if (path==='/theme-logo' && req.method==='GET') {
        const logo=theme.config.logo || '';
        if (logo.startsWith('https://')) return redirect(res,logo);
        const inline=/^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/=]+)$/.exec(logo);
        return inline ? send(res,200,Buffer.from(inline[2],'base64'),{'Content-Type':inline[1],'Cache-Control':'no-store'}) : page(res,404,'');
      }
      const records=liquidProducts(catalog.read().products);
      const match=/^\/products\/([^/]+?)(?:\.js)?$/.exec(path);
      const requestedHandle=match && decodeURIComponent(match[1]);
      const previewProduct=url.searchParams.has('preview') && bundle.importedProduct
        ? liquidProducts([bundle.importedProduct])[0] : null;
      const product=match && (records.find(item=>item.handle===requestedHandle) ||
        (previewProduct?.handle===requestedHandle ? previewProduct : null));
      if(product&&url.searchParams.has('variant'))product.selected_or_first_available_variant=product.variants.find(item=>item.id===Number(url.searchParams.get('variant')))||product.selected_or_first_available_variant;
      if (product) product.options_with_values.forEach((option,index)=>{
        option.selected_value=product.selected_or_first_available_variant.options[index];
      });
      let key=req.headers.cookie?.split('; ').find(item=>item.startsWith(cookiePrefix+'cart='))?.split('=')[1];
      if(key && !/^[a-f0-9-]{36}$/.test(key))key=undefined;
      let lines=carts.get(key)||[];
      function save(){
        if(!key){key=randomUUID();const previous=res.getHeader('Set-Cookie');res.setHeader('Set-Cookie',[...(previous?[previous]:[]),cookiePrefix+'cart='+key+'; Path=/; HttpOnly; SameSite=Lax'+(publicOrigin?'; Secure':'')]);}
        if(!cartStore && !carts.has(key)&&carts.size>=3000)carts.delete(carts.keys().next().value);
        carts.set(key,lines);
      }
      const find=id=>{
        const product=records.find(item=>item.variants.some(variant=>variant.id===Number(id)));
        return product?{product,variant:product.variants.find(item=>item.id===Number(id))}:null;
      };
      function cart(){
        const items=lines.flatMap(line=>{
          const match=find(line.id);if(!match)return [];
          const {product,variant}=match;
          return [{id:variant.id,variant_id:variant.id,key:String(variant.id),quantity:line.quantity,title:product.title,product_title:product.title,
            variant_title:variant.title,url:variant.url,image:variant.featured_image,product,variant,price:variant.price,final_price:variant.price,
            original_price:variant.price,line_price:variant.price*line.quantity,final_line_price:variant.price*line.quantity,properties:{},discounts:[]}];
        });
        const total_price=items.reduce((sum,x)=>sum+x.final_line_price,0);
        return {items,total_price,original_total_price:total_price,items_subtotal_price:total_price,item_count:items.reduce((sum,x)=>sum+x.quantity,0),
          currency:{iso_code:'BRL'},cart_level_discount_applications:[]};
      }
      const query=url.searchParams.get('q')||'';
      const matches=records.filter(item=>item.title.toLowerCase().includes(query.toLowerCase()));
      const collection={handle:'all',title:'Catálogo',url:'/collections/all',products:records,products_count:records.length,all_products_count:records.length,filters:[],sort_options:[]};
      const contact=path==='/pages/contact' || path==='/pages/contato';
      const blog=path==='/blogs/news';
      const listCollections=path==='/collections';
      const customerTemplates={'/account':'customers/login','/account/login':'customers/login','/account/register':'customers/register'};
      const customerTemplate=Object.hasOwn(customerTemplates,path) ? customerTemplates[path] : null;
      const pageType=path==='/'?'index':product?'product':path==='/cart'?'cart':path==='/collections/all'?'collection':
        listCollections?'list-collections':path==='/search'?'search':contact?'page':blog?'blog':customerTemplate || '404';
      const productView=url.searchParams.get('view') ?? (product===previewProduct?'st-beauty':product?.template_suffix);
      const template=contact && bundle.hasTemplate('page.contact') ? 'page.contact' :
        product && /^[\w-]+$/.test(productView || '') && bundle.hasTemplate('product.'+productView) ? 'product.'+productView : pageType;
      const imported=template==='product.st-beauty';
      const links=[['Início','/'],['Catálogo','/collections/all'],imported ? ['Contato','/pages/contact'] : ['Buscar','/search']]
        .map(([title,url])=>({title,url,links:[],active:path===url,current:path===url}));
      const routes={root_url:'/',cart_url:'/cart',cart_add_url:'/cart/add',cart_change_url:'/cart/change',cart_update_url:'/cart/update',
        all_products_collection_url:'/collections/all',collections_url:'/collections',search_url:'/search',predictive_search_url:'/search/suggest',product_recommendations_url:'/recommendations/products',
        account_url:'/account',account_login_url:'/account/login',account_register_url:'/account/register',account_addresses_url:'/account',account_logout_url:'/account'};
      const context=()=>({
        country_option_tags:countryOptions,
        all_country_option_tags:countryOptions,
        request:{origin,host:req.headers.host,path,locale:{iso_code:'pt-BR'},page_type:pageType,design_mode:url.searchParams.has('preview')},
        shop:{name:escape(theme.config.storeName),url:origin,description:escape(theme.config.subtitle),currency:'BRL',money_format:'R$ {{amount_with_comma_separator}}',enabled_payment_types:[],customer_accounts_enabled:false},
        routes,cart:cart(),product,collection,collections:{all:collection,frontpage:collection},all_products:Object.fromEntries(records.map(item=>[item.handle,item])),
        page:contact?{handle:'contact',title:'Contato',url:path,content:''}:null,
        blog:blog?{handle:'news',title:'Blog',url:path,articles:[],articles_count:0,all_tags:[],tags:[]}:null,
        linklists:{'main-menu':{links},footer:{links}},localization:{country:{currency:{iso_code:'BRL'}},language:{iso_code:'pt-BR'},available_countries:[],available_languages:[]},
        search:{performed:true,terms:escape(query),results:matches,results_count:matches.length,filters:[]},predictive_search:{performed:true,terms:escape(query),resources:{products:matches.slice(0,8),queries:[],collections:[],pages:[],articles:[]}},
        recommendations:{performed:true,products:records.filter(item=>item!==product && (!imported || item.checkouterId!=='demo')).slice(0,4)},
        current_page:1,canonical_url:origin+path,page_title:product?.title||escape(theme.config.storeName),checkouter_paginate:{pages:1,items:records.length,parts:[]},
        content_for_header:(theme.config.customCss ? '<link rel="stylesheet" href="/theme-custom.css">' : '')+(url.searchParams.get('canvas')==='desktop' ? '<style>@media(min-width:990px){#MainContent .splide-slideshow .slideshow__slide-desktop-height{height:min(var(--desktop-height),52vw)}}</style>' : '')+'<script>window.Shopify={designMode:'+String(url.searchParams.has('preview'))+',routes:{root:"/"},locale:"pt-BR",currency:{active:"BRL"}};</script>'
      });
      if(req.method==='POST'&&/^\/cart(?:\/(?:add|update|change|clear)(?:\.js)?)?$/.test(path)){
        const value=await input(req);
        const submitCheckout=Boolean(value.checkout) || value.checkout === '';
        const operation=path.replace(/\.js$/,'');
        const next=lines.map(item=>({...item}));
        if(operation==='/cart/clear'){
          next.length=0;
        }else if(operation==='/cart/add'){
          const items=Array.isArray(value.items)?value.items:[value];
          if(items.length>30||items.some(item=>{
            const quantity=Number(item.quantity||1);
            return !find(item.id)?.variant.available || !Number.isInteger(quantity)||quantity<1||quantity>99;
          }))return json(res,422,{status:422,description:'Variante indisponível ou quantidade inválida.'});
          for(const item of items){
            const id=Number(item.id);const found=next.find(line=>line.id===id);
            if(found)found.quantity+=Number(item.quantity||1);else next.push({id,quantity:Number(item.quantity||1)});
          }
        }else if(operation==='/cart/change'){
          const found=value.line?next[Number(value.line)-1]:next.find(line=>line.id===Number(value.id));
          if(found)found.quantity=Math.max(0,Math.floor(Number(value.quantity)||0));
        }else{
          const updates=value.updates;
          if(updates&&typeof updates==='object')next.forEach((line,index)=>{
            const quantity=updates[Array.isArray(updates)?index:line.id];
            if(quantity!=null)line.quantity=Math.max(0,Math.floor(Number(quantity)||0));
          });
        }
        if(next.length>50||next.some(line=>line.quantity>99 || (find(line.id)?.variant.inventory_quantity!=null&&line.quantity>find(line.id).variant.inventory_quantity)))return json(res,422,{status:422,description:'Quantidade indisponível.'});
        lines=next.filter(line=>line.quantity>0);save();
        if (submitCheckout) return redirect(res,'/checkout');
        if(!value.sections && !path.endsWith('.js') && !req.headers['content-type']?.includes('application/json'))return redirect(res,'/cart');
        const state=cart();
        const requested=Array.isArray(value.sections)?value.sections:String(value.sections||'').split(',').filter(Boolean);
        if(requested.length)state.sections=await bundle.page('cart',context(),{sections:theme.config.liquidSections},requested.slice(0,5));
        return json(res,200,state);
      }
      if(path==='/cart.js')return json(res,200,cart());
      if(path==='/checkout'){
        const items=cart().items;
        if(!items.length)return redirect(res,'/cart');
        try {
          return redirect(res,createThemeCheckout(items.map(item=>({
            productId:item.product.checkouterId,variantId:item.variant.checkouterVariant,quantity:item.quantity
          })),themeName));
        } catch (failure) {
          return page(res,409,'<p>'+escape(failure.message)+'</p><a href="/cart">Voltar ao carrinho</a>');
        }
      }
      const overrides={sections:theme.config.liquidSections,logo:theme.config.logo};
      const one=url.searchParams.get('section_id');
      const requested=one?[one]:(url.searchParams.get('sections')||'').split(',').filter(Boolean).slice(0,5);
      if(requested.length){
        const content=await bundle.page(template,context(),overrides,requested);
        return one?page(res,content[one]===null?404:200,content[one]||''):json(res,200,content);
      }
      if(product && path.endsWith('.js'))return json(res,200,product);
      if(path==='/recommendations/products' || path==='/recommendations/products.json'){
        const recommendations=records.filter(item=>item.id!==Number(url.searchParams.get('product_id'))).slice(0,8);
        if(path.endsWith('.json'))return json(res,200,{products:recommendations});
        const id=url.searchParams.get('section_id')||'related-products';
        const result=await bundle.page('product',{...context(),recommendations:{performed:true,products:recommendations}}, {},[id]);
        return page(res,200,result[id]||'');
      }
      if(path==='/search/suggest.json')return json(res,200,{resources:{results:{products:matches.slice(0,8)}}});
      if(customerTemplate)return page(res,501,'<main><h1>Conta de cliente</h1><p>As contas de clientes ainda não estão disponíveis nesta loja.</p><a href="/">Voltar à loja</a></main>');
      const html=await bundle.page(template,context(),overrides);
      return page(res,template==='404'?404:200,html || homeFragment);
    }catch(failure){console.error('Vitrine '+themeName+':',failure.message);if(!res.headersSent)page(res,500,'Não foi possível renderizar o tema.');else res.end();}
  };
  if(publicOrigin)return {url:origin+routePrefix,sections:bundle.editorSections,productTemplates:bundle.productTemplates,handler,close(){}};
  const server=createServer(handler);
  server.on('error',error=>console.error('Vitrine '+themeName+' indisponível:',error.message));
  server.listen(port,'127.0.0.1',()=>console.log('Vitrine '+themeName+' em '+origin));
  return {url:origin,sections:bundle.editorSections,productTemplates:bundle.productTemplates,close:()=>server.close()};
}








