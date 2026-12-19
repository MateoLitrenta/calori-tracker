export const staging = 'https://lydxhwudfbfpcgftvrkp.supabase.co';
export const personas = ['new','free','pro','ultra','history'];
export function allowedUser(user) {
  const role=user?.app_metadata?.int2;
  return personas.includes(role) && user.email==='int2-'+role+'@example.test' && !!user.email_confirmed_at;
}
export function checkHost(origin) {
  if(!/^https:\/\/calori-int2-[a-z0-9-]+\.vercel\.app$/.test(origin)) throw Error('Invalid INT.2 origin');
}
export function assertClean(env) {
  if(Object.keys(env).some(k=>/^(GEMINI_|SUPABASE_|VITE_|CALORI_(PADDLE|REVENUECAT|ACCOUNT_DELETION)|PADDLE_|REVENUECAT_)/.test(k)))
    throw Error('Inherited environment rejected');
}
export function authorizeRuntime(env,url,origin,project) {
  checkHost(origin);
  assertClean(env);
  if(env.AI_TEXT_DAILY_LIMIT!=='30'||env.AI_IMAGE_DAILY_LIMIT!=='6'||env.AI_AUDIO_DAILY_LIMIT!=='10'||
    env.VERCEL_ENV!=='preview'||!/^prj_[a-zA-Z0-9]+$/.test(project)||env.VERCEL_PROJECT_ID!==project||
    new URL(url).origin!==origin || env.INT2_SCHEMA!=='ready' ||
    !/^sb_secret_[a-zA-Z0-9_-]{20,}$/.test(env.INT2_SERVICE_KEY??''))
    throw Error('Preview unavailable');
}
export function validIssuer(value) {
  try {
    const parts=value?.match(/^Bearer ([\w-]+)\.([\w-]+)\.([\w-]+)$/i);
    return !!parts && JSON.parse(atob(parts[2].replaceAll('-','+').replaceAll('_','/'))).iss===staging+'/auth/v1';
  } catch {return false}
}
