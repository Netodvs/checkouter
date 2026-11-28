const indexes=[1,2,3,4,5,6];
const plain=value=>String(value ?? '').replace(/<[^>]*>/g,'').replace(/&nbsp;/g,' ');
const escape=value=>plain(value).replace(/[&"'<>]/g,char=>({'&':'&amp;','"':'&quot;',"'":'&#39;','<':'&lt;','>':'&gt;'})[char]);
const color=(value,fallback)=>/^#[\da-f]{3,8}$/i.test(value || '') ? value : fallback;
const stars=value=>'★'.repeat(Math.max(0,Math.min(5,Math.round(Number(value)||0))));
const payments={paypal:['PayPal','paypal'],visa:['Visa','visa'],mastercard:['Mastercard','master'],maestro:['Maestro','maestro'],apple_pay:['Apple Pay','apple_pay'],google_pay:['Google Pay','google_pay'],amex:['American Express','american_express'],unionpay:['UnionPay','unionpay']};
const benefitIcons=[
  '<path d="M3 5h12v12H6m9-9h4l3 4v5h-3m-4 0h-4M2 9h6m-7 4h6"/><circle cx="8.5" cy="17.5" r="2"/><circle cx="17.5" cy="17.5" r="2"/>',
  '<path d="M8 21v-4l-3-1v-3l-2-1 2-4a6 6 0 1 1 10 5v8M17 6l2-2m-1 5h3m-4 3 2 2"/>',
  '<path d="M18 9a7 7 0 1 0-7 9M9 6v9m-3-4h6m2 2h7l1 7h-9zM16 15v3m3-3v3"/>'
];
function paymentMark([name,file]) {
  return '<li><img src="/theme-assets/st-payment-'+file+'.svg" alt="'+name+'" title="'+name+'"></li>';
}
const shippingIcons=[
  '<path d="M3 9h18l-2 12H5L3 9zm5 0V7a4 4 0 0 1 8 0v2"/>',
  '<path d="M2 5h13v12H6m9-8h4l3 4v4h-3m-4 0h-4"/><circle cx="8.5" cy="18" r="2"/><circle cx="17.5" cy="18" r="2"/>',
  '<path d="m3 7 9-4 9 4v10l-9 4-9-4zm0 0 9 4 9-4m-9 4v10m-5-16 9 4"/>'
];
const shippingDate=new Intl.DateTimeFormat('pt-BR',{day:'numeric',month:'long',timeZone:'UTC'});
const shippingDay=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',hour:'numeric',year:'numeric',month:'2-digit',day:'2-digit',hourCycle:'h23'});
function shippingTimeline(s) {
  const date=Object.fromEntries(shippingDay.formatToParts(new Date()).map(part=>[part.type,part.value]));
  const today=new Date(Date.UTC(Number(date.year),Number(date.month)-1,Number(date.day)));
  const days=(value)=>Math.max(0,Math.min(90,Math.floor(Number(value)||0)));
  const addDays=(start,count)=>{
    const end=new Date(start);
    while(count>0){
      end.setUTCDate(end.getUTCDate()+1);
      if(!s.calculate_weekends || ![0,6].includes(end.getUTCDay()))count--;
    }
    return end;
  };
  const dispatch=addDays(today,days(s.shipping_time)+(days(s.cutoff_hour)>0 && Number(date.hour)>=days(s.cutoff_hour)?1:0));
  const arrival=addDays(dispatch,days(s.delivery_time));
  const latest=addDays(arrival,days(s.buffer_time));
  const range=(start,end)=>+start===+end?shippingDate.format(start):shippingDate.format(start)+' – '+shippingDate.format(end);
  const stageDates=[s.ordered_text_under || shippingDate.format(today),range(dispatch,addDays(dispatch,days(s.buffer_time))),range(arrival,latest)];
  const stages=[s.ordered_text,s.shipped_text,s.arrived_text];
  const cutoff=days(s.cutoff_hour)*3600000;
  const midnight=+today+3*3600000;
  const deadline=midnight+cutoff+(Date.now()>=midnight+cutoff?86400000:0);
  return '<div class="co-delivery" style="--delivery-bg:'+color(s.box_color,'#eed8bb')+';--delivery-text:'+color(s.text_color,'#211b18')+';--delivery-icons:'+color(s.icon_color,'#211b18')+'">'+
    (s.shipping_time_enabled && s.delivery_text_enabled?'<div class="co-delivery-estimate">'+escape(s.delivery_text_start)+' <strong data-delivery-deadline="'+deadline+'"></strong> '+escape(s.delivery_text_end)+'</div>':'')+
    '<ol class="co-sternify-timeline'+(s.animated_line?' co-delivery-animated':'')+'" aria-label="Etapas da entrega">'+stages.map((label,index)=>'<li><span class="co-delivery-icon"><svg viewBox="0 0 24 24" width="'+(days(s.icon_size)||30)+'" height="'+(days(s.icon_size)||30)+'" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+shippingIcons[index]+'</svg></span><strong>'+escape(label)+'</strong>'+(s.shipping_time_enabled?'<span>'+escape(stageDates[index])+'</span>':'')+'</li>').join('')+'</ol>'+
    '</div>';
}

export const sternifyType=type=>/^shopify:\/\/apps\/sternify\/blocks\/([\w-]+)\//.exec(type || '')?.[1];

export function renderSternify(type,s,{importedImages={},importedVideos={},importedPosters={}}) {
  let body='';
  if (type==='review_stars') {
    body='<span style="color:'+color(s.star_color,'#a15e18')+'" aria-hidden="true">★★★★★</span> '+escape(plain(s.text_format).replace('[count]','0').replace('[rating]','0'));
  } else if (type==='benefit_usp_with_icons') {
    body='<ul>'+indexes.filter(i=>s['text_'+i]).map(i=>{
      const path=benefitIcons[(i-1)%benefitIcons.length];
      return '<li><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+path+'</svg><span>'+escape(s['text_'+i])+'</span></li>';
    }).join('')+'</ul>';
  } else if (type==='payment_icons') {
    body='<ul class="co-sternify-payments" aria-label="Selos de pagamento configurados">'+Object.entries(payments).filter(([id])=>s[id]).map(([,mark])=>paymentMark(mark)).join('')+'</ul>';
    if (s.show_secure_line) body+='<small>'+escape(s.secure_text)+'</small>';
  } else if (type==='benefit_four_boxes_v2') {
    body='<ul class="co-sternify-cards">'+indexes.filter(i=>s['show_box_'+i]).map(i=>{
      const icon=importedImages[String(s['icon_'+i] || '').split('/').at(-1)];
      return '<li>'+(icon?'<img src="'+escape(icon)+'" alt="" width="28" height="28">':'')+'<strong>'+escape(s['titel_'+i])+'</strong><span>'+escape(s['subtext_'+i])+'</span></li>';
    }).join('')+'</ul>';
  } else if (type==='ugc_slider') {
    const videos=indexes.flatMap(i=>{
      const name=String(s['slide_'+i+'_video'] || '').split('/').at(-1);
      const source=importedVideos[name];
      const poster=importedPosters[name];
      return s['slide_'+i+'_active'] && source ? ['<div class="co-ugc-card"><video playsinline preload="none" aria-label="Vídeo '+i+'" src="'+escape(source)+'"'+(poster?' poster="'+escape(poster)+'"':'')+'></video><button type="button" class="co-ugc-play" aria-label="Reproduzir vídeo '+i+'"><span aria-hidden="true"></span></button></div>'] : [];
    });
    const heading=escape(s.header_text).replace(/([\d.,]+\+)/,'<strong>$1</strong>');
    body=(s.show_header?'<h3>'+heading+'</h3>':'')+(s.show_header_stars?'<div class="co-ugc-stars" aria-hidden="true">'+stars(s.header_star_rating || 5)+'</div>':'')+
      '<div class="co-sternify-scroll co-ugc-track" tabindex="0" aria-label="Vídeos do produto">'+videos.join('')+'</div>';
  } else if (type==='review_slider') {
    const delay=Math.max(2,Math.min(60,Number(s.autoplay_delay)||5));
    body='<div class="co-review-track" tabindex="0" aria-label="Depoimentos" data-review-loop="'+Boolean(s.loop)+'"'+(s.autoplay?' data-review-delay="'+delay+'"':'')+'>'+indexes.filter(i=>s['review_'+i+'_active']).map(i=>{
      const rating=stars(s['review_'+i+'_stars']);
      const verified=s.show_verified?'<span class="co-review-verified" role="img" aria-label="Verificado">✓</span>':'';
      return '<article class="co-review-card"><div class="co-review-name"><strong>'+escape(s['review_'+i+'_name'])+'</strong>'+verified+'<span class="co-review-stars" role="img" aria-label="'+rating.length+' de 5 estrelas">'+rating+'</span></div><div class="co-review-text">'+escape(s['review_'+i+'_text'])+'</div></article>';
    }).join('')+'</div><div class="co-review-nav"><button type="button" data-review-step="-1" aria-label="Depoimento anterior">‹</button><button type="button" data-review-step="1" aria-label="Próximo depoimento">›</button></div>';
  } else if (type==='shipping_timeline') {
    body=shippingTimeline(s);
  } else if (type==='review_widget') {
    body='<h2>'+escape(s.title)+'</h2><p>0 avaliações</p>';
  } else if (type==='trust_badge' || type==='inventory') {
    body='<p>'+escape(type==='trust_badge'?s.box_text:s.inventory_text)+'</p>';
  }
  return body ? '<div class="co-sternify co-sternify-'+type+'">'+body+'</div>' : '';
}

export const sternifyCss=`<style>
.co-sternify { margin-block:10px; color:inherit; }
.co-sternify ul,.co-sternify ol { margin:0; padding:0; list-style:none; }
.co-sternify-review_stars { display:flex; align-items:center; gap:8px; font-size:14px; color:#695044; }
.co-sternify-review_stars>span { font-size:22px; line-height:1; letter-spacing:1px; }
.co-sternify-benefit_usp_with_icons ul { display:grid; gap:7px; }
.co-sternify-benefit_usp_with_icons li { display:flex; align-items:center; gap:8px; font-size:13px; line-height:1.4; }
.co-sternify-benefit_usp_with_icons svg { flex:none; color:#695044; }
.co-sternify-payment_icons { margin:14px 0 18px; }
.co-sternify-payments { display:flex; justify-content:center; gap:5px; width:100%; }
.co-sternify .co-sternify-payments li { position:relative; flex:0 1 50px; min-width:0; height:24px; border-radius:4px; background:#fff; }
.co-sternify .co-sternify-payments li img { position:absolute; inset:0; display:block; width:100%; height:24px; min-width:0; max-width:100%; object-fit:contain; object-position:center; }
.co-sternify-cards { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px; }
.co-sternify-cards li { display:grid; grid-template-columns:24px minmax(0,1fr); align-content:center; align-items:center; column-gap:8px; padding:10px 12px; min-height:58px; background:#eed8bb; color:#211b18; border-radius:10px; text-align:left; }
.co-sternify-cards img { grid-row:1 / 3; width:24px; height:24px; object-fit:contain; }
.co-sternify-cards li :is(strong,span) { grid-column:2; }
.co-sternify-cards strong { font-size:11px; }
.co-sternify-cards span { font-size:10px; }
.co-sternify-scroll { display:grid; grid-auto-flow:column; grid-auto-columns:minmax(0,min(31%,150px)); gap:8px; overflow:auto; scroll-snap-type:x mandatory; }
.co-sternify-scroll>* { scroll-snap-align:start; min-width:0; }
.co-sternify-ugc_slider h3 { margin:0; text-align:center; font-size:15px; line-height:1.4; font-weight:400; }
.co-ugc-stars { color:#efad00; text-align:center; letter-spacing:3px; font-size:17px; line-height:1.25; margin:2px 0 12px; }
.co-sternify-scroll.co-ugc-track { grid-auto-columns:calc((100% - 16px) / 3); gap:8px; padding-bottom:8px; scrollbar-width:thin; scrollbar-color:#211b18 #dedbd5; }
.co-ugc-card { position:relative; aspect-ratio:3/5; border-radius:9px; overflow:hidden; background:#211b18; }
.co-ugc-card video { display:block; width:100%; height:100%; object-fit:cover; }
.co-ugc-play { position:absolute; inset:50% auto auto 50%; transform:translate(-50%,-50%); display:grid; place-items:center; width:30px; height:30px; border:0; border-radius:50%; background:#ffffff40; color:white; cursor:pointer; }
.co-ugc-play[hidden] { display:none; }
.co-ugc-play span { margin-left:2px; border-block:4px solid transparent; border-left:6px solid currentColor; }
.co-review-track { display:flex; gap:10px; overflow-x:auto; scroll-snap-type:x mandatory; scrollbar-width:none; }
.co-sternify-review_slider { position:relative; }
.co-review-card { box-sizing:border-box; flex:0 0 100%; min-width:0; scroll-snap-align:start; padding:14px 16px; background:#fff; border:1px solid #d8b695; border-radius:14px; text-align:left; color:#211b18; font:400 13px/1.5 Inter,Arial,sans-serif; overflow-wrap:break-word; word-break:normal; }
.co-review-stars { margin-left:5px; color:#8f4f34; font-size:20px; line-height:1.15; }
.co-review-name { display:flex; align-items:center; gap:6px; margin-bottom:4px; font-size:14px; }
.co-review-verified { display:inline-grid; place-items:center; width:13px; height:13px; border-radius:50%; background:#8f4f34; color:#fff; font:700 9px/1 Arial,sans-serif; }
.co-review-nav { position:absolute; inset:0 -8px; display:flex; align-items:center; justify-content:space-between; pointer-events:none; }
.co-review-nav button { pointer-events:auto; display:grid; place-items:center; width:28px; height:28px; padding:0; background:#fff; border:1px solid #d8b695; border-radius:50%; color:#211b18; font:400 20px/1 Arial,sans-serif; cursor:pointer; }
.co-review-card { padding-inline:28px; }
@media(max-width:749px) { .co-review-card,.co-review-name { font-size:12px; } .co-review-stars { font-size:16px; } }
.co-delivery { color:var(--delivery-text); padding:4px 0; }
.co-sternify-timeline { position:relative; display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:4px; text-align:center; font-size:12px; line-height:1.35; }
.co-sternify-timeline::before { content:""; position:absolute; top:28px; left:16.6%; right:16.6%; border-top:1px dashed currentColor; opacity:.45; }
.co-delivery-animated::before { border:0; height:1px; background:repeating-linear-gradient(90deg,currentColor 0 6px,transparent 6px 13px) 0 0 / 26px 1px repeat-x; animation:co-delivery-flow 1.2s linear infinite; }
@keyframes co-delivery-flow { to { background-position-x:26px; } }
@media(prefers-reduced-motion:reduce) { .co-delivery-animated::before { animation:none; } }
.co-sternify-timeline li { display:grid; justify-items:center; align-content:start; gap:4px; min-width:0; }
.co-delivery-icon { position:relative; display:grid; place-items:center; width:56px; height:56px; margin-bottom:4px; background:var(--delivery-bg); border-radius:50%; color:var(--delivery-icons); }
.co-delivery-estimate { margin:0 0 14px; font-size:14px; line-height:1.4; }
.co-delivery-estimate strong { color:#8f4f34; }
.co-sternify-review_widget { max-width:1100px; margin:24px auto; padding:16px; }
@media(max-width:480px) { .co-sternify-cards { grid-template-columns:repeat(2,minmax(0,1fr)); } }
</style>`;

export const sternifyMediaScript=`<script>
const deliveryCountdowns=document.querySelectorAll('[data-delivery-deadline]');
function updateDeliveryCountdowns(){
  for(const timer of deliveryCountdowns){
    const minutes=Math.max(0,Math.ceil((Number(timer.dataset.deliveryDeadline)-Date.now())/60000));
    timer.textContent=String(Math.floor(minutes/60)).padStart(2,'0')+' Hrs. '+String(minutes%60).padStart(2,'0')+' Min.';
  }
}
if(deliveryCountdowns.length){updateDeliveryCountdowns();setInterval(updateDeliveryCountdowns,15000);}
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
function moveReview(track,step){
  const cards=[...track.children];
  if(cards.length<2)return;
  const origin=cards[0].offsetLeft;
  const active=cards.reduce((best,card,index)=>Math.abs(card.offsetLeft-origin-track.scrollLeft)<Math.abs(cards[best].offsetLeft-origin-track.scrollLeft)?index:best,0);
  const index=active+step;
  const next=cards[track.dataset.reviewLoop==='true'?(index+cards.length)%cards.length:index];
  if(next)track.scrollTo({left:next.offsetLeft-origin,behavior:reducedMotion.matches?'auto':'smooth'});
}
for(const track of document.querySelectorAll('[data-review-delay]')){
  const carousel=track.closest('.co-sternify-review_slider');
  setInterval(()=>{
    if(!document.hidden && !reducedMotion.matches && !carousel.matches(':hover,:focus-within') &&
      track.getBoundingClientRect().bottom>0 && track.getBoundingClientRect().top<innerHeight)moveReview(track,1);
  },Number(track.dataset.reviewDelay)*1000);
}
document.addEventListener('click',function(event){
  const arrow=event.target.closest('[data-review-step]');
  if(arrow){
    const track=arrow.closest('.co-sternify-review_slider').querySelector('.co-review-track');
    moveReview(track,Number(arrow.dataset.reviewStep));
    return;
  }
  const button=event.target.closest('.co-ugc-play');
  if(!button)return;
  const video=button.parentElement.querySelector('video');
  const restore=()=>{video.controls=false;button.hidden=false;};
  button.hidden=true;
  video.controls=true;
  video.play().catch(restore);
});
document.addEventListener('ended',function(event){
  const video=event.target;
  if(!video.matches('.co-ugc-card video'))return;
  video.controls=false;
  video.parentElement.querySelector('.co-ugc-play').hidden=false;
},true);
</script>`;
