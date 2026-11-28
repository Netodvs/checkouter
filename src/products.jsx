import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowUpRight, Bold, Image, Italic, Plus, Search, Upload, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

const money = new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
const statusLabels = {active:'Ativo',draft:'Rascunho',archived:'Arquivado'};
const stateOf = item => item.status || (item.active ? 'active' : 'draft');
const editUrl = id => '#produto-editar?id=' + encodeURIComponent(id);
const publicUrl = id => '/checkout?produto=' + encodeURIComponent(id);
const priceText = amount => (amount / 100).toFixed(2).replace('.',',');
const priceValue = value => /^\d+(?:[.,]\d{1,2})?$/.test(value.trim()) ? Math.round(Number(value.replace(',','.'))*100) : NaN;
const stockValue = value => value === '' ? null : Number(value);
const draft = { name:'', description:'', price:'', stock:'', category:'', vendor:'', productType:'', tags:'', status:'draft', type:'principal', parent:'', images:[], variants:[], templateSuffix:'' };
const variantDraft = () => ({ id:crypto.randomUUID(), name:'', price:'', sku:'', stock:'', image:'', options:[] });

function useCatalog(api) {
  const [data,setData] = useState(null);
  const [error,setError] = useState('');
  useEffect(() => {
    let active = true;
    api('/api/catalog').then(result => { if (active) setData(result); }, failure => { if (active) setError(failure.message); });
    return () => {active = false;};
  },[api]);
  return {data,error};
}
function Surface({ children, className = '' }) { return <section className={'product-surface ' + className}>{children}</section>; }
function Chip({ status }) { return <span className={'product-chip chip-' + status}>{statusLabels[status]}</span>; }
function ProductPhoto({ url, className = '' }) {
  return <span className={'product-photo ' + className}>{url ? <img src={url} alt="" loading="lazy" referrerPolicy="no-referrer"/> : <Image size={16} aria-hidden="true"/>}</span>;
}
function inventory(item) {
  if (!item.variants?.length) return item.stock ?? null;
  const count = item.variants.filter(variant => variant.stock != null);
  return count.length === item.variants.length ? count.reduce((sum,variant) => sum+variant.stock,0) : null;
}
function ProductList({ products }) {
  const [search,setSearch] = useState('');
  const [status,setStatus] = useState('all');
  const [kind,setKind] = useState('all');
  const matches = products.filter(item => (status === 'all' || stateOf(item) === status) && (kind === 'all' || item.type === kind) &&
    [item.name,item.vendor,item.category,item.shopifyHandle,...(item.variants || []).map(variant => variant.sku)].some(value => value?.toLowerCase().includes(search.trim().toLowerCase())));
  return <>
    <div className="products-top"><h1>Produtos</h1><div className="actions">
      <Button className="product-button" variant="outline" asChild><a href="#produtos-importar">Importar</a></Button>
      <Button className="product-button product-button-main" asChild><a href="#produto-novo">Adicionar produto</a></Button>
    </div></div>
    <div className="products-counts">
      <span>Catálogo</span>
      <div><strong>Produtos cadastrados</strong><p>{products.length}</p></div>
      <div><strong>Produtos ativos</strong><p>{products.filter(item => item.active).length}</p></div>
      <div><strong>Order bumps</strong><p>{products.filter(item => item.type === 'bump').length}</p></div>
    </div>
    <div className="product-filters">
      <select aria-label="Status do produto" value={status} onChange={event => setStatus(event.target.value)}>
        <option value="all">Todos</option>{Object.entries(statusLabels).map(([key,name]) => <option key={key} value={key}>{name}</option>)}</select>
      <label><Search size={15}/><input type="search" value={search} onChange={event => setSearch(event.target.value)} aria-label="Pesquisar produtos" placeholder="Pesquisar e filtrar"/></label>
      <select aria-label="Tipo no checkout" value={kind} onChange={event => setKind(event.target.value)}><option value="all">Todos os tipos</option><option value="principal">Principais</option><option value="bump">Order bumps</option></select>
    </div>
    <div className="product-table-wrap">
      <table className="product-table"><thead><tr>{['Produto','Status','Estoque','Categoria','Canais de vendas','Tipo de produto','Fabricante'].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
        <tbody>{matches.map(item => {
          const count = inventory(item);
          const variants = item.variants?.length || 0;
          return <tr key={item.id}>
            <td><a className="product-name-link" href={editUrl(item.id)}><ProductPhoto url={item.images?.[0]}/><strong>{item.name}</strong></a></td>
            <td><Chip status={stateOf(item)}/></td>
            <td>{count === null ? 'Não informado' : <span className={count <= 0 ? 'product-low-stock' : ''}>{count} em estoque</span>}{variants ? ' · ' + variants + (variants === 1 ? ' variante' : ' variantes') : ''}</td>
            <td>{item.category || '—'}</td><td>{item.active && item.type === 'principal' ? 'Checkout' : '—'}</td>
            <td>{item.productType || (item.type === 'bump' ? 'Order bump' : 'Principal')}</td><td>{item.vendor || '—'}</td>
          </tr>;
        })}</tbody>
      </table>
      {!matches.length && <p className="product-empty">Nenhum produto corresponde aos filtros.</p>}
    </div>
  </>;
}
function ProductEditor({ item, products, productTemplates, api }) {
  const [form,setForm] = useState(() => item ? { ...draft, ...item, status:stateOf(item), price:priceText(item.price), stock:item.stock ?? '',
    tags:(item.tags || []).join(', '), variants:(item.variants || []).map(row => ({...row,price:priceText(row.price),stock:row.stock ?? ''})) } : draft);
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const [mediaUrl,setMediaUrl] = useState('');
  const description = useRef(null);
  const update = (key,value) => setForm(current => ({ ...current,[key]:value }));
  const change = event => update(event.target.name,event.target.value);
  const field = (name,label,props = {}) => <label>{label}<Input name={name} value={form[name]} onChange={change} {...props}/></label>;
  function addImage(value) {
    setForm(current => ({...current,images:[...new Set([...current.images,value])].slice(0,30)}));
  }
  function upload(event) {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type) || file.size > 1048576) { setError('Use uma imagem PNG, JPEG, WebP ou GIF de até 1 MB.'); return; }
    const reader = new FileReader();
    reader.onload = () => addImage(String(reader.result));
    reader.onerror = () => setError('Não foi possível ler a imagem.');
    reader.readAsDataURL(file);
  }
  function format(marker) {
    const input=description.current;
    const start=input.selectionStart,end=input.selectionEnd;
    if (start === end) { input.focus(); return; }
    update('description',form.description.slice(0,start)+marker+form.description.slice(start,end)+marker+form.description.slice(end));
    input.focus();
  }
  function setVariant(id,key,value) {
    update('variants',form.variants.map(row => row.id === id ? {...row,[key]:value} : row));
  }
  async function save(event) {
    event.preventDefault();
    setBusy(true); setError('');
    try {
      const base = priceValue(form.price);
      if (!Number.isFinite(base) || form.variants.some(row => !Number.isFinite(priceValue(row.price)))) throw new Error('Informe preços válidos em reais.');
      await api('/api/catalog/product',{ ...form, price:base, stock:stockValue(form.stock), tags:form.tags.split(',').map(value=>value.trim()).filter(Boolean),
        variants:form.variants.map(row => ({...row,price:priceValue(row.price),stock:stockValue(row.stock)})) });
      location.hash='produtos';
    } catch (failure) {setError(failure.message);}
    finally {setBusy(false);}
  }
  const options = new Map();
  for (const row of form.variants) for (const option of row.options || []) {
    if (!options.has(option.name)) options.set(option.name,new Set());
    options.get(option.name).add(option.value);
  }
  return <form className="product-editor" onSubmit={save}>
    <div className="products-top">
      <a className="product-back" href="#produtos" aria-label="Voltar para Produtos"><ArrowLeft size={16}/>Produtos</a>
      <div className="actions">{item?.active && item.type === 'principal' && <Button variant="outline" className="product-button" asChild><a href={publicUrl(item.id)}>Visualizar <ArrowUpRight size={14}/></a></Button>}
        <Button className="product-button product-button-main" type="submit" disabled={busy}>{busy ? 'Salvando…' : 'Salvar'}</Button></div>
    </div>
    {error && <p className="error-notice" role="alert">{error}</p>}
    <div className="product-edit-grid">
      <div className="product-edit-main">
        <div className="product-title"><h1>{item ? item.name : 'Adicionar produto'}</h1><Chip status={form.status}/></div>
        <Surface className="product-fields">
          {field('name','Título',{required:true,maxLength:255,placeholder:'Ex.: Camiseta de algodão'})}
          <label htmlFor="product-description">Descrição</label>
          <div className="product-description">
            <div className="product-format">
              <span>Parágrafo</span>
              <button type="button" onClick={() => format('**')} aria-label="Negrito na seleção"><Bold size={15}/></button>
              <button type="button" onClick={() => format('*')} aria-label="Itálico na seleção"><Italic size={15}/></button>
            </div>
            <textarea id="product-description" ref={description} name="description" value={form.description} onChange={change} maxLength={30000}/>
          </div>
          <div className="product-media"><strong>Mídias</strong>
            <div className="product-media-grid">{form.images.map((url,index) => <div key={url}>
              <ProductPhoto url={url}/><button type="button" aria-label={'Remover imagem ' + (index+1)} onClick={() => update('images',form.images.filter(source => source !== url))}><X size={14}/></button>
            </div>)}<label className="product-upload"><Plus size={20}/><span>Adicionar mídia</span><input type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={upload}/></label></div>
            <div className="actions"><Input type="text" placeholder="URL da imagem" value={mediaUrl} onChange={event => setMediaUrl(event.target.value)} aria-label="URL da imagem"/>
              <Button type="button" variant="outline" onClick={() => {
                if (!/^https?:\/\/[^\s]+$/i.test(mediaUrl.trim())) {setError('Informe uma URL de imagem válida.');return;}
                addImage(mediaUrl.trim());setMediaUrl('');setError('');
              }}>Adicionar URL</Button></div>
          </div>
          {field('category','Categoria')}
        </Surface>
        <Surface className="product-fields"><h2>Preço e estoque</h2><div className="product-field-columns">
          {field('price','Preço base em reais',{required:true,inputMode:'decimal',placeholder:'0,00'})}
          {field('stock','Estoque base',{type:'number',step:1})}
        </div></Surface>
        <div className="product-variants-heading"><h2>Variantes</h2><Button type="button" className="product-button" variant="outline"
          onClick={() => update('variants',[...form.variants,{...variantDraft(),price:form.price}])}><Plus size={15}/>Adicionar variante</Button></div>
        <Surface className="product-variants">
          {options.size > 0 && <div className="product-option-summary">{[...options].map(([name,values]) => <div key={name}><strong>{name}</strong>
            <div>{[...values].map(value => <span key={value}>{value}</span>)}</div></div>)}</div>}
          {form.variants.length ? <div className="product-table-wrap"><table className="product-table"><thead><tr>{['Variante','SKU','Preço (R$)','Disponível',''].map(key => <th key={key}>{key}</th>)}</tr></thead>
            <tbody>{form.variants.map(row => <tr key={row.id}>
              <td><div className="product-name-link"><ProductPhoto url={row.image}/><Input aria-label="Nome da variante" required value={row.name} onChange={event => setVariant(row.id,'name',event.target.value)}/></div></td>
              <td><Input aria-label="SKU da variante" value={row.sku} onChange={event => setVariant(row.id,'sku',event.target.value)}/></td>
              <td><Input aria-label="Preço da variante" required inputMode="decimal" value={row.price} onChange={event => setVariant(row.id,'price',event.target.value)}/></td>
              <td><Input aria-label="Estoque da variante" type="number" step={1} value={row.stock} onChange={event => setVariant(row.id,'stock',event.target.value)}/></td>
              <td><Button type="button" variant="ghost" aria-label={'Remover variante ' + row.name} onClick={() => update('variants',form.variants.filter(variant => variant.id !== row.id))}><X size={15}/></Button></td>
            </tr>)}</tbody></table></div> : <p className="subtle">Adicione variantes se o produto tiver opções como cor ou tamanho.</p>}
        </Surface>
      </div>
      <aside className="product-edit-aside product-fields" aria-label="Organização do produto">
        <label>Status<select name="status" value={form.status} onChange={change}>{Object.entries(statusLabels).map(([key,label]) => <option key={key} value={key}>{label}</option>)}</select></label>
        <div className="product-aside-section"><h2>Publicação</h2><p>{form.status === 'active' && form.type === 'principal' ? 'Canal de vendas: Checkout' : 'Sem checkout público'}</p></div>
        <div className="product-aside-section product-fields"><h2>Organização do produto</h2>
          {form.type==='principal' && productTemplates?.length>0 && <label>Modelo de página<select name="templateSuffix" value={form.templateSuffix} onChange={change}>
            <option value="">Produto padrão</option>
            {productTemplates.filter(model=>model.suffix).map(model=><option key={model.suffix} value={model.suffix}>{model.suffix}</option>)}
          </select></label>}
          <label>Tipo no checkout<select name="type" value={form.type} onChange={change}><option value="principal">Produto principal</option><option value="bump">Order bump</option></select></label>
          {form.type === 'bump' && <label>Produto principal<select name="parent" required value={form.parent} onChange={change}><option value="">Selecione um produto</option>
            {products.filter(row => row.id !== form.id && row.type === 'principal').map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>}
          {field('productType','Tipo de produto')}{field('vendor','Fabricante')}{field('tags','Tags',{placeholder:'Separe por vírgula'})}
          {item?.shopifyHandle && <p className="subtle">Identificador Shopify: {item.shopifyHandle}</p>}
        </div>
      </aside>
    </div>
  </form>;
}
function ProductImport({ api }) {
  const [csv,setCsv] = useState('');
  const [filename,setFilename] = useState('');
  const [report,setReport] = useState(null);
  const [done,setDone] = useState(false);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  async function choose(event) {
    const file=event.target.files[0]; if (!file) return;
    setReport(null);setDone(false);setError('');setCsv('');setFilename(file.name);
    if (file.size > 5*1024*1024) {setError('Selecione um CSV de até 5 MB.');return;}
    try {setCsv(await file.text());} catch {setError('Não foi possível ler o arquivo.');}
  }
  async function send(preview) {
    setBusy(true);setError('');
    try {setReport(await api('/api/catalog/import',{csv,preview}));setDone(!preview);}
    catch (failure) {setError(failure.message);}
    finally {setBusy(false);}
  }
  return <>
    <div className="products-top"><h1>Importar produtos</h1><Button variant="outline" className="product-button" asChild><a href="#produtos">Voltar para Produtos</a></Button></div>
    <Surface className="product-fields product-import"><h2>CSV da Shopify</h2><p>Selecione o arquivo exportado em Produtos na Shopify. Produtos com o mesmo identificador já importado serão mantidos.</p>
      <label className="product-import-file"><Upload size={20}/><span>{filename || 'Adicionar arquivo CSV'}</span><input type="file" accept=".csv,text/csv" onChange={choose}/></label>
      {error && <p className="error-notice" role="alert">{error}</p>}
      <div className="actions"><Button className="product-button" variant="outline" disabled={!csv || busy || done} onClick={() => send(true)}>Pré-visualizar importação</Button>
        {report && !done && <Button className="product-button product-button-main" disabled={!report.count || busy} onClick={() => send(false)}>Importar {report.count} produtos</Button>}
        {done && <Button className="product-button product-button-main" asChild><a href="#produtos">Ver catálogo</a></Button>}</div>
      {report && <div className="product-import-result" role="status"><strong>{report.count} {done ? 'importados' : 'prontos para importar'} · {report.skipped} já existentes · {report.issues.length} com erro</strong>
        {report.samples.map(item => <p key={item.handle}>{item.name} · {money.format(item.price/100)}{item.variants ? ' · ' + item.variants + ' variantes' : ''}</p>)}
        {report.issues.slice(0,12).map((item,index) => <p className="product-low-stock" key={index}>{item.handle}: {item.message}</p>)}</div>}
    </Surface>
  </>;
}

export function Products({ route, api }) {
  if (route === 'produtos-importar') return <ProductImport api={api}/>;
  return <CatalogScreen route={route} api={api}/>;
}
function CatalogScreen({ route, api }) {
  const {data,error} = useCatalog(api);
  if (error) return <p className="error-notice" role="alert">{error}</p>;
  if (!data) return <p role="status">Carregando produtos…</p>;
  if (route === 'produtos') return <ProductList products={data.products}/>;
  const id = new URLSearchParams(location.hash.split('?')[1]).get('id');
  const item = data.products.find(product => product.id === id);
  if (route === 'produto-editar' && !item) return <p>Produto não encontrado. <a href="#produtos">Voltar para Produtos</a></p>;
  return <ProductEditor item={item} products={data.products} productTemplates={data.productTemplates} api={api}/>;
}
