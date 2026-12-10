import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const source=path=>readFileSync(resolve(root,path),'utf8');
const rewrites=new Map(JSON.parse(source('vercel.json')).rewrites.map(x=>[x.source,x.destination]));

test('all public legal pages and consumer routes are mapped to static HTML',()=>{
  for(const [route,file] of [
    ['/terms','terms.html'],['/terms-en','terms-en.html'],
    ['/privacy','privacy.html'],['/privacy-en','privacy-en.html'],
    ['/refunds','refunds.html'],['/refunds-en','refunds-en.html'],
    ['/arrepentimiento','withdrawal.html'],['/withdrawal','withdrawal-en.html'],
    ['/baja','cancel-service.html'],['/cancel-service','cancel-service-en.html'],
    ['/delete-account','delete-account.html'],['/delete-account-en','delete-account-en.html'],
  ]){
    assert.equal(rewrites.get(route),'/legal/'+file);
    const html=source('public/legal/'+file);
    assert.match(html,/<main id="main">/);
    assert.match(html,/href="\/"/);
    assert.doesNotMatch(html,/<aside class="draft">|BORRADOR —|DRAFT —|\[CONFIRM/);
    assert.doesNotMatch(html,/requests\.js|legal-request-form/);
  }
});

test('Paddle verification fields, pricing and legal contact are present in both languages',()=>{
  for(const file of ['terms.html','terms-en.html','privacy.html','privacy-en.html','refunds.html','refunds-en.html']){
    const html=source('public/legal/'+file);
    assert.match(html,/Mateo Salvador Litrenta|Paddle/);
    assert.match(html,/mailto:mateolitrenta@tay-kay\.com/);
  }
  for(const file of ['terms.html','refunds.html']){
    const html=source('public/legal/'+file);
    for(const price of ['4,99','9,99','35,93','71,93']) assert.ok(html.includes(price));
  }
  const landing=source('src/components/LandingPage.tsx');
  assert.match(landing,/href=\{language === 'en' \? '\/terms-en' : '\/terms'\}/);
  assert.match(landing,/href=\{language === 'en' \? '\/privacy-en' : '\/privacy'\}/);
  assert.match(landing,/href=\{language === 'en' \? '\/refunds-en' : '\/refunds'\}/);
});

test('withdrawal and cancellation are accessible on first landing view without login',()=>{
  const landing=source('src/components/LandingPage.tsx');
  const i18n=source('src/i18n/landing.ts');
  assert.ok(landing.indexOf('lp-consumer-actions')<landing.indexOf('<LandingNavigation'));
  assert.match(landing,/href=\{language === 'en' \? '\/withdrawal' : '\/arrepentimiento'\}/);
  assert.match(landing,/href=\{language === 'en' \? '\/cancel-service' : '\/baja'\}/);
  assert.match(i18n,/BOTÓN DE ARREPENTIMIENTO/);
  assert.match(i18n,/BOTÓN DE BAJA DE SERVICIO/);
  for(const file of ['withdrawal.html','withdrawal-en.html','cancel-service.html','cancel-service-en.html']){
    const html=source('public/legal/'+file);
    assert.match(html,/mailto:mateolitrenta@tay-kay\.com\?subject=/);
    assert.match(html,/https:\/\/paddle\.net\//);
    assert.doesNotMatch(html,/<form|\/login/);
  }
});

test('privacy states the difference between daily deletion and full account removal',()=>{
  const es=source('public/legal/privacy.html');
  const en=source('public/legal/privacy-en.html');
  assert.match(es,/cuenta de autenticación/);
  assert.match(es,/localmente en el navegador/);
  assert.match(es,/Gemini/);
  assert.match(es,/href="\/delete-account"/);
  assert.match(en,/authentication account/);
  assert.match(en,/href="\/delete-account-en"/);
  assert.match(source('public/legal/delete-account.html'),/mailto:mateolitrenta@tay-kay\.com/);
  const profile=source('src/components/ProfileView.tsx');
  assert.match(profile,/<AccountDeletionControl/);
  const deletion = source('src/components/AccountDeletionControl.tsx');
  assert.match(deletion,/isNativePlatform\(\) \? 'https:\/\/caloritracker\.app'/);
  assert.match(deletion,/'\/delete-account-en' : '\/delete-account'/);
  assert.match(deletion,/href=\{support\}/);
});


test('customer support hours and responsible area are visible in both languages',()=>{
  const landing=source('src/components/LandingPage.tsx');
  const translations=source('src/i18n/landing.ts');
  assert.match(landing,/lp-support-hours/);
  assert.match(translations,/Atención al cliente de Calori/);
  assert.match(translations,/lunes a viernes hábiles, de 9:00 a 17:00/);
  assert.match(translations,/Monday–Friday, business days, 9:00 AM–5:00 PM/);
  for(const name of ['terms.html','terms-en.html','privacy.html','privacy-en.html','refunds.html','refunds-en.html','withdrawal.html','withdrawal-en.html','cancel-service.html','cancel-service-en.html','delete-account.html','delete-account-en.html']){
    const h=source('public/legal/'+name);
    assert.match(h,/class="legal-support-hours"/);
    assert.match(h,/mailto:mateolitrenta@tay-kay\.com/);
    assert.match(h,name.includes('-en.') ? /9:00 AM to 5:00 PM/ : /de 9:00 a 17:00/);
  }
});
