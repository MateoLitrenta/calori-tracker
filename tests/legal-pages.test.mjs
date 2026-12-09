import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const source = path => readFileSync(resolve(root, path), 'utf8');
const rewrites = new Map(JSON.parse(source('vercel.json')).rewrites.map(({ source, destination }) => [source, destination]));

test('consumer rights request pages are independently routable without authentication', () => {
  for (const [url, htmlFile] of [
    ['/arrepentimiento', '/legal/withdrawal.html'],
    ['/baja', '/legal/cancel-service.html'],
    ['/withdrawal', '/legal/withdrawal-en.html'],
    ['/cancel-service', '/legal/cancel-service-en.html'],
  ]) {
    assert.equal(rewrites.get(url), htmlFile);
    const html = source('public' + htmlFile);
    assert.match(html, /<main id="main">/);
    assert.match(html, /mailto:mateolitrenta@tay-kay\.com\?subject=/);
    assert.match(html, /https:\/\/paddle\.net\//);
    assert.match(html, /noindex, nofollow/);
    assert.doesNotMatch(html, /<form[^>]*action=[^>]*\/login/);
  }
});

test('consumer buttons appear at first public access in both languages', () => {
  const component = source('src/components/LandingPage.tsx');
  const es = source('src/i18n/landing.ts');
  assert.ok(component.indexOf('lp-consumer-actions') < component.indexOf('<LandingNavigation'));
  assert.ok(component.indexOf('lp-consumer-actions') < component.indexOf('<main id="lp-main"'));
  assert.match(component, /href=\{language === 'en' \? '\/withdrawal' : '\/arrepentimiento'\}/);
  assert.match(component, /href=\{language === 'en' \? '\/cancel-service' : '\/baja'\}/);
  assert.match(es, /BOTÓN DE ARREPENTIMIENTO/);
  assert.match(es, /BOTÓN DE BAJA DE SERVICIO/);
  assert.match(es, /WITHDRAWAL REQUEST/);
  assert.match(es, /SERVICE CANCELLATION/);
});

test('refunds and privacy disclosures distinguish different rights and data stores', () => {
  const refund = source('public/legal/refunds.html');
  const privacy = source('public/legal/privacy.html');
  assert.match(refund, /href="\/arrepentimiento"/);
  assert.match(refund, /href="\/baja"/);
  assert.match(privacy, /cuenta de autenticación/);
  assert.match(privacy, /localmente en el navegador/);
  assert.match(privacy, /Gemini/);
  assert.match(source('public/legal/privacy-en.html'), /authentication account/);
});

test('public legal pages remain marked as drafts until legal verification', () => {
  for (const file of ['terms','terms-en','privacy','privacy-en','refunds','refunds-en']) {
    const html = source('public/legal/' + file + '.html');
    assert.match(html, /noindex, nofollow/);
    assert.match(html, /BORRADOR|DRAFT/);
  }
});
