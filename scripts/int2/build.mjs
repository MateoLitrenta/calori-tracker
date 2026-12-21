// Standalone artifact only. Never import a .env file or publish the repository root.
import {mkdir,readFile,writeFile,readdir} from 'node:fs/promises';
import {resolve,relative} from 'node:path';
import {rolldown} from 'rolldown';
import {build} from 'vite';
import {staging,assertClean,checkHost} from './guard.mjs';

const env=process.env;
assertClean(env);
if(env.VERCEL_ENV||env.INT2_SERVICE_KEY) throw Error('Offline packaging only');
const origin=env.INT2_ORIGIN, project=env.INT2_PROJECT, key=env.INT2_PUBLIC, hash=env.INT2_FINGERPRINT;
checkHost(origin);
const rehearsal=project==='prj_unassignedtest' && origin==='https://calori-int2-synthetic.vercel.app' &&
  key==='sb_publishable_synthetic_only_for_int2_checks';
if((!rehearsal && project!=='prj_zJDyfpoyupLcZbwVjqcVjxSHra5g')||!/^sb_publishable_[\w-]{20,}$/.test(key??'')||
   !/^[0-9a-f]{64}$/.test(hash??'')) throw Error('Incomplete preview binding');
const out=resolve(process.argv[2]||'.');
if(!relative('.',out).startsWith('../')) throw Error('Use a new directory outside the repository');
await mkdir(out,{mode:0o700});
const write=(name,data)=>writeFile(resolve(out,name),data);
const config={name:'int2-config',enforce:'pre',load(id){
  if(id.endsWith('/src/lib/supabaseConfig.ts'))
    return 'export const supabaseUrl='+JSON.stringify(staging)+',supabasePublishableKey='+JSON.stringify(key);
}};

await build({mode:'int2',envFile:false,envPrefix:'INT2_UNUSED_',build:{outDir:resolve(out,'public')},
  define:{__INT2_WEB_ORIGIN__:JSON.stringify(origin)},
  plugins:[config,{name:'int2-label',transformIndexHtml(html){
    return html.replace('</body>','<aside class="int2-badge" style="position:fixed;top:env(safe-area-inset-top,0px);right:0;pointer-events:none;z-index:99999;font:11px/13px system-ui;background:#17354b;color:white;padding:2px 6px">Preview · IA simulada / Simulated AI</aside></body>');
  }}]});
const bundle=await rolldown({
  input:'scripts/int2/router.mjs',platform:'node',
  plugins:[config,{name:'preview-only',resolveId(id){
    if(id.endsWith('/mobileStagingContext.ts'))return resolve('scripts/int2/transport.mjs');
  }}],
  transform:{define:{
    __INT2_PROJECT__:JSON.stringify(project),__INT2_FINGERPRINT__:JSON.stringify(hash),__INT2_ORIGIN__:JSON.stringify(origin),
    'process.env.SUPABASE_AI_SECRET_KEY':'process.env.INT2_SERVICE_KEY',
    'process.env.CALORI_COMMERCIAL_REQUIRE_SCHEMA':'"true"',
    'process.env.AI_COACH_GOALS_ENABLED':'"true"',
    'process.env.CALORI_HISTORY_MODE':'"verified"',
    'process.env.CALORI_MEMORY_ENABLED':'"true"',
    'process.env.GEMINI_API_KEY':'"synthetic-int2"',
    'process.env.GEMINI_MODEL':'undefined'
  }}
});
await bundle.write({file:resolve(out,'private.mjs'),format:'esm'});
await bundle.close();
for(const route of ['ai/chat','coach/goals','commercial/status','foods/barcode']){
  await mkdir(resolve(out,'api',route.split('/')[0]),{recursive:true});
  await write('api/'+route+'.mjs',"export {default} from '../../private.mjs';\n");
}
const {rewrites}=JSON.parse(await readFile('vercel.json','utf8'));
await write('vercel.json',JSON.stringify({framework:null,outputDirectory:'public',rewrites,
  headers:[{source:'/(.*)',headers:[
    {key:'X-Robots-Tag',value:'noindex, nofollow, noarchive'},
    {key:'Referrer-Policy',value:'no-referrer'},
    {key:'Cache-Control',value:'private, no-store'},
    {key:'Content-Security-Policy',value:"default-src 'self'; connect-src 'self' "+staging+"; script-src 'self' 'unsafe-inline' blob:; worker-src 'self' blob:; img-src 'self' data: blob: "+staging+"; style-src 'self' 'unsafe-inline'; media-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"}
  ]}]}));
await write('public/robots.txt','User-agent: *\nDisallow: /\n');
const prod=(await readFile('src/lib/supabaseConfig.ts','utf8')).match(/https:\/\/([a-z0-9]+)\.supabase\.co/)[1];
for(const file of await readdir(out,{recursive:true,withFileTypes:true})){
  if(!file.isFile())continue;
  const path=resolve(file.parentPath,file.name);
  const contents=await readFile(path,'utf8');
  if(contents.includes(prod)||/sb_secret_[\w-]{15,}/.test(contents)||contents.includes('GEMINI_API_KEY')||
     (path.startsWith(out+'/public/') && (contents.includes('INT2_SERVICE_KEY')||contents.includes(hash))))throw Error('Unsafe artifact '+file.name);
}
