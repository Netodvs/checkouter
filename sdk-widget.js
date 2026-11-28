(() => {
  const script = document.currentScript;
  const id = script?.dataset.checkoutId;
  const target = document.getElementById(script?.dataset.target || '');
  if (!target || target.shadowRoot || !/^chk_[a-z0-9]{24}$/.test(id)) return;
  const origin = new URL(script.src).origin;
  const route = origin + '/api/widgets/' + id;
  const root = target.attachShadow({ mode:'open' });
  const visit = globalThis.crypto?.randomUUID?.();
  const element = (tag, className, content) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (content != null) node.textContent = content;
    return node;
  };
  const style = element('style');
  style.textContent = `
    :host{display:block;color:var(--text);font:15px/1.45 var(--font,system-ui)}
    *{box-sizing:border-box} .wrap{background:var(--bg);padding:12px;border-radius:var(--radius)}
    .choices{display:grid;gap:var(--gap);margin:0;padding:0;border:0;min-width:0}
    .card{border:1px solid var(--border);border-radius:var(--radius);padding:12px;min-width:0}
    .card.active{border-color:var(--accent);background:var(--selected)} .title{display:flex;align-items:center;gap:8px;font-weight:700;cursor:pointer}
    input{accent-color:var(--accent);margin:0}.picture{width:60px;height:60px;object-fit:contain;border-radius:6px;flex:none}
    .prices,.details{margin-top:7px;display:flex;gap:7px;align-items:center;flex-wrap:wrap}.badge{font-size:12px;padding:2px 7px;border-radius:20px;border:1px solid var(--border)}
    label.variant{display:grid;gap:4px;margin:9px 0 0} select,button{font:inherit} select{width:100%;min-height:42px;border:1px solid var(--border);border-radius:6px;padding:4px 8px;color:var(--text);background:var(--bg)}
    .buy{width:100%;min-height:44px;margin-top:12px;border:0;border-radius:var(--radius);background:var(--accent);color:var(--button-ink,#fff);font-weight:700;cursor:pointer}
    .buy:disabled{opacity:.6;cursor:wait} :focus-visible{outline:2px solid var(--accent);outline-offset:3px}
    .message:empty{display:none}.message{margin:8px 0 0} .horizontal{container-type:inline-size}
    @container (min-width:555px){.horizontal .choices{grid-template-columns:repeat(auto-fit,minmax(160px,1fr))}}
  `;
  const status = element('p','message','Carregando ofertas…');
  status.setAttribute('aria-live','polite');
  root.append(style,status);
  const api = async (path = '', data) => {
    const response = await fetch(route + path, data === undefined ? { mode:'cors', credentials:'omit' } : {
      mode:'cors', credentials:'omit', method:'POST', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify(data)
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error);
    return result;
  };
  function privacy() {
    const current = globalThis.Shopify?.customerPrivacy;
    return { consent:current?.analyticsProcessingAllowed?.() === true, marketing:current?.marketingAllowed?.() === true };
  }
  function track(name, offer) {
    if (visit && privacy().consent) void api('/events', { name, offer, visit, consent:true }).catch(() => {});
  }
  const format = (cents, currency) => new Intl.NumberFormat(document.documentElement.lang || 'pt-BR', { style:'currency', currency }).format(cents / 100);
  function buttonInk(color) {
    const channels = color.slice(1).match(/../g).map(value => {
      const s = parseInt(value, 16) / 255;
      return s <= .04045 ? s / 12.92 : ((s + .055) / 1.055) ** 2.4;
    });
    const luminance = .2126 * channels[0] + .7152 * channels[1] + .0722 * channels[2];
    return luminance > .179 ? '#111' : '#fff';
  }
  api().then(config => {
    const theme = config.theme;
    const wrap = element('form','wrap ' + theme.layout);
    const cards = element('fieldset','choices');
    const legend = element('legend','','Escolha sua oferta');
    const button = element('button','buy',config.button);
    const state = new Map();
    let selected = config.selected;
    for (const [key,value] of Object.entries({ text:theme.text, bg:theme.background, selected:theme.selected, border:theme.border,
      accent:theme.color, radius:theme.radius + 'px', gap:theme.gap + 'px', 'button-ink':buttonInk(theme.color),
      font:{system:'system-ui,sans-serif',serif:'Georgia,serif',mono:'monospace'}[theme.font] })) target.style.setProperty('--' + key,value);
    cards.append(legend);
    if (globalThis.Shopify?.customerPrivacy) track('view_item');
    else globalThis.Shopify?.loadFeatures?.([{ name:'consent-tracking-api', version:'1.0' }], error => {
      if (!error) track('view_item');
    });
    document.addEventListener('visitorConsentCollected', () => track('view_item'));
    function sync() {
      for (const [id,card] of state) {
        const active = id === selected;
        card.node.classList.toggle('active', active);
        card.controls.hidden = !active;
        for (const select of card.controls.querySelectorAll('select')) select.disabled = !active;
      }
    }
    for (const offer of config.offers) {
      const card = element('div','card');
      const title = element('label','title');
      const radio = element('input');
      radio.type = 'radio'; radio.name = 'offer'; radio.value = offer.id; radio.checked = offer.id === selected;
      title.append(radio,element('span','',offer.title));
      const image = offer.image || offer.groups.flatMap(group => group.variants).find(variant => variant.image)?.image;
      if (theme.images && image) {
        const picture = element('img','picture'); picture.alt = ''; picture.src = image; picture.loading = 'lazy'; picture.referrerPolicy = 'no-referrer';
        title.append(picture);
      }
      const prices = element('div','prices');
      prices.append(element('strong','',format(offer.price,config.currency)));
      if (theme.savings && offer.original && offer.original > offer.price) {
        prices.append(element('del','',format(offer.original,config.currency)),
          element('span','badge','−' + Math.round(100 * (1 - offer.price / offer.original)) + '%'));
      }
      const details = element('div','details');
      if (offer.badge) details.append(element('span','badge',offer.badge));
      if (offer.freeShipping) details.append(element('span','badge','Frete grátis conforme as condições da loja'));
      const controls = element('div');
      const groups = offer.groups.map((group,index) => Array.from({ length:group.individual ? group.quantity : 1 }, (_, unit) => {
        const label = element('label','variant',group.individual ? `Grupo ${index + 1}, unidade ${unit + 1}` : `Variante · ${group.quantity} un.`);
        const select = element('select'); select.required = true;
        for (const variant of group.variants) {
          const option = element('option','',variant.title + (variant.available ? '' : ' — indisponível'));
          option.value = variant.id; option.disabled = !variant.available; select.append(option);
        }
        if (![...select.options].some(option => !option.disabled)) {
          const absent = element('option','','Sem estoque'); absent.value = ''; select.append(absent); select.value = '';
        }
        label.append(select); controls.append(label); return select;
      }));
      radio.addEventListener('change',() => { selected = offer.id; sync(); track('select_offer', selected); });
      state.set(offer.id,{ node:card, controls, groups });
      card.append(title,prices,details,controls); cards.append(card);
    }
    sync(); wrap.append(cards,button,status); root.append(wrap); status.textContent = '';
    wrap.addEventListener('submit', async event => {
      event.preventDefault(); button.disabled = true; status.textContent = 'Validando a oferta…';
      try {
        const consent = privacy();
        const params = new URLSearchParams(location.search);
        const attribution = {};
        if (consent.consent) for (const key of ['utm_source','utm_medium','utm_campaign','utm_content','utm_term','ttclid','fbclid','gclid']) {
          if (!key.endsWith('clid') || consent.marketing) attribution[key] = params.get(key);
        }
        const selections = state.get(selected).groups.map(group => group.map(select => select.value));
        const result = await api('/session', { offer:selected, selections, ...consent, attribution });
        const url = new URL(result.url);
        if (url.origin !== origin || !/^\/w\/[a-zA-Z0-9_-]{32}$/.test(url.pathname)) throw new Error('Endereço de checkout inválido.');
        location.assign(url.href);
      } catch (error) { status.textContent = error.message || 'Não foi possível continuar.'; button.disabled = false; }
    });
  }).catch(() => { status.textContent = 'As ofertas estão indisponíveis no momento.'; });
})();

