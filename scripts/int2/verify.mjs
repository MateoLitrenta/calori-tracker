// Exercise the compiled artifact, never a hosted deployment.
import {mkdtempSync,readFileSync,readdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';
import {createHash,randomBytes} from 'node:crypto';
import assert from 'node:assert/strict';
import {staging} from './guard.mjs';

const dir=join(mkdtempSync(join(tmpdir(),'calori-int2-')),'preview');
const origin='https://calori-int2-synthetic.vercel.app';
const project='prj_unassignedtest';
const secret='sb_secret_'+randomBytes(24).toString('hex');
execFileSync(process.execPath,['scripts/int2/build.mjs',dir],{stdio:'inherit',env:{
  PATH:process.env.PATH,HOME:process.env.HOME,INT2_PROJECT:project,INT2_ORIGIN:origin,
  INT2_PUBLIC:'sb_publishable_synthetic_only_for_int2_checks',
  INT2_FINGERPRINT:createHash('sha256').update(secret).digest('hex')
}});
const {default:router}=await import(pathToFileURL(join(dir,'private.mjs')));
const token=iss=>'Bearer aa.'+Buffer.from(JSON.stringify({iss})).toString('base64url')+'.aa';
const call=(path,authorization=token(staging+'/auth/v1'))=>router.fetch(new Request(origin+path,{headers:{authorization}}));
const status='/api/commercial/status';
let calls=0;
globalThis.fetch=async()=>{calls++;throw Error('Unexpected outbound request')};
assert.equal((await call(status)).status,503);
Object.assign(process.env,{AI_TEXT_DAILY_LIMIT:'30',AI_IMAGE_DAILY_LIMIT:'6',AI_AUDIO_DAILY_LIMIT:'10',VERCEL_ENV:'preview',VERCEL_PROJECT_ID:project,INT2_SERVICE_KEY:secret,INT2_SCHEMA:'ready'});
assert.equal((await call(status,token('https://other.invalid/auth/v1'))).status,401);
for(const path of ['/api/account/deletion','/api/commercial/checkout','/api/commercial/identity','/api/commercial/paddle/webhook','/lab/plan'])
  assert.equal((await call(path)).status,404);
assert.equal(calls,0);
const app=join(dir,'public');
assert.match(readFileSync(join(app,'index.html'),'utf8'),/IA simulada/);
assert.ok(readdirSync(join(app,'assets')).filter(x=>x.endsWith('.js')).some(x=>readFileSync(join(app,'assets',x),'utf8').includes(staging)));
console.log('INT.2 offline checks OK',dir);
