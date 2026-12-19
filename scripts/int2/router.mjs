import {createHash} from 'node:crypto';
import {authorizeRuntime,validIssuer} from './guard.mjs';
import chat from '../../api/ai/chat.ts';
import goals from '../../api/coach/goals.ts';
import {authenticateAIRequest,aiErrorResponse} from '../../server/aiSecurity.ts';
import {getCommercialStatus} from '../../server/commercial.ts';
import {createBarcodeHandler} from '../../api/foods/barcode.ts';
import {lookupOpenFoodFacts} from '../../server/openFoodFacts.ts';
import {syntheticOpenFoodFactsResponse} from '../../server/syntheticMobileProviders.ts';

const barcode=createBarcodeHandler({lookup:code=>lookupOpenFoodFacts(code,async url=>syntheticOpenFoodFactsResponse(url))});
const routes=new Map([['/api/ai/chat',chat],['/api/coach/goals',goals],['/api/foods/barcode',barcode]]);
export default {async fetch(request){
  try {
    authorizeRuntime(process.env,request.url,__INT2_ORIGIN__,__INT2_PROJECT__);
    if(createHash('sha256').update(process.env.INT2_SERVICE_KEY).digest('hex')!==__INT2_FINGERPRINT__)
      throw Error('Invalid binding');
  } catch {return new Response(null,{status:503})}
  const path=new URL(request.url).pathname;
  if(request.headers.has('origin')&&request.headers.get('origin')!==__INT2_ORIGIN__) return new Response(null,{status:403});
  if(!validIssuer(request.headers.get('authorization'))) return new Response(null,{status:401});
  if(path==='/api/commercial/status'&&request.method==='GET'){
    try{
      const id=await authenticateAIRequest(request);
      const status=await getCommercialStatus(id,'es');
      return status.enabled?Response.json(status,{headers:{'cache-control':'no-store'}}):new Response(null,{status:503});
    }catch(error){return aiErrorResponse(error)}
  }
  return routes.get(path)?.fetch(request)??new Response(null,{status:404});
}};
