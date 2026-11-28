import React, { useEffect, useState } from 'react';
import { Activity, ArrowDown, ArrowUp, Blocks, Copy, Package, Palette, Plus, RadioTower, Trash2 } from 'lucide-react';
import { EditorRow, EditorWorkspace, useEditorHistory } from './editor-workspace.jsx';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

const group = () => ({ quantity:1, variants:[], individual:false });
const newOffer = () => ({ id:crypto.randomUUID(), title:'', price:'', original:'', image:'', discount:'', shippingCode:'', badge:'', freeShipping:false, groups:[group()] });
const toInput = number => number ? (number / 100).toFixed(2) : '';
const cents = value => /^\d+(?:[.,]\d{1,2})?$/.test(value) ? Math.round(Number(value.replace(',','.')) * 100) : null;
const labels = { view_item:'Visualizações', select_offer:'Seleções de oferta', begin_checkout:'Checkouts iniciados', purchase:'Compras confirmadas' };
const fonts = { system:'Sistema', serif:'Serifada', mono:'Monoespaçada' };
const colors = { color:'Botão e destaque', background:'Fundo', text:'Texto', border:'Bordas', selected:'Fundo selecionado' };
const money = (value,currency) => new Intl.NumberFormat('pt-BR',{ style:'currency',currency:/^[A-Z]{3}$/.test(currency) ? currency : 'BRL' }).format((cents(value) || 0)/100);
const variantId = value => /^\d+$/.test(value) ? 'gid://shopify/ProductVariant/' + value : value;

function Panel({ title, children }) {
  return <Card className="surface management-panel"><h2>{title}</h2>{children}</Card>;
}
function ShopifyLookup({ api, configured, useVariant }) {
  const [query,setQuery] = useState('');
  const [result,setResult] = useState([]);
  const [status,setStatus] = useState('');
  async function search(event) {
    event.preventDefault(); setStatus('Buscando…');
    try {
      const items = await api('/api/widget-admin/shopify-products?' + new URLSearchParams({q:query}));
      setResult(items); setStatus(items.length ? '' : 'Nenhum produto encontrado.');
    } catch (error) { setResult([]); setStatus(error.message); }
  }
  if (!configured) return <p className="subtle">Configure a conexão Shopify para buscar produtos pelo nome. Os IDs também podem ser colados nos grupos da oferta.</p>;
  return <div className="management-form">
    <form className="actions" onSubmit={search}><Input aria-label="Buscar produtos na Shopify" placeholder="Nome do produto Shopify" minLength={2} required value={query} onChange={event => setQuery(event.target.value)}/><Button className="secondary-button">Buscar na Shopify</Button></form>
    {status && <p className="subtle" role="status">{status}</p>}
    <div className="widget-lookup">{result.map(product => <details key={product.id}>
      <summary>{product.title}</summary><div className="actions">{product.variants.nodes.map(variant => <Button type="button" key={variant.id} className="secondary-button"
        disabled={!useVariant} onClick={() => useVariant(variant.id)}>{variant.title === 'Default Title' ? 'Variante padrão' : variant.title} · {variant.price.currencyCode} {variant.price.amount}</Button>)}</div>
    </details>)}</div>
  </div>;
}
function GroupEditor({ data, update, remove, focus, index }) {
  return <fieldset className="widget-group" onFocus={focus}><legend>Grupo {index + 1}</legend>
    <div className="widget-fields">
      <label>Unidades<Input type="number" min={1} max={20} value={data.quantity} onChange={event => update({...data, quantity:Number(event.target.value)})}/></label>
      <label className="check-label"><input type="checkbox" checked={data.individual} onChange={event => update({...data,individual:event.target.checked})}/> Escolher variante por unidade</label>
    </div>
    <label>IDs de variantes Shopify<textarea value={data.variants.join(',')} placeholder="IDs separados por vírgula"
      onChange={event => update({...data,variants:event.target.value.split(',')})}/></label>
    {remove && <Button type="button" className="secondary-button fit" onClick={remove}>Remover grupo</Button>}
  </fieldset>;
}
function Preview({ config, mobile }) {
  const [selection,setSelection] = useState('');
  const t = config.theme;
  const selected = config.offers.some(item => item.id === selection) ? selection : config.selected || config.offers[0]?.id;
  return <div className={'widget-preview ' + (mobile ? 'is-mobile' : '')} style={{ background:t.background, color:t.text,
    fontFamily:{ system:'system-ui', serif:'Georgia,serif', mono:'monospace' }[t.font], borderRadius:t.radius }}>
    {!config.offers.length && <p className="subtle">Adicione uma oferta para visualizar o widget.</p>}
    <div className={'widget-preview-cards ' + (t.layout === 'horizontal' && !mobile ? 'is-horizontal' : '')} style={{gap:t.gap}}>
      {config.offers.map(item => <button key={item.id} onClick={() => setSelection(item.id)} className="widget-preview-card" aria-pressed={item.id === selected}
        style={{borderColor:item.id === selected ? t.color : t.border, background:item.id === selected ? t.selected : 'transparent', borderRadius:t.radius}}>
        {t.images && /^https:\/\//i.test(item.image) && <img src={item.image} referrerPolicy="no-referrer" alt="" />}
        <strong>{item.title || 'Nome da oferta'}</strong><span>{money(item.price,config.currency)}</span>
        {t.savings && cents(item.original) > cents(item.price) && <span><s>{money(item.original,config.currency)}</s> · −{Math.round(100 * (1 - cents(item.price)/cents(item.original)))}%</span>}
        {item.badge && <small>{item.badge}</small>}{item.freeShipping && <small>Frete grátis conforme as condições da loja</small>}
      </button>)}
    </div>
    {config.offers.length > 0 && <div className="widget-preview-cta" style={{background:t.color,borderRadius:t.radius}}>{config.button || 'Comprar agora'}</div>}
  </div>;
}

function WidgetEditor({ product, api, context }) {
  const [server,setServer] = useState(null);
  const history = useEditorHistory(null);
  const config = history.value;
  const [device,setDevice] = useState('desktop');
  const [active,setActive] = useState('');
  const [section,setSection] = useState('offers');
  const [targetGroup,setTargetGroup] = useState(0);
  const [error,setError] = useState('');
  const [notice,setNotice] = useState('');
  const [busy,setBusy] = useState(false);
  const path = '/api/widget-admin/' + encodeURIComponent(product);
  function load(data) {
    setServer(data);
    history.reset({...data.config, origins:data.config.origins.join('\n'), offers:data.config.offers.map(item => ({
      ...item, price:toInput(item.price), original:toInput(item.original)
    }))});
  }
  useEffect(() => {
    let current = true;
    api(path).then(data => { if (current) load(data); }, failure => { if (current) setError(failure.message); });
    return () => { current = false; };
  }, [path,api]);
  const update = (key,value) => history.change(current => ({...current,[key]:value}));
  const theme = (key,value) => history.change(current => ({...current, theme:{...current.theme,[key]:value}}));
  async function save(published) {
    setBusy(true); setError(''); setNotice('');
    try {
      const input = {...config, published, origins:config.origins.split(/\s+/).filter(Boolean).map(origin => origin.replace(/\/$/,'')),
        offers:config.offers.map(offer => ({
          ...offer, price:cents(offer.price), original:cents(offer.original),
          groups:offer.groups.map(item => ({...item, variants:item.variants.map(value => variantId(value.trim())).filter(Boolean)}))
        }))};
      load(await api(path,input));
      setNotice(published ? 'Widget publicado.' : 'Widget salvo como rascunho.');
    } catch (failure) { setError(failure.message); } finally { setBusy(false); }
  }
  if (!config) return <p role={error ? 'alert' : 'status'}>{error || 'Carregando widget…'}</p>;
  const offer = config.offers.find(item => item.id === active) || config.offers[0];
  const change = (key,value) => update('offers',config.offers.map(item => item.id === offer.id ? {...item,[key]:value} : item));
  const selectOffer = id => { setActive(id); setTargetGroup(0); };
  const move = offset => {
    const list = [...config.offers]; const index = list.findIndex(item => item.id === offer.id);
    if (!list[index + offset]) return;
    [list[index],list[index+offset]] = [list[index+offset],list[index]];
    update('offers',list);
  };
  const index = config.offers.findIndex(item => item.id === offer?.id);
  const snippet = server.id && server.publicOrigin ?
    '<div id="checkouter-' + server.id + '"></div>\n<script src="' + server.publicOrigin + '/sdk/widget.js" data-checkout-id="' + server.id + '" data-target="checkouter-' + server.id + '" async></script>' : '';
  const ready = Boolean(server.publicOrigin && server.shop && server.webhookConfigured);
  const sections = [['offers','Ofertas',Blocks],['style','Estilo',Palette],['publish','Publicação',RadioTower],['stats','Eventos registrados',Activity]];
  const tree = <><div className="design-group-label">Widget</div>{sections.map(([id,label,icon]) => <React.Fragment key={id}>
    <EditorRow label={label} icon={icon} active={section === id && (id !== 'offers' || !offer)} branch={id === 'offers'} onClick={() => setSection(id)}/>
    {id === 'offers' && config.offers.map((item,i) => <EditorRow key={item.id} child icon={Package} label={item.title || 'Oferta ' + (i+1)}
      active={section === 'offers' && offer?.id === item.id} onClick={() => { setSection('offers'); selectOffer(item.id); }}/>)}
  </React.Fragment>)}</>;
  const inspector = <div className="design-properties widget-inspector">
        <div hidden={section !== 'publish'}><Panel title="Publicação">
      <p className="subtle">{server.config.published ? 'Publicado' : 'Rascunho'}{server.id ? ' · ' + server.id : ''}</p>
      {!ready && <p className="subtle">Para publicar, configure o endereço HTTPS público, a Storefront API e o webhook da Shopify no servidor.</p>}
      <label className="widget-label">Domínios autorizados<textarea placeholder="https://minhaloja.com" value={config.origins} onChange={event => update('origins',event.target.value)}/></label>
      <div className="actions">
        {!server.config.published && <Button className="secondary-button" disabled={busy} onClick={() => save(false)}>Salvar rascunho</Button>}
        <Button className="primary-button" disabled={busy || !ready} onClick={() => save(true)}>{server.config.published ? 'Atualizar publicação' : 'Publicar widget'}</Button>
        {server.config.published && <Button className="secondary-button" disabled={busy} onClick={() => save(false)}>Despublicar</Button>}
      </div>
      {snippet && <><p className="subtle">No editor de temas da Shopify, adicione uma seção Custom Liquid ou HTML compatível na página de vendas e cole este código.</p>
        <textarea className="widget-snippet" readOnly aria-label="Script de instalação" value={snippet}/>
        <Button className="secondary-button fit" onClick={async () => {
          try { await navigator.clipboard.writeText(snippet); setNotice('Script copiado.'); } catch { setError('Copie o código no campo de instalação.'); }
        }}><Copy size={16}/>Copiar script</Button></>}
    </Panel></div>
      <div hidden={section !== 'offers'}><Panel title="Ofertas">
        <div className="filter-row">{config.offers.map((item,i) => <Button className="secondary-button" key={item.id} aria-pressed={offer?.id === item.id}
          onClick={() => selectOffer(item.id)}>{item.title || 'Oferta ' + (i+1)}</Button>)}
          <Button className="secondary-button" disabled={config.offers.length >= 20} onClick={() => {const item = newOffer(); update('offers',[...config.offers,item]); selectOffer(item.id);}}><Plus size={16}/>Adicionar oferta</Button></div>
        {offer && <div className="management-form">
          <div className="actions"><Button className="secondary-button" aria-label="Mover oferta para cima" disabled={index === 0} onClick={() => move(-1)}><ArrowUp size={16}/></Button>
            <Button className="secondary-button" aria-label="Mover oferta para baixo" disabled={index >= config.offers.length-1} onClick={() => move(1)}><ArrowDown size={16}/></Button>
            <Button className="secondary-button" onClick={() => { update('offers',config.offers.filter(item => item.id !== offer.id)); selectOffer(''); }}><Trash2 size={16}/>Remover da edição</Button></div>
          <label>Nome da oferta<Input value={offer.title} onChange={event => change('title',event.target.value)}/></label>
          <div className="widget-fields">{[['price','Preço promocional'],['original','Preço original'],['badge','Selo'],['discount','Código de desconto Shopify']].map(([key,label]) => <label key={key}>{label}<Input value={offer[key]} onChange={event => change(key,event.target.value)}/></label>)}</div>
          <label>URL HTTPS da imagem<Input type="url" value={offer.image} onChange={event => change('image',event.target.value)}/></label>
          <label className="check-label"><input type="checkbox" checked={offer.freeShipping} onChange={event => change('freeShipping',event.target.checked)}/> Exibir frete grátis</label>
          {offer.freeShipping && <label>Código de frete grátis Shopify<Input value={offer.shippingCode} onChange={event => change('shippingCode',event.target.value)}/></label>}
          <label className="check-label"><input type="radio" name="preselected-offer" checked={(config.selected || config.offers[0]?.id) === offer.id} onChange={() => update('selected',offer.id)}/> Pré-selecionar esta oferta</label>
          {offer.groups.map((item,i) => <GroupEditor key={i} data={item} index={i} focus={() => setTargetGroup(i)}
            update={next => change('groups',offer.groups.map((current,j) => j === i ? next : current))}
            remove={offer.groups.length > 1 ? () => {change('groups',offer.groups.filter((_,j) => j !== i)); setTargetGroup(0);} : undefined} />)}
          <Button className="secondary-button fit" disabled={offer.groups.length >= 10} onClick={() => { change('groups',[...offer.groups,group()]); setTargetGroup(offer.groups.length); }}><Plus size={16}/>Adicionar grupo ao kit</Button>
          <p className="subtle">A busca adiciona variantes ao grupo {targetGroup+1}. Selecione um campo de outro grupo para mudar o destino.</p>
          <ShopifyLookup api={api} configured={server.shop} useVariant={id =>
            change('groups',offer.groups.map((item,i) => i === targetGroup ? {...item, variants:[...new Set([...item.variants,id])]} : item))}/>
        </div>}
      </Panel></div>
        <div hidden={section !== 'style'}><Panel title="Estilo do widget"><div className="management-form">
          <div className="widget-fields">
            <label>Texto do botão<Input value={config.button} onChange={event => update('button',event.target.value)}/></label>
            <label>Moeda ISO<Input value={config.currency} maxLength={3} onChange={event => update('currency',event.target.value.toUpperCase())}/></label>
            <label>Layout<select value={config.theme.layout} onChange={event => theme('layout',event.target.value)}><option value="vertical">Vertical</option><option value="horizontal">Horizontal</option></select></label>
            <label>Tipografia<select value={config.theme.font} onChange={event => theme('font',event.target.value)}>{Object.entries(fonts).map(([value,name]) => <option key={value} value={value}>{name}</option>)}</select></label>
            <label>Cantos<Input type="number" min={0} max={28} value={config.theme.radius} onChange={event => theme('radius',Number(event.target.value))}/></label>
            <label>Espaçamento<Input type="number" min={4} max={24} value={config.theme.gap} onChange={event => theme('gap',Number(event.target.value))}/></label>
            {Object.entries(colors).map(([key,label]) => <label key={key}>{label}<Input type="color" value={config.theme[key]} onChange={event => theme(key,event.target.value)}/></label>)}
          </div>
          {[['images','Exibir imagens'],['savings','Exibir preços originais e descontos']].map(([key,label]) => <label key={key} className="check-label">
            <input type="checkbox" checked={config.theme[key]} onChange={event => theme(key,event.target.checked)}/>{label}</label>)}
        </div></Panel></div>
        <div hidden={section !== 'stats'}><Panel title="Eventos registrados"><div className="widget-stats">{Object.entries(labels).map(([key,label]) => <div key={key}>
      <strong>{server.stats.find(item => item.name === key)?.total || 0}</strong><span>{label}</span>
    </div>)}</div></Panel></div></div>;
  const message = <>{error && <p className="error-notice" role="alert">{error}</p>}{notice && <p className="notice" role="status">{notice}</p>}</>;
  return <EditorWorkspace name="Widgets de Ofertas" status={server.config.published ? 'Ativo' : 'Rascunho'} context={context}
    tree={tree} panel={sections.find(([id]) => section === id)[1]} inspector={inspector} device={device} setDevice={setDevice}
    history={history} message={error || notice ? message : null} saveDisabled={busy || !history.canUndo || (server.config.published && !ready)}
    save={() => save(server.config.published)}>
    <div className="design-widget-document"><Preview config={config} mobile={device === 'mobile'} /></div>
  </EditorWorkspace>;
}
export function OfferWidgets({ api }) {
  const [products,setProducts] = useState(null);
  const [selected,setSelected] = useState('');
  const [error,setError] = useState('');
  useEffect(() => {
    let current = true;
    api('/api/catalog').then(data => {
      if (!current) return;
      const mains = data.products.filter(item => item.type === 'principal');
      const target = new URLSearchParams(location.search).get('widget');
      setProducts(mains); setSelected(mains.some(item => item.id === target) ? target : mains[0]?.id || '');
    }, failure => { if (current) setError(failure.message); });
    return () => { current = false; };
  },[api]);
  if (!products) return <p role={error ? 'alert' : 'status'}>{error || 'Carregando…'}</p>;
  if (!selected) return <Panel title="Produtos"><p>Crie um produto principal para configurar seu widget.</p><a href="#produtos">Abrir Produtos</a></Panel>;
  const picker = <select className="design-context-select" aria-label="Checkout vinculado" value={selected} onChange={event => setSelected(event.target.value)}>
    {products.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
  </select>;
  return <WidgetEditor key={selected} api={api} product={selected} context={picker}/>;
}

