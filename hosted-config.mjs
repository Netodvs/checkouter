function httpsOrigin(value) {
  try {
    const url=new URL(value);
    return url.protocol==='https:' && !url.username && !url.password &&
      url.pathname==='/' && !url.search && !url.hash ? url.origin : null;
  } catch {
    return null;
  }
}

export function hostedConfiguration(env) {
  if(!env.VERCEL)return {issues:[]};
  const production=env.VERCEL_PROJECT_PRODUCTION_URL;
  const origin=httpsOrigin(env.APP_ORIGIN || (production && 'https://'+production));
  const themeOrigin=env.THEME_ORIGIN ? httpsOrigin(env.THEME_ORIGIN) : null;
  const issues=[];
  if(!origin)issues.push('APP_ORIGIN');
  if(!/^postgres(?:ql)?:\/\//i.test(env.DATABASE_URL || ''))issues.push('DATABASE_URL');
  if(!httpsOrigin(env.SUPABASE_URL))issues.push('SUPABASE_URL');
  if(!env.SUPABASE_ANON_KEY)issues.push('SUPABASE_ANON_KEY');
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(env.ADMIN_EMAIL || ''))issues.push('ADMIN_EMAIL');
  if(env.THEME_ORIGIN && (!themeOrigin || themeOrigin===origin))issues.push('THEME_ORIGIN');
  if(themeOrigin && (env.THEME_SIGNING_SECRET || '').length<32)issues.push('THEME_SIGNING_SECRET');
  return {origin,themeOrigin,issues};
}
