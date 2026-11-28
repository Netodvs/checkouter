import React, { useEffect, useState } from 'react';
import { ArrowUpRight, Copy, Image, LayoutTemplate, Palette, PanelTop, Type } from 'lucide-react';
import { CheckoutPaymentForm, CheckoutVisual, paymentLabels } from './buyer-checkout.jsx';
import { EditorRow, EditorWorkspace, useEditorHistory } from './editor-workspace.jsx';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
export const priceLabel = cents => brl.format(cents / 100);
function Panel({ title, children }) {
  return <Card className="surface management-panel"><h2>{title}</h2>{children}</Card>;
}
function AssetField({ label, value, update, fail }) {
  async function choose(event) {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type) || file.size > 1024 * 1024) {
      fail('Use PNG, JPEG, WebP ou GIF de até 1 MB.'); return;
    }
    const reader = new FileReader();
    reader.onload = () => update(String(reader.result));
    reader.onerror = () => fail('Não foi possível ler a imagem.');
    reader.readAsDataURL(file);
  }
  return <div className="management-field"><label>{label}<Input type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={choose} /></label>
    {value && <Button type="button" className="secondary-button" onClick={() => update('')}>Remover {label.toLowerCase()}</Button>}</div>;
}

export function ManageCheckout({ route, api }) {
  const [state, setState] = useState(null);
  const history = useEditorHistory(null);
  const settings = history.value;
  const [section,setSection] = useState('layout');
  const [previewOffers,setPreviewOffers] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [previewDevice, setPreviewDevice] = useState('desktop');
  useEffect(() => {
    let current = true;
    api('/api/catalog').then(data => {
      if (current) { setState(data); history.reset(data.settings); }
    }).catch(failure => { if (current) setError(failure.message); });
    return () => { current = false; };
  }, [api]);
  const change = (key, value) => history.change(current => ({ ...current, [key]: value }));
  async function save(path, input, onSuccess) {
    setBusy(true); setError(''); setNotice('');
    try {
      const data = await api('/api/catalog/' + path, input);
      setState(data); history.reset(data.settings);
      onSuccess?.();
      setNotice('Alterações salvas.');
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }
  const message = <>{error && <p className="error-notice" role="alert">{error}</p>}{notice && <p className="notice" role="status">{notice}</p>}</>;
  if (!state) return error ? message : <p role="status">Carregando…</p>;
  const mainProducts = state.products.filter(item => item.type === 'principal');
  const submit = (path, input, next) => event => {
    event.preventDefault();
    save(path, input, next);
  };
  const openCheckout = (id = '') => '/checkout' + (id ? '?produto=' + encodeURIComponent(id) : '');
  if (route === 'gateways') return <>{message}<Panel title="Gateway e meios de pagamento">
    <form className="management-form" onSubmit={submit('gateways', { gateway: settings.gateway, methods: settings.methods })}>
      <label>Gateway<select value={settings.gateway} onChange={event => change('gateway', event.target.value)}><option value="simulador">Simulador local</option></select></label>
      <p className="subtle">Os meios selecionados aparecem no checkout de teste. O simulador não processa cobranças.</p>
      <fieldset><legend>Meios de pagamento</legend>{Object.entries(paymentLabels).map(([key, label]) => <label className="check-label" key={key}>
        <input type="checkbox" checked={settings.methods.includes(key)} onChange={event => change('methods', event.target.checked ? [...settings.methods, key] : settings.methods.filter(item => item !== key))} />{label}</label>)}</fieldset>
      <Button className="primary-button fit" disabled={busy}>Salvar meios de pagamento</Button>
    </form>
  </Panel></>;

  if (route === 'dominio') return <>{message}<Panel title="Endereço do checkout">
    <form className="management-form" onSubmit={submit('dominio', { domain: settings.domain })}>
      <label>Domínio personalizado<Input placeholder="checkout.sualoja.com" value={settings.domain} onChange={event => change('domain', event.target.value)} /></label>
      <p className="subtle">O domínio salvo é o endereço planejado. A ativação externa exige hospedagem com HTTPS e configuração de DNS.</p>
      <Button className="primary-button fit" disabled={busy}>Salvar domínio</Button>
    </form>
    <div className="actions"><span>{location.origin}/checkout</span><Button className="secondary-button" onClick={async () => {
      try { await navigator.clipboard.writeText(location.origin + '/checkout'); setNotice('Link local copiado.'); }
      catch { setError('Não foi possível copiar o link.'); }
    }}><Copy size={16} />Copiar link local</Button></div>
    {state.settings.domain && <p className="subtle">Domínio cadastrado: {state.settings.domain}</p>}
  </Panel></>;

  const preview = mainProducts.find(item => item.active);
  const previewBumps = state.products.filter(item => item.type === 'bump' && item.active && item.parent === preview?.id);
  const previewTotal = (preview?.price || 0) + previewBumps.filter(item => previewOffers.includes(item.id)).reduce((sum,item) => sum + item.price,0);
  const sections = [
    ['layout','Layout',LayoutTemplate], ['title','Marca e logo',Type], ['payment','Botão e cor',Palette], ['banner','Banner',PanelTop], ['image','Imagem do produto',Image]
  ];
  const panel = sections.find(([id]) => id === section)[1];
  const tree = <><div className="design-group-label">Checkout</div>{sections.map(([id,label,icon]) =>
    <EditorRow key={id} label={label} icon={icon} active={section === id} onClick={() => setSection(id)} />)}</>;
  const inspector = <div className="management-form design-properties">
    {section === 'layout' && <fieldset><legend>Layout do checkout</legend>
      {[['loja', 'Loja · estilo Shopify'], ['compacto', 'Pagamento · estilo Stripe']].map(([id, label]) => <label className="check-label template-choice" key={id}>
        <input type="radio" name="layout" checked={settings.style === id} onChange={() => change('style', id)} />{label}</label>)}
    </fieldset>}
    {section === 'title' && <><label>Título<Input maxLength={100} placeholder="Checkout" value={settings.title} onChange={event => change('title', event.target.value)} /></label><AssetField label="Logo do checkout" value={settings.logo || ''} update={value => change('logo',value)} fail={setError}/></>}
    {section === 'payment' && <><label>Texto do botão<Input maxLength={60} placeholder="Simular pagamento" value={settings.payLabel || ''} onChange={event => change('payLabel',event.target.value)}/></label><label>Cor de destaque<Input type="color" value={settings.accent || '#202020'} onChange={event => change('accent',event.target.value)}/></label><Button variant="outline" onClick={() => change('accent','')}>Restaurar cor padrão</Button></>}
    {section === 'banner' && <AssetField label="Banner" value={settings.banner} update={value => change('banner', value)} fail={setError} />}
    {section === 'image' && <AssetField label="Imagem" value={settings.image} update={value => change('image', value)} fail={setError} />}
  </div>;
  return <EditorWorkspace name="Editor de checkout" status="Ativo" device={previewDevice} setDevice={setPreviewDevice}
    history={history} tree={tree} panel={panel} inspector={inspector} message={error || notice ? message : null}
    context={<a className="design-context-link" href={openCheckout(preview?.id)} target="_blank" rel="noreferrer">Ver checkout <ArrowUpRight size={13}/></a>}
    save={() => save('editor',settings)} saveDisabled={busy || !history.canUndo}>
    <div className="design-checkout-document">
      <CheckoutVisual settings={settings} product={preview} bumps={previewBumps} selected={previewOffers} total={previewTotal}>
        <CheckoutPaymentForm key={settings.methods.join(',')} settings={settings} bumps={previewBumps} selected={previewOffers} total={previewTotal} preview
          toggleBump={(id,checked) => setPreviewOffers(current => checked ? [...current,id] : current.filter(item => item !== id))} />
      </CheckoutVisual>
    </div>
  </EditorWorkspace>;
}



