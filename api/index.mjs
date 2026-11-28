import handler from '../server.mjs';

export default function vercelHandler(req,res) {
  const url=new URL(req.url,'https://local.invalid');
  const routed=url.searchParams.get('__checkouter_path');
  if (url.pathname==='/api/index' && routed!==null) url.pathname='/'+routed;
  url.searchParams.delete('__checkouter_path');
  req.url=url.pathname+url.search;
  return handler(req,res);
}
