import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, CalendarDays, Code2, Copy, Download, Eye, Info, MoreHorizontal, Pencil, Globe, Image, LayoutGrid, Megaphone, Package, Palette, Plus, Search, ShoppingBag, Store, Trash2, Upload } from 'lucide-react';
import { ChevronDown, CircleCheck, FileText, House, LockKeyhole, Newspaper, ShoppingCart, Tags, Ticket } from 'lucide-react';
import { DropdownMenu, Popover } from 'radix-ui';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { EditorRow, EditorWorkspace, useEditorHistory } from './editor-workspace.jsx';

const brl = new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
const updated = new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short'});
const editUrl = id => '#loja-editor?id=' + encodeURIComponent(id);
const buyUrl = id => '/checkout?produto=' + encodeURIComponent(id);
const label = {desktop:'Desktop',mobile:'Celular'};
const sections = [
  ['announcement','Barra de anúncios',Megaphone],['header','Cabeçalho',Store],
  ['banner','Banner principal',Image],['catalog','Catálogo',LayoutGrid],['colors','Cores do tema',Palette]
];

function LiquidPreview({base, path='/', productTemplate, revision, interactive=false, mobile=false, card=false, thumbnail=false, staticPreview=false, name="tema"}) {
  const frame=useRef(null);
  const [size,setSize]=useState(null);
  const [visible,setVisible]=useState(!thumbnail);
  useEffect(()=>{
    if (!thumbnail || visible || !frame.current) return;
    const observer=new IntersectionObserver(([entry])=>{
      if (entry.isIntersecting) setVisible(true);
    });
    observer.observe(frame.current);
    return ()=>observer.disconnect();
  },[thumbnail,visible]);
  useEffect(()=>{
    if(!(interactive || card) || !frame.current)return;
    const observer=new ResizeObserver(([entry])=>{
      const {width,height}=entry.contentRect;
      setSize(current=>current?.width===width && current.height===height ? current : {width,height});
    });
    observer.observe(frame.current);
    return ()=>observer.disconnect();
  },[interactive,card]);
  if(!base)return <p className="product-empty">O arquivo do tema não está disponível no servidor local.</p>;
  const search=new URLSearchParams({preview:'1'});
  if ((interactive || card) && !mobile) search.set('canvas','desktop');
  if (revision) search.set('saved',revision);
  if (productTemplate != null) search.set('view',productTemplate);
  const url=base+path+'?'+search;
  const scale=(interactive || card) && !mobile && size?.width ? Math.min(1,size.width/1320) : 1;
  const iframe=<iframe className="liquid-theme-preview" title={'Prévia de '+name} src={url}
    style={scale<1 ? {width:size.width/scale,height:size.height/scale,transform:'scale('+scale+')',transformOrigin:'top left'} : undefined}
    loading={interactive || card?'eager':'lazy'} sandbox={thumbnail || staticPreview?'allow-same-origin':'allow-scripts allow-same-origin allow-forms'} />;
  if (thumbnail) return <div ref={frame} className="theme-thumbnail-frame">{visible && iframe}</div>;
  return interactive || card ? <div ref={frame} className={card ? 'theme-card-frame' : 'nimbus-preview-frame'}>{iframe}</div> : iframe;
}

function useThemeData(api, path='/api/store-themes') {
  const [data,setData] = useState(null);
  const [error,setError] = useState('');
  useEffect(() => {
    if (!path) return;
    let active = true;
    api(path).then(value => {if (active) setData(value);}, failure => {if (active) setError(failure.message);});
    return () => {active=false;};
  },[api,path]);
  return {data,setData,error,setError};
}

function StorefrontView({ config, products, preview = false, featured = false }) {
  const [query,setQuery] = useState('');
  const media = config.heroImage || (featured ? products.find(item => item.image)?.image : '');
  const matches = products.filter(item => item.name.toLowerCase().includes(query.trim().toLowerCase()));
  return <div className="theme-storefront" style={{'--theme-accent':config.accent,'--theme-background':config.background,'--theme-text':config.text}}>
    {config.customCss && <style>{'@scope (.theme-storefront){'+config.customCss+'}'}</style>}
    {config.showAnnouncement && config.announcement && <div className="theme-announcement"><Globe size={14} aria-hidden="true"/>{config.announcement}</div>}
    <header className="theme-store-head">
      <nav aria-label={preview ? 'Menu da prévia' : 'Menu da loja'}><a href="/loja" onClick={preview ? event=>event.preventDefault() : undefined}>Início</a>
        {config.showCatalog && <a href="#catalogo-loja" onClick={preview ? event=>event.preventDefault() : undefined}>Catálogo</a>}</nav>
      {config.logo ? <img className="theme-store-logo" src={config.logo} alt={config.storeName} referrerPolicy="no-referrer"/> : <strong>{config.storeName}</strong>}
      {config.showCatalog && <a href="#catalogo-loja" aria-label="Ver catálogo" onClick={preview ? event=>event.preventDefault() : undefined}><ShoppingBag size={19}/></a>}
    </header>
    {config.showBanner && <section className={'theme-hero ' + (media ? 'theme-hero-image' : '')}>
      {media && <img src={media} alt="" referrerPolicy="no-referrer"/>}
      <div className="theme-hero-copy"><h1>{config.heading}</h1>{config.subtitle && <p>{config.subtitle}</p>}
        {config.showCatalog && <a className="theme-hero-button" href="#catalogo-loja" onClick={preview ? event=>event.preventDefault() : undefined}>{config.button}<ArrowRight size={15}/></a>}</div>
    </section>}
    {config.showCatalog && <section id={preview ? undefined : 'catalogo-loja'} className="theme-catalog">
      <div className="theme-catalog-head"><h2>Catálogo</h2>{!featured && <label><Search size={15}/><input type="search" value={query} onChange={event=>setQuery(event.target.value)} aria-label="Pesquisar na loja" placeholder="Pesquisar produtos"/></label>}</div>
      {matches.length ? <div className="theme-products">{matches.map(item => <article key={item.id}>
        <div className="theme-product-image">{item.image ? <img src={item.image} alt="" loading="lazy" referrerPolicy="no-referrer"/> : <Package size={34} strokeWidth={1}/>}</div>
        <strong>{item.name}</strong><p>{brl.format(item.price/100)}</p>
        <a href={buyUrl(item.id)} onClick={preview ? event=>event.preventDefault() : undefined}>Ver produto <ArrowRight size={14}/></a>
      </article>)}</div> : <p>Nenhum produto disponível.</p>}
    </section>}
    {!featured && <footer className="theme-footer">{config.storeName}</footer>}
  </div>;
}

export function PublicStore({ api }) {
  const themeId=new URLSearchParams(location.search).get('tema');
  const {data,error} = useThemeData(api,themeId ? '/api/storefront?tema='+encodeURIComponent(themeId) : '/api/storefront');
  useEffect(() => {
    if (!data) return;
    document.title=data.theme.config.storeName;
    if(themeId)return;
    try {
      let id=sessionStorage.getItem('checkouter-store-visit');
      if (!id) {id=crypto.randomUUID();sessionStorage.setItem('checkouter-store-visit',id);}
      api('/api/storefront/visit',{id,device:matchMedia('(max-width: 700px)').matches ? 'mobile' : 'desktop'}).catch(()=>{});
    } catch {}
  },[api,data,themeId]);
  return data ? <StorefrontView config={data.theme.config} products={data.products}/> :
    <main className="theme-loading" role={error ? 'alert':'status'}>{error || 'Carregando loja…'}</main>;
}

function ThemeActions({theme,preview,busy,onRename,onDuplicate,onCode,onDownload,onDelete,libraryName}) {
  const draft=!theme.published;
  const version=(libraryName || theme.name).match(/\d+\.\d+(?:\.\d+)?/)?.[0];
  const item=(icon,label,action)=>{ const Icon=icon;return <DropdownMenu.Item className="theme-popover-item" onSelect={action} disabled={busy}><Icon size={15}/>{label}</DropdownMenu.Item>;};
  return <DropdownMenu.Root modal={false}>
    <DropdownMenu.Trigger className="theme-more" aria-label={'Mais ações de '+theme.name}><MoreHorizontal size={16}/></DropdownMenu.Trigger>
    <DropdownMenu.Portal>
      <DropdownMenu.Content className="theme-popover" side="top" align="end" sideOffset={6} collisionPadding={12}>
        {draft && <>{item(LayoutGrid,'Duplicar no Canvas',()=>onDuplicate(theme,true))}<DropdownMenu.Separator className="theme-popover-separator"/></>}
        <DropdownMenu.Item className="theme-popover-item" asChild><a href={preview} target="_blank" rel="noreferrer"><Eye size={15}/>{draft?'Pré-visualizar':'Ver'}</a></DropdownMenu.Item>
        {item(Pencil,'Renomear',()=>onRename(theme))}
        <DropdownMenu.Separator className="theme-popover-separator"/>
        {item(Copy,'Duplicar',()=>onDuplicate(theme))}
        {item(Code2,'Editar código CSS',()=>onCode(theme))}
        <DropdownMenu.Item className="theme-popover-item" asChild><a href={editUrl(theme.id)+'&secao=header'}>Editar conteúdo padrão do tema</a></DropdownMenu.Item>
        {theme.engine==='liquid' ? <DropdownMenu.Item className="theme-popover-item" asChild><a href={'/api/store-themes/'+theme.id+'/download'} download><Download size={15}/>Baixar ZIP original do tema</a></DropdownMenu.Item> :
          item(Download,'Fazer download do arquivo do tema',()=>onDownload(theme))}
        {version && <><DropdownMenu.Separator className="theme-popover-separator"/><div className="theme-popover-note"><Info size={14}/>Versão {version}</div></>}
        {draft && <><DropdownMenu.Separator className="theme-popover-separator"/>
          <DropdownMenu.Item className="theme-popover-item theme-popover-danger" disabled={busy} onSelect={()=>onDelete(theme)}><Trash2 size={15}/>Excluir</DropdownMenu.Item></>}
      </DropdownMenu.Content>
    </DropdownMenu.Portal>
  </DropdownMenu.Root>;
}

export function StoreChannel({ api }) {
  const {data,setData,error,setError} = useThemeData(api);
  const [busy,setBusy] = useState(false);
  const [notice,setNotice] = useState('');
  const [themeDialog,setThemeDialog]=useState(null);
  const [themeValue,setThemeValue]=useState('');
  const [dialogError,setDialogError]=useState('');
  async function run(work) {
    setBusy(true);setError('');setNotice('');
    try {await work();} catch (failure) {setError(failure.message);} finally {setBusy(false);}
  }
  function create() {
    const name=window.prompt('Nome do novo tema');
    if (!name?.trim()) return;
    run(async()=>{ const theme=await api('/api/store-themes',{name,config:active?.config});location.hash=editUrl(theme.id); });
  }
  function upload(event) {
    const file=event.target.files[0];
    event.target.value='';
    if (!file) return;
    run(async()=>{
      if (file.size>1600000 || !file.name.toLowerCase().endsWith('.json')) throw new Error('Selecione um tema Checkouter em formato JSON.');
      let value;
      try {value=JSON.parse(await file.text());} catch {throw new Error('Arquivo JSON inválido.');}
      if (value?.format !== 'checkouter-theme-v1' || typeof value.config !== 'object' || !value.config || Array.isArray(value.config)) throw new Error('O arquivo precisa ser um tema exportado pelo Checkouter.');
      const theme=await api('/api/store-themes',{name:value.name,config:value.config});
      location.hash=editUrl(theme.id);
    });
  }
  function download(theme) {
    const url=URL.createObjectURL(new Blob([JSON.stringify({format:'checkouter-theme-v1',name:theme.name,config:theme.config},null,2)],{type:'application/json'}));
    const link=document.createElement('a');link.href=url;link.download='tema-' + theme.id + '.json';link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  const active=data?.themes.find(item=>item.published);
  const preview = (theme, featured=false) => theme.engine === 'liquid'
    ? <LiquidPreview base={data.previews?.[theme.id] || data.library?.find(item=>item.id===theme.id)?.url} name={theme.name} revision={theme.updated} card={theme.published} staticPreview/>
    : <StorefrontView config={theme.config} products={data.products} preview featured={featured}/>;
  function openDialog(theme,mode) {
    setDialogError('');setThemeValue(mode==='rename'?theme.name:theme.config.customCss || '');setThemeDialog({theme,mode});
  }
  async function saveDialog(event) {
    event.preventDefault();
    if (!themeDialog) return;
    setBusy(true);setDialogError('');
    const {theme,mode}=themeDialog;
    try {
      if (mode==='rename') await api('/api/store-themes/'+theme.id+'/rename',{name:themeValue});
      else if (mode==='delete') await api('/api/store-themes/'+theme.id+'/delete',{});
      else await api('/api/store-themes/'+theme.id,{name:theme.name,config:{...theme.config,customCss:themeValue}});
      setData(await api('/api/store-themes'));setThemeDialog(null);setNotice(mode==='delete'?'Rascunho excluído.':'Tema atualizado.');
    } catch (failure) {setDialogError(failure.message);} finally {setBusy(false);}
  }
  const menu=theme=><ThemeActions theme={theme} busy={busy}
    libraryName={data.library.find(item=>item.id===(theme.config.librarySource || theme.id))?.name}
    preview={theme.published ? '/loja' : theme.engine==='liquid' ? (data.previews?.[theme.id] || '')+'/?preview=1' : '/loja?tema='+encodeURIComponent(theme.id)}
    onRename={row=>openDialog(row,'rename')} onCode={row=>openDialog(row,'code')} onDownload={download}
    onDelete={row=>openDialog(row,'delete')}
    onDuplicate={(row,openEditor)=>run(async()=>{
      const copy=await api('/api/store-themes/'+row.id+'/duplicate',{});
      if (openEditor) {location.hash=editUrl(copy.id);return;}
      setData(await api('/api/store-themes'));setNotice(copy.name+' adicionado aos rascunhos.');
    })}/>;
  const drafts=data?.themes.filter(item=>!item.published) || [];
  const deleting=themeDialog?.mode==='delete';
  const renaming=themeDialog?.mode==='rename';
  return <>
    <Dialog open={Boolean(themeDialog)} onOpenChange={open=>{if(!open && !busy)setThemeDialog(null);}}>
      <DialogContent className="app-dialog theme-action-dialog" data-theme-action={themeDialog?.mode}>
        <DialogHeader><DialogTitle>{deleting?'Excluir rascunho':renaming?'Renomear tema':'Editar código CSS'}</DialogTitle>
          <DialogDescription>{deleting ? `O rascunho “${themeDialog.theme.name}” e suas alterações serão excluídos permanentemente.` : renaming?'Altere o nome exibido no painel.':'O CSS é aplicado à vitrine deste tema.'}</DialogDescription></DialogHeader>
        <form onSubmit={saveDialog} className="management-form">
          {renaming && <label>Nome<Input value={themeValue} onChange={event=>setThemeValue(event.target.value)} required maxLength={85}/></label>}
          {themeDialog?.mode==='code' && <label>CSS do tema<textarea className="theme-css-editor" value={themeValue} maxLength={50000} onChange={event=>setThemeValue(event.target.value)}/></label>}
          {dialogError && <p role="alert" className="error-notice">{dialogError}</p>}
          <DialogFooter><Button type="button" variant="outline" disabled={busy} onClick={()=>setThemeDialog(null)}>Cancelar</Button>
            <Button className={deleting?'':'primary-button'} variant={deleting?'destructive':'default'} type="submit" disabled={busy}>{deleting?'Excluir rascunho':'Salvar'}</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
    <div className="store-channel-head"><h1><Store size={17}/> Loja virtual</h1><div className="actions"><span className="store-channel-status" title="Disponível neste servidor">Local</span><Button className="product-button" variant="outline" asChild><a href="/loja" target="_blank" rel="noreferrer">Ver loja</a></Button></div></div>
    <div className="store-channel-content">
      {error && <p className="error-notice" role="alert">{error}</p>}{notice && <p className="notice" role="status">{notice}</p>}
      {!data && !error && <p role="status">Carregando temas…</p>}
      {active && <>
        <div className="store-metrics"><span><CalendarDays size={15}/> 30 dias</span>
          {['LCP P75','INP P75','Cumulative Layout Shift'].map(metric=><div key={metric}><strong>{metric}</strong><small>Sem medições</small></div>)}
          <div><strong>Sessões por dispositivo</strong><small>{['desktop','mobile'].map(device=><span key={device}>{data.stats.find(item=>item.device===device)?.total || 0} {label[device]}</span>)}</small></div>
        </div>
        <article className="store-featured"><div className="store-featured-preview" inert>{preview(active,true)}</div>
          <div className="store-featured-caption"><div><h2>{active.config.storeName}</h2><p>{active.name} · Salvo em {updated.format(new Date(active.updated))}</p></div>
            <div className="actions"><Button className="product-button" asChild><a href={editUrl(active.id)}>Editar tema</a></Button>
              {menu(active)}</div></div>
        </article>
      </>}
      {data && <section className="store-drafts"><div className="store-drafts-head"><h2>Rascunhos de tema</h2><div className="actions">
        <label className="product-button store-theme-import"><Upload size={14}/> Importar<input aria-label="Importar tema JSON" type="file" accept=".json,application/json" disabled={busy} onChange={upload}/></label>
        <Button className="product-button" disabled={busy} onClick={create}><Plus size={14}/> Novo</Button></div></div>
        <div className="store-drafts-list">{drafts.length ? drafts.map(theme=><article key={theme.id}>
          <div className="store-draft-preview" inert>{preview(theme,true)}</div>
          <div className="store-draft-info"><strong>{theme.name}</strong><p>Salvo em {updated.format(new Date(theme.updated))}</p></div>
          <div className="actions"><Button className="product-button" disabled={busy} onClick={()=>run(async()=>{
            await api('/api/store-themes/'+theme.id+'/publish',{});
            setData(await api('/api/store-themes'));setNotice('Tema publicado na loja.');
          })}>Publicar</Button><Button className="product-button" asChild><a href={editUrl(theme.id)}>Editar tema</a></Button>
            {menu(theme)}</div>
        </article>) : <p className="store-drafts-empty">Crie um tema para editar uma versão separada da loja publicada.</p>}</div>
      </section>}
      {data && <section className="store-discover">
        <div className="store-drafts-head"><h2>Descobrir temas</h2><Button asChild className="product-button">
          <a href="https://themes.shopify.com/" target="_blank" rel="noreferrer">Visitar a Theme Store</a></Button></div>
        <div className="store-discover-grid">{data.library.map(theme=>{
          const installed=data.themes.find(item=>item.id===theme.id);
          return <article key={theme.id}>
            <div className="store-discover-preview" inert><LiquidPreview base={theme.url} name={theme.name} thumbnail/></div>
            <div className="store-discover-caption"><div><strong>{theme.name}</strong><p>Tema enviado</p></div>
              {installed ? <Button className="product-button" asChild><a href={editUrl(theme.id)}>Editar</a></Button> :
              <Button className="product-button" disabled={busy} onClick={()=>run(async()=>{
                await api('/api/store-themes/library/'+theme.id,{});
                setData(await api('/api/store-themes'));setNotice(theme.name+' adicionado aos rascunhos.');
              })}>Adicionar</Button>}</div>
          </article>;
        })}</div>
      </section>}
    </div>
  </>;
}

const homePage={label:'Página inicial',path:'/',icon:House};
const searchText=text=>text.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLocaleLowerCase('pt-BR');

function PreviewPicker({page,onSelect,products,productTemplates,liquid}) {
  const [open,setOpen]=useState(false);
  const [query,setQuery]=useState('');
  const [showProductTemplates,setShowProductTemplates]=useState(false);
  const templates=productTemplates.map(({suffix,previewHandle})=>{
    const assigned=products.filter(product=>(product.templateSuffix || '')===suffix);
    const handle=previewHandle || assigned[0]?.handle || products[0]?.handle;
    return {label:suffix || 'Produto padrão',path:handle && '/products/'+encodeURIComponent(handle),productTemplate:suffix,count:assigned.length};
  });
  const groups=[
    [homePage,{label:'Produtos',icon:Package,children:templates},
      {label:'Coleções',icon:Tags,children:[{label:'Catálogo',path:'/collections/all'}]},
      {label:'Lista de coleções',icon:LayoutGrid,path:'/collections'},{label:'Cartão-presente',icon:Ticket}],
    [{label:'Carrinho',icon:ShoppingBag,path:'/cart'},{label:'Checkout e contas de cliente',icon:ShoppingCart,href:'#editor'}],
    [{label:'Páginas',icon:FileText,children:[{label:'Contato',path:'/pages/contact'}]},
      {label:'Blogs',icon:Newspaper,children:[{label:'Blog',path:'/blogs/news'}]},{label:'Posts do blog',icon:Newspaper}],
    [{label:'Pesquisa',icon:Search,path:'/search'},{label:'Senha',icon:LockKeyhole}]
  ];
  const term=searchText(query.trim());
  function row(item,Icon) {
    const available=item.href || (item.path && (liquid || item.path==='/'));
    const current=page.path===item.path && page.productTemplate===item.productTemplate;
    const contents=<><Icon size={15}/><span>{item.label}{item.count!=null && <small>Atribuído a {item.count} {item.count===1?'produto':'produtos'}</small>}</span>{current && <CircleCheck size={15}/>}</>;
    return item.href ? <a className="preview-picker-row" href={item.href} onClick={()=>setOpen(false)}>{contents}</a> :
      <button className="preview-picker-row" type="button" aria-current={current?'page':undefined} disabled={!available}
        onClick={()=>{onSelect({...item,icon:Icon});setOpen(false);}}>{contents}</button>;
  }
  const sections=groups.map(group=>group.flatMap(item=>{
    if (!term) return [item];
    if (searchText(item.label).includes(term)) return [item];
    const children=item.children?.filter(child=>searchText(child.label).includes(term));
    return children?.length ? [{...item,children}] : [];
  })).filter(group=>group.length);
  const Icon=page.icon;
  return <Popover.Root open={open} onOpenChange={value=>{setOpen(value);setQuery('');setShowProductTemplates(false);}}>
    <Popover.Trigger className="design-context-select preview-picker-trigger" type="button"><Icon size={15}/><span>{page.label}</span><ChevronDown size={14}/></Popover.Trigger>
    <Popover.Portal><Popover.Content className="preview-picker" sideOffset={9} collisionPadding={8} aria-label="Páginas da prévia">
      <label className="preview-picker-search"><Search size={16}/><input value={query} onChange={event=>setQuery(event.target.value)} placeholder="Pesquisar na loja virtual" aria-label="Pesquisar na loja virtual"/></label>
      <div className="preview-picker-list">
        {showProductTemplates ? <>
          <button type="button" className="preview-picker-row preview-picker-back" onClick={()=>{setShowProductTemplates(false);setQuery('');}}><ChevronDown size={14}/><span>Produtos</span></button>
          {templates.filter(item=>searchText(item.label).includes(term)).map(item=><div key={item.productTemplate}>{row(item,Package)}</div>)}
          {!templates.some(item=>searchText(item.label).includes(term)) && <p className="preview-picker-empty">Nenhum modelo encontrado.</p>}
        </> : sections.map(group=><div className="preview-picker-group" key={group[0].label}>{group.map(item=>(
          item.label==='Produtos' ? <button key={item.label} type="button" className="preview-picker-row" onClick={()=>{setShowProductTemplates(true);setQuery('');}}><Package size={15}/><span>Produtos</span><ChevronDown size={14}/></button> :
          <div key={item.label}>{item.children ?
            <details open={term ? true : undefined}>
              <summary className="preview-picker-row"><item.icon size={15}/><span>{item.label}</span><ChevronDown size={14}/></summary>
              <div className="preview-picker-children">{item.children.length ? item.children.map(child=><div key={child.path}>{row(child,item.icon)}</div>) :
                <p className="preview-picker-empty">Nenhum produto disponível.</p>}</div>
            </details> : row(item,item.icon)}</div>
        ))}</div>)}
        {!showProductTemplates && sections.length===0 && <p className="preview-picker-empty">Nenhuma página encontrada.</p>}
      </div>
    </Popover.Content></Popover.Portal>
  </Popover.Root>;
}

export function StoreThemeEditor({ api }) {
  const {data,error} = useThemeData(api);
  const id = new URLSearchParams(location.hash.split('?')[1]).get('id');
  const theme=data?.themes.find(item=>item.id === id);
  const library=useThemeData(api,theme?.engine === 'liquid' ? '/api/store-themes/library/'+id : null);
  if (error || (data && !theme)) return <main className="theme-loading"><p role="alert">{error || 'Tema não encontrado.'}</p><a href="#loja">Voltar à loja</a></main>;
  if (library.error) return <p role="alert">{library.error}</p>;
  return theme && (theme.engine !== 'liquid' || library.data) ? <ThemeEditor theme={theme} products={data.products} productTemplates={library.data?.productTemplates} api={api} nimbusUrl={library.data?.url} nimbusSections={library.data?.sections}/> : <p role="status">Carregando editor…</p>;
}
function ThemeEditor({theme,products,productTemplates=[],api,nimbusUrl,nimbusSections=[]}) {
  const history = useEditorHistory({name:theme.name,config:theme.config});
  const {name,config}=history.value;
  const [section,setSection]=useState(new URLSearchParams(location.hash.split('?')[1]).get('secao')==='header' || theme.engine!=='liquid' ? 'header' : 'liquid:'+nimbusSections[0]?.id);
  const [expanded,setExpanded]=useState({});
  const [device,setDevice]=useState('desktop');
  const [previewPage,setPreviewPage]=useState(homePage);
  const [revision,setRevision]=useState(theme.updated);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const change=(key,value)=>history.change(current=>({...current,config:{...current.config,[key]:value}}));
  const field=(key,title,props={})=><label>{title}<Input value={config[key]} onChange={event=>change(key,event.target.value)} {...props}/></label>;
  const toggle=(key,title)=><label className="check-label"><input type="checkbox" checked={config[key]} onChange={event=>change(key,event.target.checked)}/>{title}</label>;
  async function save() {
    setBusy(true);setError('');setNotice('');
    try {
      const value=await api('/api/store-themes/'+theme.id,{name,config});
      history.reset({name:value.name,config:value.config});setRevision(value.updated);setNotice('Tema salvo.');
    } catch (failure) {setError(failure.message);} finally {setBusy(false);}
  }
  const liquidSection=nimbusSections.flatMap(item=>[item,...(item.blocks || [])]).find(item=>section === 'liquid:'+item.id);
  function updateLiquid(field,value) {
    history.change(current=>({...current,config:{...current.config,liquidSections:{
      ...current.config.liquidSections,[liquidSection.id]:{...current.config.liquidSections?.[liquidSection.id],[field]:value}
    }}}));
  }
  const liquidInspector=liquidSection && <div className="management-form design-properties">
    <p className="subtle">Salve para atualizar a prévia do tema.</p>
    {liquidSection.fields.map(field=>{
      const value=config.liquidSections?.[liquidSection.id]?.[field.id] ?? field.value;
      if(field.type==='checkbox')return <label className="check-label" key={field.id}><input type="checkbox" checked={Boolean(value)} onChange={event=>updateLiquid(field.id,event.target.checked)}/>{field.label}</label>;
      if(field.type==='select')return <label key={field.id}>{field.label}<select value={value} onChange={event=>updateLiquid(field.id,event.target.value)}>
        {field.options.map(option=><option key={option.value} value={option.value}>{option.label}</option>)}</select></label>;
      if(field.type==='textarea')return <label key={field.id}>{field.label}<textarea value={value} onChange={event=>updateLiquid(field.id,event.target.value)}/></label>;
      return <label key={field.id}>{field.label}<Input type={field.type==='color'?'color':field.type==='number'||field.type==='range'?'number':'text'}
        min={field.min} max={field.max} step={field.step} value={value} onChange={event=>updateLiquid(field.id,['number','range'].includes(field.type)?Number(event.target.value):event.target.value)}/></label>;
    })}
    {!liquidSection.fields.length && <p className="subtle">Esta seção não tem propriedades compatíveis no editor atual.</p>}
  </div>;
  const inspector=<div className="design-properties management-form">
    {section==='announcement' && <>{toggle('showAnnouncement','Mostrar barra de anúncios')}{field('announcement','Texto do anúncio',{maxLength:140})}</>}
    {section==='header' && <>
      <label>Enviar logo<Input type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={event=>{
        const file=event.target.files[0];event.target.value='';if(!file)return;
        if(file.size>1048576 || !/^image\/(png|jpeg|webp|gif)$/.test(file.type)){setError('Use PNG, JPEG, WebP ou GIF de até 1 MB.');return;}
        const reader=new FileReader();reader.onload=()=>{change('logo',String(reader.result));setError('');};
        reader.onerror=()=>setError('Não foi possível ler o logo.');reader.readAsDataURL(file);
      }}/></label>
      <label>URL HTTPS do logo<Input type="url" value={config.logo?.startsWith('data:')?'':config.logo || ''} onChange={event=>change('logo',event.target.value)}/></label>
      {config.logo && <><img className="theme-editor-logo" src={config.logo} alt="Logo da loja"/><Button type="button" variant="outline" onClick={()=>change('logo','')}>Remover logo</Button></>}
      <label>Nome do tema<Input value={name} maxLength={85} onChange={event=>history.change(current=>({...current,name:event.target.value}))}/></label>{field('storeName','Nome da loja',{maxLength:100})}</>}
    {section==='banner' && <>{toggle('showBanner','Mostrar banner')}{field('heading','Título',{maxLength:150})}
      <label>Descrição<textarea value={config.subtitle} onChange={event=>change('subtitle',event.target.value)} maxLength={450}/></label>{field('button','Texto do botão',{maxLength:60})}
      <label>URL HTTPS da imagem<Input type="url" value={config.heroImage.startsWith('data:') ? '' : config.heroImage} onChange={event=>change('heroImage',event.target.value)}/></label>
      <label>Enviar imagem<Input type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={event=>{
        const file=event.target.files[0]; event.target.value=''; if (!file) return;
        if (file.size>1048576 || !/^image\/(png|jpeg|webp|gif)$/.test(file.type)) {setError('Use PNG, JPEG, WebP ou GIF de até 1 MB.');return;}
        const reader=new FileReader();reader.onload=()=>{change('heroImage',String(reader.result));setError('');};reader.onerror=()=>setError('Não foi possível ler a imagem.');reader.readAsDataURL(file);
      }}/></label>{config.heroImage && <Button variant="outline" onClick={()=>change('heroImage','')}>Remover imagem</Button>}</>}
    {section==='catalog' && <>{toggle('showCatalog','Mostrar catálogo')}<p className="subtle">O catálogo usa os produtos principais ativos.</p><a href="#produtos">Gerenciar produtos</a></>}
    {section==='colors' && <>{field('accent','Destaque',{type:'color'})}{field('background','Fundo',{type:'color'})}{field('text','Texto',{type:'color'})}</>}
  </div>;
  const visibleSections=theme.engine === 'liquid' ? sections.filter(([key])=>key==='header') : sections;
  const liquidTree=['Cabeçalho','Página inicial','Rodapé'].map(group=><div className="nimbus-section-group" key={group}>
    <div className="design-group-label">{group === 'Cabeçalho' ? 'Header' : group === 'Página inicial' ? 'Modelo' : 'Footer'}</div>
    {nimbusSections.filter(item=>item.group===group).map(item=><React.Fragment key={item.id}>
      <div className="nimbus-tree-line">
        {item.blocks?.length ? <button type="button" className="nimbus-tree-toggle" aria-label={(expanded[item.id] ? 'Recolher ' : 'Expandir ')+item.name}
          aria-expanded={Boolean(expanded[item.id])} onClick={()=>setExpanded(value=>({...value,[item.id]:!value[item.id]}))}>{expanded[item.id] ? '⌄' : '›'}</button> : <span/>}
        <EditorRow icon={LayoutGrid} label={item.name} active={section==='liquid:'+item.id} onClick={()=>setSection('liquid:'+item.id)}/>
      </div>
      {expanded[item.id] && item.blocks?.map(block=><EditorRow key={block.id} child icon={Image} label={block.name}
        active={section==='liquid:'+block.id} onClick={()=>setSection('liquid:'+block.id)}/>)}
    </React.Fragment>)}
  </div>);
  const tree=theme.engine==='liquid' ? liquidTree : <><div className="design-group-label">Página inicial</div>{sections.map(([key,title,icon])=>
    <EditorRow key={key} icon={icon} label={title} active={section===key} onClick={()=>setSection(key)}/>)}</>;
  const message=<>{error && <p className="error-notice" role="alert">{error}</p>}{notice && <p className="notice" role="status">{notice}</p>}</>;
  return <EditorWorkspace onThemeSettings={()=>setSection('header')} checkoutEditorHref="#editor" workspaceClass={theme.engine === 'liquid' ? 'nimbus-editor' : ''} treeTitle={previewPage.label} name={name} status={theme.published ? 'Ativo':'Rascunho'} context={<PreviewPicker page={previewPage} onSelect={setPreviewPage} products={products} productTemplates={productTemplates} liquid={theme.engine==='liquid'}/>} exitHref="#loja" tree={previewPage.path==='/' ? tree : <p className="design-group-label">Os controles de seções estão disponíveis na página inicial.</p>}
    panel={liquidSection?.name || sections.find(([key])=>key===section)?.[1]} inspector={liquidInspector || inspector} device={device} setDevice={setDevice}
    history={history} save={save} saveDisabled={busy || !history.canUndo} message={error || notice ? message : null}>
    {theme.engine === 'liquid' ? <LiquidPreview base={nimbusUrl} path={previewPage.path} productTemplate={previewPage.productTemplate} name={name} revision={revision} mobile={device === 'mobile'} interactive/> : <StorefrontView config={config} products={products} preview/>}
  </EditorWorkspace>;
}








