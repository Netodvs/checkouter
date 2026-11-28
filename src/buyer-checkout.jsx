import React, { useState } from 'react';
import { ArrowLeft, CreditCard, LockKeyhole, Package, ShoppingBag } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

import logo from '@/assets/checkouter-logo.png';

export const paymentLabels = { cartao:'Cartão', pix:'Pix', boleto:'Boleto' };
const brl = new Intl.NumberFormat('pt-BR', { style:'currency', currency:'BRL' });
const money = value => brl.format(value / 100);

export function CheckoutVisual({ settings, product, bumps = [], selected = [], total, back, children }) {
  const compact = settings.style === 'compacto';
  const title = settings.title;
  const extras = bumps.filter(item => selected.includes(item.id));
  const base = product?.price ?? 0;
  const amount = total ?? base + extras.reduce((sum,item) => sum + item.price,0);
  const image = settings.image || product?.variantImage || product?.images?.[0];
  const picture = image ? <img src={image} alt="" referrerPolicy="no-referrer" /> : <Package size={24} strokeWidth={1.35}/>;
  const brand = <div className="buyer-brand">
    <div className="buyer-brand-name">{compact && <span className="buyer-brand-icon"><ShoppingBag size={15}/></span>}{settings.logo || !title ? <span className={'buyer-brand-logo' + (settings.logo ? ' buyer-brand-logo-custom' : '')}><img src={settings.logo || logo} alt={title || "Checkouter"} /></span> : title}</div>
    {!compact && <ShoppingBag className="buyer-brand-bag" size={22} strokeWidth={1.5} aria-hidden="true"/>}
  </div>;
  const returnLink = back && <a className="buyer-return" href={back}><ArrowLeft size={13}/> Voltar ao painel</a>;
  return <div className={'buyer-checkout ' + (compact ? 'buyer-compact' : 'buyer-store')} style={settings.accent ? {'--buyer-accent':settings.accent} : undefined}>
    {!compact && <header className="buyer-header">{brand}</header>}
    {settings.banner && <img className="buyer-banner" src={settings.banner} alt="Banner do checkout"/>}
    <div className="buyer-grid">
      <div className="buyer-form-pane"><div className="buyer-form-inner">{children}
        <div className="buyer-footer">{returnLink}<span>Ambiente de teste</span></div>
      </div></div>
      <aside className="buyer-summary-pane" aria-label="Resumo do pedido"><div className="buyer-summary-inner">
        {compact && <>{brand}<div className="buyer-amount-heading"><p>{product?.name || 'Produto principal'}</p><strong>{money(amount)}</strong></div></>}
        {product?.lines ? product.lines.map((line,index) => <div className="buyer-line" key={index}>
          <span className="buyer-thumb">{line.image ? <img src={line.image} alt="" referrerPolicy="no-referrer"/> : <Package size={24} strokeWidth={1.35}/>}
            <span className="buyer-qty">{line.quantity}</span></span>
          <div className="buyer-line-title"><strong>{line.name}</strong>{line.variant && <small>{line.variant}</small>}</div>
          <span>{money(line.price*line.quantity)}</span>
        </div>) : <div className="buyer-line">
          <span className="buyer-thumb">{picture}{!compact && <span className="buyer-qty">1</span>}</span>
          <div className="buyer-line-title"><strong>{product?.name || 'Produto principal'}</strong>{product?.variantName ? <small>{product.variantName}</small> : compact && <small>Quantidade 1</small>}</div>
          <span>{money(base)}</span>
        </div>}
        {extras.map(item => <div key={item.id} className="buyer-totals-row"><span>{item.name}</span><span>{money(item.price)}</span></div>)}
        <div className="buyer-totals">
          <div className="buyer-totals-row"><span>Subtotal</span><span>{money(base + extras.reduce((sum,item) => sum + item.price,0))}</span></div>
          <div className="buyer-totals-row"><span>Frete</span><span>—</span></div>
          <div className="buyer-totals-row buyer-total"><strong>Total</strong><span><small>BRL</small> <strong>{money(amount)}</strong></span></div>
        </div>
      </div></aside>
    </div>
  </div>;
}

export function CheckoutPaymentForm({ settings, bumps = [], selected = [], toggleBump, variants = [], variantId, onVariantChange, total = 0, onSubmit, onFocus, busy, error, preview = false }) {
  const compact = settings.style === 'compacto';
  const [method,setMethod] = useState(settings.methods[0]);
  return <form className="buyer-form" noValidate onSubmit={preview ? event => event.preventDefault() : onSubmit} onFocus={onFocus}>
    <section className="buyer-section">
      <h1>{compact ? 'Pagar com e-mail' : 'Contato'}</h1>
      <label><span>E-mail</span><Input name="email" type="email" autoComplete="email" placeholder="email@exemplo.com" required maxLength={254}/></label>
      <label><span>Nome completo</span><Input name="name" autoComplete="name" placeholder="Nome completo" required maxLength={100}/></label>
    </section>
    {variants.length > 0 && <label className="buyer-variant">Variante<select name="variantId" value={variantId} onChange={event => onVariantChange(event.target.value)}>
      {variants.map(item => <option key={item.id} value={item.id}>{item.name} · {money(item.price)}</option>)}
    </select></label>}
    <fieldset className="buyer-methods buyer-section"><legend>{compact ? 'Método de pagamento' : 'Pagamento'}</legend>
      <p className="buyer-muted"><LockKeyhole size={13} aria-hidden="true"/>Pagamentos simulados neste ambiente.</p>
      <div className="buyer-method-list">{settings.methods.map(key => <label key={key} className={method === key ? 'method-selected' : ''}>
        <input type="radio" name="method" value={key} checked={method === key} onChange={() => setMethod(key)}/>
        <span>{paymentLabels[key]}</span>{key === 'cartao' && <CreditCard size={20} strokeWidth={1.5} aria-hidden="true"/>}
      </label>)}</div>
    </fieldset>
    {bumps.length > 0 && <fieldset className="checkout-offers"><legend>Ofertas adicionais</legend>
      {bumps.map(item => <label className="check-label" key={item.id}><input type="checkbox" checked={selected.includes(item.id)}
        onChange={event => toggleBump?.(item.id,event.target.checked)}/><span>{item.name}</span><strong>{money(item.price)}</strong></label>)}
    </fieldset>}
    {error && <p className="error-notice" role="alert">{error}</p>}
    <Button className="buyer-pay" type="submit" disabled={busy || preview}>{busy ? 'Processando…' : (settings.payLabel || 'Simular pagamento') + (compact ? ' de ' + money(total) : '')}</Button>
    <p className="buyer-test-note">Nenhuma cobrança será feita.</p>
  </form>;
}





