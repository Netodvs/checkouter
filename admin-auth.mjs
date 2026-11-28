export function createAdminAuth(env) {
  const enabled=Boolean(env.SUPABASE_URL && env.SUPABASE_ANON_KEY && env.ADMIN_EMAIL);
  const name='checkouter_admin';
  const loginPage=(invalid=false)=>`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Entrar no Checkouter</title><style>
  *{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;padding:20px;background:#f3f4f3;color:#172019;font:16px system-ui,sans-serif}main{width:min(100%,420px);padding:32px;border:1px solid #dce2de;border-radius:16px;background:white}h1{margin:0 0 24px;font-size:24px}label{display:grid;gap:6px;margin-bottom:16px}input,button{min-height:44px;border-radius:8px;font:inherit}input{border:1px solid #909991;padding:8px 12px}button{width:100%;border:0;background:#17452b;color:white;cursor:pointer}p{color:#9b1b25}</style>
  <main><h1>Entrar no Checkouter</h1>${invalid?'<p role="alert">E-mail ou senha inválidos.</p>':''}<form method="post" action="/login"><label>E-mail<input name="email" type="email" autocomplete="username" required></label><label>Senha<input name="password" type="password" autocomplete="current-password" required></label><button type="submit">Entrar</button></form></main></html>`;
  async function auth(path,{method='GET',token,body}={}) {
    const response=await fetch(new URL('/auth/v1/'+path,env.SUPABASE_URL),{
      method,headers:{apikey:env.SUPABASE_ANON_KEY,...(token&&{Authorization:'Bearer '+token}),...(body&&{'Content-Type':'application/json'})},
      ...(body&&{body:JSON.stringify(body)}),signal:AbortSignal.timeout(7000)
    });
    return response.ok && response.status!==204 ? await response.json() : null;
  }
  const matches=user=>user?.email?.toLowerCase()===env.ADMIN_EMAIL?.trim().toLowerCase();
  const session=req=>req.headers.cookie?.split(/;\s*/).find(cookie=>cookie.startsWith(name+'='))?.slice(name.length+1);
  const cookie=(token,seconds,secure)=>name+'='+token+'; Path=/; HttpOnly; SameSite=Lax; Max-Age='+seconds+(secure?'; Secure':'');
  return {enabled,loginPage,cookie,
    async login(email,password) {
      if(!matches({email}) || typeof password!=='string' || password.length>512)return null;
      const result=await auth('token?grant_type=password',{method:'POST',body:{email,password}});
      return matches(result?.user) ? result : null;
    },
    async authorized(req) {const token=session(req);return Boolean(token && matches(await auth('user',{token})));},
    async logout(req) {const token=session(req);if(token)await auth('logout',{method:'POST',token});}
  };
}
