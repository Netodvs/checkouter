import React, { useEffect, useState } from 'react';
import { ArrowRight, ArrowUpRight, CreditCard, Globe, Package, Palette, ShoppingBag, SlidersHorizontal, Tag } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { paymentLabels } from './buyer-checkout.jsx';

const price = new Intl.NumberFormat('pt-BR', { style:'currency', currency:'BRL' });
const checkoutUrl = id => '/checkout?produto=' + encodeURIComponent(id);

function Section({ title, children }) {
  return <Card className="surface store-section"><h2>{title}</h2>{children}</Card>;
}

function SettingLink({ icon:Icon, label, detail, href }) {
  return <a className="store-setting-link" href={href}>
    <Icon size={19} aria-hidden="true" />
    <span><strong>{label}</strong><small>{detail}</small></span>
    <ArrowRight size={16} aria-hidden="true" />
  </a>;
}

export function StorePages({ route, api }) {
  const [state,setState] = useState(null);
  const [error,setError] = useState('');
  useEffect(() => {
    let active = true;
    api('/api/catalog').then(data => { if (active) setState(data); }, failure => {
      if (active) setError(failure.message);
    });
    return () => { active = false; };
  }, [api]);

  if (error) return <p className="error-notice" role="alert">{error}</p>;
  if (!state) return <p className="subtle" role="status">Carregando dados da loja…</p>;

  const { products, settings } = state;
  const activeProducts = products.filter(item => item.active && item.type === 'principal');
  if (route === 'configuracoes') return <>
    <Section title="Checkout">
      <div className="store-settings-list">
        <SettingLink icon={CreditCard} label="Gateways" detail={'Simulador local · ' + settings.methods.map(key => paymentLabels[key]).join(', ')} href="#gateways" />
        <SettingLink icon={Globe} label="Domínio do checkout" detail={settings.domain ? settings.domain + ' · Cadastrado' : 'Nenhum domínio personalizado cadastrado'} href="#dominio" />
        <SettingLink icon={Palette} label="Editor de checkout" detail={settings.style === 'compacto' ? 'Pagamento · estilo Stripe' : 'Loja · estilo Shopify'} href="#editor" />
      </div>
    </Section>
    <Section title="Integrações">
      <div className="store-settings-list">
        <SettingLink icon={Tag} label="Widgets de Ofertas" detail="Configure e publique ofertas incorporáveis na Shopify." href="#widgets" />
        <SettingLink icon={SlidersHorizontal} label="TikTok Ads" detail="Gerencie contas de anúncios, campanhas e envio de eventos." href="#campanhas" />
      </div>
    </Section>
  </>;

  return <>
    <Section title="Resumo da loja">
      <dl className="store-facts">
        <div><dt>Nome no checkout</dt><dd>{settings.title || 'Checkouter'}</dd></div>
        <div><dt>Produtos principais ativos</dt><dd>{activeProducts.length}</dd></div>
        <div><dt>Domínio cadastrado</dt><dd>{settings.domain || 'Nenhum domínio personalizado'}</dd></div>
        <div><dt>Ambiente</dt><dd>Teste</dd></div>
      </dl>
      <div className="actions">
        <Button asChild className="secondary-button"><a href="#editor"><Palette size={15}/> Personalizar checkout</a></Button>
        <Button asChild className="secondary-button"><a href="#configuracoes"><SlidersHorizontal size={15}/> Configurações</a></Button>
      </div>
    </Section>
    <Section title="Links de checkout">
      {activeProducts.length ? <ul className="store-product-links">{activeProducts.map(item => <li key={item.id}>
        <Package size={18} aria-hidden="true"/>
        <span><strong>{item.name}</strong><small>{price.format(item.price / 100)}</small></span>
        <Button asChild className="secondary-button"><a href={checkoutUrl(item.id)} aria-label={'Abrir checkout de ' + item.name}>
          <ShoppingBag size={15}/> Abrir checkout <ArrowUpRight size={14}/>
        </a></Button>
      </li>)}</ul> : <p className="subtle">Ative um produto principal para disponibilizar seu link de checkout.</p>}
      <div><Button asChild className="secondary-button"><a href="#produtos">Gerenciar produtos <ArrowRight size={15}/></a></Button></div>
    </Section>
  </>;
}
