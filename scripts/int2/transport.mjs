import {staging,allowedUser,validIssuer} from './guard.mjs';
import {syntheticGeminiResponse} from '../../server/syntheticMobileProviders.ts';
import {supabasePublishableKey} from '../../src/lib/supabaseConfig.ts';

export const mobileStagingContext=()=>undefined;
export const simulatedAIEnvironment=()=> 'int2_preview';
export const apiSupabase=()=>({supabaseUrl:staging,publishableKey:supabasePublishableKey});
export const apiServiceKey=()=>process.env.INT2_SERVICE_KEY;
export async function apiFetch(input,init) {
  const url=new URL(input);
  if(url.href==='https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent')
    return syntheticGeminiResponse(init,'beta');
  const auth=url.pathname==='/auth/v1/user';
  if(url.origin!==staging || url.username || url.password || (!auth&&!url.pathname.startsWith('/rest/v1/')))
    throw Error('Blocked destination');
  if(auth&&!validIssuer(new Headers(init?.headers).get('authorization'))) return new Response(null,{status:401});
  const response=await fetch(input,{...init,redirect:'error'});
  if(auth&&response.ok&&!allowedUser(await response.clone().json())) return new Response(null,{status:403});
  if(response.ok&&url.pathname.endsWith('/get_commercial_entitlements')&&(await response.clone().json()).enabled!==true)
    throw Error('Commercial schema disabled');
  return response;
}
