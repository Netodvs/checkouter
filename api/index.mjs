import { hostedConfiguration } from '../hosted-config.mjs';

export default async function vercelHandler(req,res) {
  const url=new URL(req.url,'https://local.invalid');
  const routed=url.searchParams.get('__checkouter_path');
  if (url.pathname==='/api/index' && routed!==null) url.pathname='/'+routed;
  url.searchParams.delete('__checkouter_path');
  req.url=url.pathname+url.search;
  const {issues}=hostedConfiguration(process.env);
  if (issues.length) {
    res.writeHead(503,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
    return res.end(JSON.stringify({error:'Configure as variáveis do Checkouter na Vercel e faça um novo deploy.',variables:issues}));
  }
  try {
    const {default:handler}=await import('../server.mjs');
    return await handler(req,res);
  } catch(error) {
    const code=String(error.code || '');
    console.error('Checkouter: falha ao inicializar a função.',/^[A-Z0-9_]+$/.test(code)?code:error.name);
    if(res.headersSent)return res.end();
    res.writeHead(503,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
    return res.end(JSON.stringify({error:'O Checkouter não conseguiu iniciar. Confira a conexão do Supabase e os logs de execução da Vercel.'}));
  }
}
