import {staging,allowedUser,personas,validIssuer} from './guard.mjs';
export async function previewFetch(input,init){
  const req=new Request(input,init), url=new URL(req.url);
  const path=url.pathname;
  const denied=()=>Response.json({message:'Solo cuentas de evaluación'},{status:403});
  if(url.origin!==staging||!/^\/(auth|rest|storage)\/v1\//.test(path)||path==='/auth/v1/signup')return denied();
  if(!path.startsWith('/auth/')&&!validIssuer(req.headers.get('authorization')))return denied();
  if(['/auth/v1/resend','/auth/v1/recover','/auth/v1/token'].includes(path)&&
    (!path.endsWith('/token')||url.searchParams.get('grant_type')==='password')){
    const {email}=await req.clone().json();
    if(!personas.some(p=>email==='int2-'+p+'@example.test'))return denied();
  }
  const res=await fetch(req,{redirect:'error'});
  if(res.ok&&path==='/auth/v1/token'){
    const session=await res.clone().json();
    if(!validIssuer('Bearer '+session.access_token)||!allowedUser(session.user))return denied();
  }
  if(res.ok&&path==='/auth/v1/user'&&!allowedUser(await res.clone().json()))return denied();
  return res;
}
