import React, { useEffect, useId, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { MotionConfig } from 'motion/react';
import { AppsIcon, CartIcon, ChartLineIcon, GlobeIcon, HomeIcon, OrderIcon, PaymentIcon, ProductIcon, SettingsIcon, SoundIcon, StoreIcon, ThemeEditIcon } from '@shopify/polaris-icons';
import { ArrowRight, ArrowUpRight, CalendarDays, Funnel, Link2, PanelLeftClose, PanelLeftOpen, Receipt, Search } from 'lucide-react';
import { Activity } from '@/components/animate-ui/icons/activity';
import { Check } from '@/components/animate-ui/icons/check';
import { ShoppingBag } from '@/components/animate-ui/icons/shopping-bag';
import { Wallet } from '@/components/animate-ui/icons/wallet';
import { LiquidButton } from '@/components/animate-ui/buttons/liquid';
import { Products } from './products.jsx';
import { PublicStore, StoreChannel, StoreThemeEditor } from './store-themes.jsx';
import { StorePages } from './store-pages.jsx';
import { OfferWidgets } from './offer-widgets.jsx';
import { ManageCheckout } from './checkout-management.jsx';
import { CheckoutPaymentForm, CheckoutVisual } from './buyer-checkout.jsx';
import { SidebarNav } from '@/components/ui/dashboard-sidebar';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import '@fontsource-variable/inter';
import './style.css';

const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const clock = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
const money = cents => currency.format(cents / 100);
const formatDate = date => clock.format(new Date(date));
const eventNames = {
  checkout_view: 'Checkout visualizado', checkout_start: 'Checkout iniciado',
  validation_error: 'Erro de validação', payment_submit: 'Envio de pagamento',
  order_completed: 'Pedido concluído', bump_selected: 'Order bump selecionado'
};
const pages = {
  loja: {label:'Loja',description:'Gerencie os temas e a vitrine.',icon:StoreIcon},
  'loja-editor': {label:'Editor da loja',icon:ThemeEditIcon},
  configuracoes: { label:'Configurações', description:'Gerencie os ajustes do checkout e as integrações da loja.', icon:SettingsIcon },
  'minha-loja': { label:'A minha loja', description:'Consulte os dados da loja e os links de checkout de cada produto.', icon:StoreIcon },
  painel: { label: 'Início', description: 'Acompanhe o desempenho do seu checkout em um só lugar.', icon: HomeIcon },
  pedidos: { label: 'Pedidos', description: 'Consulte as compras concluídas no ambiente de teste.', icon: OrderIcon },
  eventos: { label: 'Eventos', description: 'Veja as etapas do funil, a origem e o envio de cada evento.', icon: ChartLineIcon },
  produtos: { label: 'Produtos', description: 'Consulte o catálogo, estoque e variantes.', icon: ProductIcon },
  'produto-novo': { label:'Adicionar produto', icon:ProductIcon },
  'produto-editar': { label:'Editar produto', icon:ProductIcon },
  'produtos-importar': { label:'Importar produtos', icon:ProductIcon },
  gateways: { label: 'Gateways', description: 'Configure os meios de pagamento disponíveis no checkout.', icon: PaymentIcon },
  dominio: { label: 'Domínio do checkout', description: 'Defina o endereço que você quer usar para o checkout.', icon: GlobeIcon },
  widgets: { label: 'Widgets de Ofertas', description: 'Publique ofertas incorporáveis nas páginas da sua loja Shopify.', icon: AppsIcon },
  editor: { label: 'Editor de checkout', description: 'Escolha o layout e personalize o checkout com imagens e banners.', icon: ThemeEditIcon },
  campanhas: { label: 'TikTok Ads', description: 'Gerencie contas de anúncios, campanhas e o envio de eventos.', icon: SoundIcon }
};
const today = (offset = 0) => new Date(Date.now() - offset * 86400000).toISOString().slice(0, 10);

async function api(path, data) {
  const response = await fetch(path, data === undefined ? undefined : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data)
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  return result;
}

function Status({ children, green = false }) {
  return <Badge className={'status ' + (green ? 'positive' : '')}><i />{children}</Badge>;
}
function Surface({ children, className = '' }) {
  return <Card className={'surface ' + className}>{children}</Card>;
}
function SelectField({ value, onChange, options, label, icon: Icon }) {
  return <Select value={value} onValueChange={onChange}>
    <SelectTrigger className="select-field" aria-label={label}>{Icon && <Icon size={15} />}<SelectValue /></SelectTrigger>
    <SelectContent className="select-menu">{options.map(([key, name]) => <SelectItem key={key} value={key}>{name}</SelectItem>)}</SelectContent>
  </Select>;
}
function ErrorNotice({ message }) {
  return message ? <p className="error-notice" role="alert">{message}</p> : null;
}
function useRoute() {
  const route = () => { const key = location.hash.slice(1).split('?')[0]; return Object.hasOwn(pages,key) ? key : 'painel'; };
  const [value, setValue] = useState(route);
  useEffect(() => {
    const update = () => setValue(route());
    window.addEventListener('hashchange', update);
    return () => window.removeEventListener('hashchange', update);
  }, []);
  return value;
}
const pageItems = Object.entries(pages).filter(([id]) => !['produto-editar','loja-editor'].includes(id)).map(([id, page]) => ({ id, title: page.label, icon: page.icon }));
const checkoutItem = { id: 'checkout', title: 'Checkout público', icon: StoreIcon };
const analyticsRoutes = ['painel', 'pedidos', 'eventos'];
const managementRoutes = ['gateways', 'dominio', 'editor'];
const productRoutes = ['produtos','produto-novo','produto-editar','produtos-importar'];
const selectItems = ids => ids.map(id => pageItems.find(item => item.id === id));
const navGroups = [
  { items: [...selectItems(['painel','pedidos']), { id:'catalogo', title:'Produtos', icon:ProductIcon,
    children:selectItems(['produtos','produto-novo','produtos-importar']).map(item => item.id === 'produtos' ? {...item,title:'Todos os produtos'} : item) }, ...selectItems(['eventos'])] },
  { heading: 'Canais de vendas', items: [...selectItems(['loja']), { id: 'checkout-config', title: 'Checkout', icon: CartIcon, children: selectItems(['gateways', 'dominio', 'editor', 'widgets']) }] },
  { heading: 'Apps', items: selectItems(['campanhas']) }
];

function NavigationSearch({ open, onOpenChange, onSelect }) {
  const [query, setQuery] = useState('');
  const normalize = value => value.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '');
  const matches = [...pageItems, checkoutItem].filter(item => normalize(item.title).includes(normalize(query.trim())));
  return <Dialog open={open} onOpenChange={next => { if (!next) setQuery(''); onOpenChange(next); }}>
    <DialogContent className="app-dialog nav-search">
      <DialogHeader><DialogTitle>Buscar no painel</DialogTitle><DialogDescription>Encontre uma seção do Checkouter.</DialogDescription></DialogHeader>
      <Input aria-label="Buscar seções" placeholder="Pedidos, eventos, TikTok Ads…" value={query} onChange={event => setQuery(event.target.value)} />
      <div className="search-results">{matches.length ? matches.map(({ id, title, icon: Icon }) =>
        <Button key={id} variant="ghost" onClick={() => { setQuery(''); onOpenChange(false); onSelect(id); }}><Icon width={16} height={16} fill="currentColor" aria-hidden="true" />{title}</Button>
      ) : <p className="subtle">Nenhuma seção encontrada.</p>}</div>
    </DialogContent>
  </Dialog>;
}

function Admin() {
  const route = useRoute();
  const [days, setDays] = useState('7');
  const [mobile, setMobile] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [searchOpen, setSearchOpen] = useState(false);
  useEffect(() => {
    function shortcut(event) {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'k') return;
      event.preventDefault();
      setMobile(false);
      setSearchOpen(true);
    }
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, []);
  function navigate(id) {
    setMobile(false);
    if (id === 'search') setSearchOpen(true);
    else if (id === 'checkout') location.assign('/checkout');
    else location.hash = id;
  }
  const navigation = collapse => <SidebarNav activeId={route === 'produto-editar' ? 'produtos' : route} groups={navGroups} onCollapse={collapse} onSelect={navigate} />;
  const [result, setResult] = useState({});
  useEffect(() => {
    let active = true;
    if (analyticsRoutes.includes(route)) api('/api/dashboard?days=' + days).then(
      data => active && setResult({ days, data }),
      error => active && setResult({ days, error: error.message })
    );
    return () => { active = false; };
  }, [days, route]);
  const page = pages[route];
  const data = result.days === days ? result.data : null;
  useEffect(() => { document.title = page.label + ' · Checkouter'; }, [page]);
  if (['editor','widgets','loja-editor'].includes(route)) return <div key={route} className="dashboard-admin editor-route">
    {route === 'loja-editor' ? <StoreThemeEditor api={api}/> : route === 'widgets' ? <OfferWidgets api={api} /> : <ManageCheckout route={route} api={api} />}
  </div>;
  return <div className={'shell dashboard-admin ' + (sidebarOpen ? '' : 'sidebar-collapsed')}>
    {sidebarOpen && <aside className="sidebar dashboard-sidebar">{navigation(() => setSidebarOpen(false))}</aside>}
    <div className="main-shell">
      <header className="top"><div className="breadcrumb">
        <Button className="desktop-trigger icon-button" hidden={sidebarOpen} variant="ghost" onClick={() => setSidebarOpen(true)}
          aria-label={sidebarOpen ? 'Recolher navegação' : 'Expandir navegação'} aria-expanded={sidebarOpen}>{sidebarOpen ? <PanelLeftClose size={18} /> : <PanelLeftOpen size={18} />}</Button>
        <Button className="mobile-trigger icon-button" variant="ghost" onClick={() => setMobile(true)} aria-label="Abrir menu"><PanelLeftOpen size={18} /></Button>
        <span>Minha loja</span><span className="breadcrumb-slash">/</span><strong>{page.label}</strong>
      </div><div className="actions"><Button className="header-search" variant="ghost" onClick={() => setSearchOpen(true)} aria-label="Buscar no painel"><Search size={16} /><span>Buscar</span><kbd>Ctrl K</kbd></Button><form method="post" action="/logout"><Button variant="ghost" type="submit">Sair</Button></form></div></header>
      <Dialog open={mobile} onOpenChange={setMobile}>
        <DialogContent className="mobile-menu shop-mobile-menu"><DialogTitle className="sr-only">Menu de administração</DialogTitle><DialogDescription className="sr-only">Navegação do Checkouter.</DialogDescription>{navigation(() => setMobile(false))}</DialogContent>
      </Dialog>
      <NavigationSearch open={searchOpen} onOpenChange={setSearchOpen} onSelect={navigate} />
      <main key={route} className={'main page-transition ' + (productRoutes.includes(route) ? 'products-main' : route === 'loja' ? 'store-channel-main' : '')}>
        {route !== 'loja' && !productRoutes.includes(route) && <div className="page-head"><div><h1>{page.label}</h1><p>{page.description}</p></div><div className="actions">
          {analyticsRoutes.includes(route) && <SelectField label="Período" value={days} onChange={setDays} icon={CalendarDays}
            options={['7', '30', '90'].map(value => [value, 'Últimos ' + value + ' dias'])} />}
          <LiquidButton asChild className="checkout-link"><a href="/checkout">Abrir checkout <ArrowUpRight size={17} /></a></LiquidButton>
        </div></div>}
        {route === 'loja' ? <StoreChannel api={api}/> : productRoutes.includes(route) ? <Products route={route} api={api} /> : ['configuracoes', 'minha-loja'].includes(route) ? <StorePages route={route} api={api} /> : managementRoutes.includes(route) ? <ManageCheckout route={route} api={api} /> : route === 'campanhas' ? <Campaigns /> : data ? (
          route === 'painel' ? <Overview data={data} days={Number(days)} /> :
          route === 'pedidos' ? <Orders orders={data.orders} /> : <Events data={data} />
        ) : result.days === days && result.error ? <ErrorNotice message={result.error} /> :
          <p className="subtle" role="status">Carregando dados…</p>}
      </main>
    </div>
  </div>;
}
function Metrics({ data }) {
  const { daily, counts } = data;
  const revenue = daily.reduce((sum, item) => sum + item.revenue, 0);
  const conversion = counts.checkout_view ? counts.order_completed / counts.checkout_view : 0;
  const items = [
    ['Receita', money(revenue), 'Valor dos pedidos concluídos', Wallet],
    ['Pedidos de teste', counts.order_completed, 'Compras concluídas no período', ShoppingBag],
    ['Visitas ao checkout', counts.checkout_view, 'Sessões únicas registradas', Activity],
    ['Taxa de conversão', conversion.toLocaleString('pt-BR', { style: 'percent', maximumFractionDigits: 1 }), 'Pedidos por visita', Funnel]
  ];
  return <div className="metrics">{items.map(([label, value, detail, Icon]) =>
    <Surface className="metric" key={label}><div className="metric-top"><span>{label}</span><span className="metric-icon"><Icon size={16} /></span></div>
      <strong>{value}</strong><small>{detail}</small></Surface>)}</div>;
}
function Heading({ title, detail, children }) {
  return <div className="section-head"><div><h2>{title}</h2>{detail && <p>{detail}</p>}</div>{children}</div>;
}
function RevenueChart({ daily, days }) {
  const areaId = useId();
  const index = new Map(daily.map(item => [item.day, item.revenue]));
  const series = Array.from({ length: days }, (_, offset) => ({ day: today(days - 1 - offset), revenue: index.get(today(days - 1 - offset)) || 0 }));
  const maxRevenue = Math.max(...series.map(x => x.revenue));
  const top = Math.max(10000, Math.ceil(maxRevenue / 10000) * 10000);
  const points = series.map((item, i) => [96 + i * 446 / (days - 1), 172 - 150 * item.revenue / top]);
  const line = points.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const ticks = [...new Set([0, Math.round((days - 1) / 3), Math.round((days - 1) * 2 / 3), days - 1])];
  return <Surface className="revenue"><Heading title="Receita ao longo do tempo" detail="Valor dos pedidos de teste no período" />
    <svg viewBox="0 0 565 209" role="img" aria-label="Receita por dia em UTC" className="chart">
      <defs><linearGradient id={areaId} x1="0" y1="0" x2="0" y2="1"><stop stopColor="#71717a" stopOpacity=".4"/><stop offset="1" stopColor="#71717a" stopOpacity=".025"/></linearGradient></defs>
      {[0, 1, 2, 3, 4].map(i => { const y = 22 + i * 37.5; return <g key={i}><line x1="96" x2="542" y1={y} y2={y} className="chart-grid"/>
        <text x="2" y={y + 4} className="chart-label">{money(top * (4 - i) / 4)}</text></g>; })}
      <path d={`${line} L542,172 L96,172 Z`} fill={`url(#${areaId})`}/>
      <path d={line} fill="none" stroke="#3f3f46" strokeWidth="2.5" strokeLinejoin="round"/>
      {points.map(([x, y], i) => series[i].revenue > 0 && <circle key={i} cx={x} cy={y} r="4" fill="#52525b"><title>{series[i].day}: {money(series[i].revenue)}</title></circle>)}
      {ticks.map(i => <text key={i} x={points[i][0]} y="201" textAnchor={i === days - 1 ? 'end' : 'start'} className="chart-label">{series[i].day.slice(5).split('-').reverse().join('/')}</text>)}
    </svg>
  </Surface>;
}
function FunnelCard({ counts }) {
  const steps = ['checkout_view', 'checkout_start', 'payment_submit', 'order_completed'];
  return <Surface className="funnel"><Heading title="Funil do checkout" detail="Sessões por etapa da compra" />
    <div className="funnel-rows">{steps.map((step, index) => {
      const count = counts[step];
      const percent = Math.min(100, 100 * count / Math.max(1, counts.checkout_view));
      return <div className="funnel-step" key={step}><div><span>{eventNames[step]}</span><strong>{count}</strong></div>
        <div className="track" role="progressbar" aria-label={eventNames[step]} aria-valuenow={Math.round(percent)}>
          <span style={{ width: percent + '%', opacity: 1 - index * .14 }} />
        </div></div>;
    })}</div>
  </Surface>;
}
function Overview({ data, days }) {
  return <><Metrics data={data} /><div className="dashboard-grid"><RevenueChart daily={data.daily} days={days}/><FunnelCard counts={data.counts}/></div>
    <Orders orders={data.orders.slice(0, 5)} recent /></>;
}
function GridTable({ columns, rows, empty }) {
  if (!rows.length) return <div className="empty"><span><Receipt size={20} /></span><p>{empty}</p></div>;
  return <Table className="data-table"><TableHeader><TableRow>{columns.map(label => <TableHead key={label}>{label}</TableHead>)}</TableRow></TableHeader>
    <TableBody>{rows.map(({ key, cells }) => <TableRow key={key}>{cells.map((cell, index) => <TableCell key={index}>{cell}</TableCell>)}</TableRow>)}</TableBody></Table>;
}
function Orders({ orders, recent = false }) {
  return <Surface className="table-surface">
    <Heading title={recent ? 'Pedidos recentes' : 'Todos os pedidos'} detail="Compras concluídas no checkout de teste">
      {recent && <Button className="secondary-button" variant="outline" asChild><a href="#pedidos">Ver pedidos <ArrowRight size={15}/></a></Button>}
    </Heading>
    <GridTable columns={['Pedido', 'Cliente', 'Origem', 'Data', 'Valor', 'Status']} empty="Nenhum pedido neste período."
      rows={orders.map(item => ({ key: item.id, cells: [<span className="order-id">#{item.id.slice(0, 8).toUpperCase()}</span>, item.customer, item.source, formatDate(item.created), money(item.amount), <Status green>Concluído</Status>] }))} />
  </Surface>;
}
function Events({ data }) {
  return <><FunnelCard counts={data.counts}/><Surface className="table-surface"><Heading title="Eventos recentes" detail="Até 100 registros no período" />
    <GridTable columns={['Evento', 'Origem', 'Campanha', 'Data', 'Envio']} empty="Nenhum evento neste período."
      rows={data.events.map((item, index) => ({ key: index, cells: [eventNames[item.name], item.source, item.campaign || '—', formatDate(item.created), <Status green={item.delivery === 'Enviado'}>{item.delivery}</Status>] }))} />
  </Surface></>;
}
function Campaigns() {
  const [status, setStatus] = useState(null);
  const [advertiser, setAdvertiser] = useState('');
  const [page, setPage] = useState(1);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [target, setTarget] = useState(null);
  const [error, setError] = useState(new URLSearchParams(location.search).get('tiktok') === 'error' ? 'A autorização não foi concluída.' : '');
  const [notice, setNotice] = useState('');
  const sync = async () => {
    const next = await api('/api/tiktok/status');
    setStatus(next);
    setAdvertiser(next.accounts[0] || '');
    setPage(1);
  };
  useEffect(() => {
    if (location.search) history.replaceState(null, '', '/#campanhas');
    sync().catch(failure => setError(failure.message));
  }, []);
  const fetchCampaigns = () => api('/api/tiktok/campaigns?' + new URLSearchParams({ advertiser, page }));
  useEffect(() => {
    if (!advertiser) return;
    let active = true;
    fetchCampaigns().then(value => active && setResult({ advertiser, page, value }), failure => active && setError(failure.message));
    return () => { active = false; };
  }, [advertiser, page]);
  async function perform(step) {
    setBusy(true); setError(''); setNotice('');
    try { await step(); } catch (failure) { setError(failure.message); } finally { setBusy(false); }
  }
  const campaigns = result?.advertiser === advertiser && result.page === page ? result.value : null;
  return <>
    <ErrorNotice message={error} />{notice && <p className="notice" role="status">{notice}</p>}
    <div className="dashboard-grid">
      <Surface><Heading title="Conta de anúncios" detail="TikTok for Business"><Status green={status?.connected}>{status?.connected ? 'Conectada' : 'Desconectada'}</Status></Heading>
        {status?.connected ? <div className="actions">
          {advertiser && <SelectField label="Conta de anúncios" value={advertiser} onChange={value => { setAdvertiser(value); setPage(1); }}
            options={status.accounts.map(id => [id, 'Conta ' + id])} />}
          <Button className="secondary-button" disabled={busy} onClick={() => perform(async () => { await api('/api/tiktok/disconnect', {}); await sync(); })}>Desconectar</Button>
        </div> : <><p className="subtle">{status?.configured ? 'Entre com seu perfil para autorizar o acesso às contas de anúncios.' : 'Configure o aplicativo TikTok for Business no servidor para habilitar o login.'}</p>
          <Button className="primary-button fit" disabled={busy || !status?.configured}
            onClick={() => perform(async () => { location.href = (await api('/api/tiktok/connect', {})).authorization; })}><Link2 size={17} /> Conectar com TikTok</Button></>}
      </Surface>
      <Surface><Heading title="Events API" detail="Envio para o pixel"><Status green={status?.eventsEnabled}>{status?.eventsEnabled ? 'Configurada' : 'Não configurada'}</Status></Heading>
        <p className="subtle">Eventos com um clique do TikTok podem ser encaminhados ao pixel configurado. Pedidos de teste ficam no painel local.</p>
      </Surface>
    </div>
    {advertiser && <Surface className="table-surface"><Heading title="Campanhas" detail={campaigns?.pages > 1 ? `Página ${page} de ${campaigns.pages}` : undefined} />
      {campaigns ? <GridTable columns={['Campanha', 'Status', 'Ação']} empty="Nenhuma campanha nesta conta."
        rows={campaigns.campaigns.map(item => ({ key: item.id, cells: [item.name, <Status green={item.status === 'ENABLE'}>{({ ENABLE: 'Ativada', DISABLE: 'Pausada', DELETE: 'Excluída' })[item.status] || item.status}</Status>,
          ['ENABLE', 'DISABLE'].includes(item.status) && <Button className="secondary-button" disabled={busy} onClick={() => setTarget(item)}>{item.status === 'ENABLE' ? 'Pausar' : 'Ativar'}</Button>] }))} />
        : <p className="subtle table-footer">{error ? 'Campanhas indisponíveis.' : 'Carregando campanhas…'}</p>}
      {campaigns?.pages > 1 && <div className="actions table-footer"><Button className="secondary-button" disabled={page === 1} onClick={() => setPage(page - 1)}>Anterior</Button>
        <Button className="secondary-button" disabled={page >= campaigns.pages} onClick={() => setPage(page + 1)}>Próxima</Button></div>}
    </Surface>}
    <Dialog open={Boolean(target)} onOpenChange={open => { if (!open && !busy) setTarget(null); }}>
      <DialogContent className="app-dialog">
        <DialogHeader><DialogTitle>Alterar campanha</DialogTitle><DialogDescription>{target?.status === 'ENABLE' ? 'Pausar' : 'Ativar'} “{target?.name}” no TikTok Ads?</DialogDescription></DialogHeader>
        <DialogFooter><Button className="secondary-button" disabled={busy} onClick={() => setTarget(null)}>Cancelar</Button>
          <Button className="primary-button" disabled={busy} onClick={() => perform(async () => {
            await api('/api/tiktok/campaigns', { advertiser, campaign: target.id, status: target.status === 'ENABLE' ? 'DISABLE' : 'ENABLE' });
            setTarget(null); setNotice('Status atualizado no TikTok.');
            setResult({ advertiser, page, value: await fetchCampaigns() });
          })}>Confirmar</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  </>;
}
function Checkout() {
  const [model, setModel] = useState(null);
  const [order, setOrder] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [started, setStarted] = useState(false);
  const [selectedBumps, setSelectedBumps] = useState([]);
  const [variantId,setVariantId] = useState('');
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    api('/api/checkout', {
      source: params.get('utm_source') || (params.has('ttclid') ? 'TikTok' : 'Direto'),
      campaign: params.get('utm_campaign'), click: params.get('ttclid'), fresh: params.has('novo'), productId: params.get('produto'), basket:params.get('sacola')
    }).then(value => {
      setModel(value); setVariantId(value.variantId || value.product.variants?.find(item => item.id === params.get('variante'))?.id || value.product.variants?.[0]?.id || ''); setOrder(value.order ? { id: value.order, amount: value.orderAmount } : null);
      if (params.has('novo')) { params.delete('novo'); history.replaceState(null, '', location.pathname + (params.size ? '?' + params : '')); }
    }).catch(failure => setError(failure.message));
  }, []);
  const event = name => api('/api/checkout/event', { name }).catch(() => {});
  async function submit(e) {
    e.preventDefault();
    const form = e.currentTarget;
    if (!form.checkValidity() || !form.elements.name.value.trim()) {
      setError('Informe um nome e um e-mail válidos.'); form.querySelector(':invalid')?.focus();
      await event('validation_error'); return;
    }
    setBusy(true); setError('');
    try { setOrder(await api('/api/checkout/complete', { ...Object.fromEntries(new FormData(form)), selectedBumps })); }
    catch (failure) { setError(failure.message); } finally { setBusy(false); }
  }
  const variant = model?.product.variants?.find(item => item.id === variantId);
  const product = model ? { ...model.product, price:variant?.price ?? model.product.price, variantName:variant?.name, variantImage:variant?.image } : null;
  const total = order?.amount ?? (model ? product.price + model.bumps.filter(item => selectedBumps.includes(item.id)).reduce((sum, item) => sum + item.price, 0) : 0);
  const again = '/checkout?novo&produto=' + encodeURIComponent(model?.product.id || '');
  if (!model) return <main className="buyer-loading">
    {error ? <ErrorNotice message={error}/> : <p role="status">Carregando checkout…</p>}
    <a href="/#painel">Voltar ao painel</a>
  </main>;
  return <CheckoutVisual settings={model.settings} product={product} bumps={model.bumps} selected={selectedBumps} total={total} back="/#painel">
    {order ? <div className="buyer-receipt"><span className="confirmation"><Check size={28} animate /></span><Heading title="Pedido de teste confirmado" />
      <p className="buyer-muted receipt-code">Número do pedido: {order.id}</p><div className="actions"><Button asChild className="buyer-pay"><a href={model.product.lines ? '/loja' : again}>{model.product.lines ? 'Voltar à loja' : 'Iniciar outro teste'}</a></Button><Button asChild variant="outline"><a href="/#pedidos">Ver pedidos</a></Button></div></div>
    : <CheckoutPaymentForm settings={model.settings} variants={model.product.variants} variantId={variantId} onVariantChange={setVariantId} total={total} bumps={model.bumps} selected={selectedBumps} onSubmit={submit} busy={busy} error={error}
      onFocus={() => { if (!started) { setStarted(true); event('checkout_start'); } }}
      toggleBump={(id,checked) => {
        setSelectedBumps(current => checked ? [...current,id] : current.filter(item => item !== id));
        if (checked) event('bump_selected');
      }}/>}
  </CheckoutVisual>;
}
createRoot(document.getElementById('root')).render(<MotionConfig reducedMotion="user">{location.pathname === '/loja' ? <PublicStore api={api}/> : location.pathname === '/checkout' ? <Checkout /> : <Admin />}</MotionConfig>);

















