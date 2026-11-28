import { randomUUID } from 'node:crypto';
import { parse } from 'csv-parse/sync';

const invalid = message => Object.assign(new Error(message), { status:400 });
const field = (row,...keys) => keys.map(key => row[key.toLowerCase()]).find(value => value != null && value !== '') || '';
const handlePattern = /^[\p{L}\p{N}][\p{L}\p{M}\p{N}™®-]{0,249}$/u;
const image = value => /^https?:\/\/[^\s]+$/i.test(value) ? value.slice(0,1500) : '';
const units = value => /^-?\d{1,8}$/.test(value) ? Number(value) : null;
const price = value => /^\d+(?:\.\d{1,2})?$/.test(value) && Number(value) <= 1000000 ? Math.round(Number(value) * 100) : null;

export function parseShopifyProducts(csv) {
  if (typeof csv !== 'string' || !csv.trim()) throw invalid('Selecione um CSV de produtos da Shopify.');
  let headers = [];
  let rows;
  try {
    rows = parse(csv, { bom:true, trim:true, skip_empty_lines:true, relax_column_count_less:true, max_record_size:200000,
      columns:columns => { headers = columns.map(value => value.trim().toLowerCase()); return headers; } });
  } catch {
    throw invalid('CSV inválido. Use o arquivo UTF-8 separado por vírgulas que a Shopify exportou.');
  }
  if ((!headers.includes('handle') && !headers.includes('url handle')) || !headers.includes('title')) {
    throw invalid('O CSV precisa das colunas Title e Handle ou URL handle.');
  }
  if (rows.length > 30000) throw invalid('Importe até 30.000 linhas por arquivo.');
  const groups = new Map();
  for (const row of rows) {
    const handle = field(row,'URL handle','Handle').normalize('NFC').toLowerCase();
    if (!groups.has(handle)) groups.set(handle,[]);
    groups.get(handle).push(row);
  }
  const products = [];
  const issues = [];
  for (const [handle, records] of groups) {
    const head = records.find(row => field(row,'Title'));
    if (!head || !handlePattern.test(handle)) { issues.push({ handle:handle || 'Sem identificador', message:'Título ou handle inválido.' }); continue; }
    const variantRows = records.filter(row => field(row,'Price','Variant Price','Option1 value','SKU','Variant SKU'));
    const variants = [];
    const optionsUsed = new Set();
    let badPrice = false;
    for (const row of variantRows) {
      const options = [1,2,3].flatMap(number => {
        const value = field(row,`Option${number} value`);
        const name = field(row,`Option${number} name`) || field(head,`Option${number} name`) || `Opção ${number}`;
        return value && value.toLowerCase() !== 'default title' ? [{name:name.slice(0,80),value:value.slice(0,100)}] : [];
      });
      const sku = field(row,'SKU','Variant SKU').slice(0,100);
      const rawPrice = field(row,'Price','Variant Price');
      const parsedPrice = price(rawPrice);
      if (rawPrice && parsedPrice === null) { badPrice = true; break; }
      const identity = JSON.stringify(options.length ? options : sku);
      if (optionsUsed.has(identity)) continue;
      optionsUsed.add(identity);
      variants.push({ id:randomUUID(), name:options.map(item => item.value).join(' / ') || 'Variante padrão', options, sku,
        price:parsedPrice ?? price(field(head,'Price','Variant Price')) ?? 0,
        stock:units(field(row,'Inventory quantity','Variant Inventory Qty')),
        image:image(field(row,'Variant image URL','Variant Image')) });
    }
    if (badPrice) { issues.push({handle,message:'Preço de variante inválido.'}); continue; }
    if (variants.length > 2048) { issues.push({handle,message:'O produto excede 2.048 variantes.'}); continue; }
    const statusText = field(head,'Status').toLowerCase();
    const status = ['draft','archived'].includes(statusText) ? statusText : statusText === 'active' || !/^false$/i.test(field(head,'Published','Published on online store')) ? 'active' : 'draft';
    const media = records.map(row => ({ url:image(field(row,'Product image URL','Image Src','Image URL')), position:Number(field(row,'Image position')) || 99999 }))
      .filter(item => item.url).sort((a,b) => a.position-b.position).map(item => item.url);
    products.push({ id:randomUUID(), shopifyHandle:handle, name:field(head,'Title').slice(0,255),
      description:field(head,'Description','Body (HTML)').slice(0,30000),
      vendor:field(head,'Vendor').slice(0,150), category:field(head,'Product category').slice(0,200),
      productType:field(head,'Type').slice(0,150), tags:field(head,'Tags').split(',').map(value=>value.trim()).filter(Boolean).slice(0,80),
      price:variants[0]?.price ?? 0, images:[...new Set(media)].slice(0,30), stock:variants.length === 1 ? variants[0].stock : null,
      variants:variants.length > 1 || variants.some(item => item.options.length || item.sku || item.image) ? variants : [],
      parent:'', type:'principal', status, active:status === 'active' });
  }
  return { products, issues };
}
