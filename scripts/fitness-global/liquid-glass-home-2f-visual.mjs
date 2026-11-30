import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { before, go, open, repo, start } from './browser.mjs';
import { button, closeWithEscape, openForm, openRecord } from './liquid-glass-home-2d-flows.mjs';
import { settle } from './liquid-glass-home-2c-flows.mjs';

const folder = path.join(repo, 'docs/evidence/liquid-glass-home-2f');
const study = process.argv.includes('--study');
const directory = path.join(folder, study ? 'exploracion' : before ? 'antes' : 'despues');
const sizes = [[375,812], [1440,900]];

// Only geometry varies in the frozen reference. These CSS swatches never load in Calori.
const directions = {
  'a-fija': { card:'16px', primary:'12px', control:'12px' },
  'b-capsulas': { card:'24px', primary:'9999px', control:'9999px' },
  'c-concentrica': { card:'24px', primary:'9999px', control:'18px / 16px' },
};

async function explore(page, width) {
  assert.ok(before);
  const habits = page.locator('.daily-habits-block');
  await habits.evaluate(el => el.previousElementSibling.scrollIntoView({block:'start',behavior:'instant'}));
  for (const [name, value] of Object.entries(directions)) {
    const swatch = await page.addStyleTag({content:`
      .fitness-home .daily-quick-actions button {border-radius:${value.primary} !important}
      .fitness-home .daily-habits > .habit-card {border-radius:${value.card} !important}
      .fitness-home .daily-habits button {border-radius:${value.control} !important}
    `});
    try {
      const measured = await habits.locator('.habit-card').first().evaluate(el => getComputedStyle(el).borderTopLeftRadius);
      assert.equal(measured, value.card);
      const buttonRadii = await habits.getByRole('button').first().evaluate(el => getComputedStyle(el).borderTopLeftRadius);
      assert.equal(buttonRadii, value.control.replace(' / ', ' '));
      await settle(page);
      await page.screenshot({path:path.join(directory,width + '-' + name + '.jpg'),quality:88, scale:'css'});
    } finally { await swatch.evaluate(el => el.remove()); }
  }
}

async function captureRecordError(page, width, theme) {
  const form = (await openForm(page, 'Agregar ejercicio')).window;
  const name = form.locator('#add-workout-activity');
  const description = 'Caminata de prueba';
  await name.fill(description);
  await form.locator('#add-workout-duration').fill('20');
  await form.locator('#add-workout-calories').fill('80');
  await page.evaluate(() => { window.__homeQA.failed = true; });
  await button(form, 'Guardar ejercicio').click();
  const toast = page.locator('.home-record-error').filter({hasText:'No se pudo confirmar el ejercicio'});
  await toast.waitFor();
  assert.equal(await name.inputValue(), description);
  await settle(page);
  await toast.evaluate(el => Promise.all(el.getAnimations({subtree:true}).filter(animation =>
    animation.effect?.getTiming().iterations !== Infinity).map(animation => animation.finished)));
  const paint = await toast.evaluate(el => {
    const style = getComputedStyle(el);
    return {radius:style.borderTopLeftRadius, color:style.color, background:style.backgroundColor};
  });
  assert.equal(paint.radius, before ? '26px' : '28px');
  await page.screenshot({path:path.join(directory, width + '-' + theme + '-aviso-ejercicio.jpg'),quality:86,scale:'css',caret:'hide'});
  assert.deepEqual(await page.evaluate(() => [window.__homeQA.writes.map(w => w.status),
    window.__homeQA.externalRequests, window.__homeQA.aiCalls.length]), [['failed'],0,0]);
  console.log('aviso de ejercicio', width, theme, paint);
}

// For each enlarged photograph use 2 device pixels per CSS pixel and include
// the painted pixels outside the border. Never rescale a CSS-resolution JPEG.
async function surfaces(page, width, theme) {
  const filename = name => path.join(directory, width + '-' + theme + '-' + name);
  const shot = async name => {
    await settle(page);
    await page.screenshot({path:filename(name+'.jpg'), quality:86, scale:'css', caret:'hide'});
  };
  const corner = async (locator, name, bottom = false) => {
    const b = await locator.boundingBox();
    assert.ok(b, name);
    const {width:vw,height:vh} = page.viewportSize();
    const width = Math.min(158, vw), height = Math.min(105, vh);
    const x = Math.max(0, Math.min(vw-width, Math.floor(b.x-10)));
    const y = Math.max(0, Math.min(vh-height, Math.floor(bottom ? b.y+b.height-height+9 : b.y-10)));
    assert.ok(b.x+b.width>x && b.x<x+width && b.y+b.height>y && b.y<y+height, name+' outside crop');
    await page.screenshot({path:filename('arco-'+name+'.png'),clip:{x,y,width,height},scale:'device',caret:'hide'});
  };
  const anchor = (locator, block='center') => locator.evaluate((el,block) =>
    el.scrollIntoView({block,inline:'nearest',behavior:'instant'}),block);

  // Keep the selected day identical across the three period views.
  const toggle = page.locator('.home-history-toggle');
  if (await toggle.isVisible() && await toggle.getAttribute('aria-expanded') === 'false') await toggle.click();
  const periods = page.locator('.ah-view-switch');
  for (const [name, selector, file] of [
    ['Semana','.ah-day[data-date="2026-11-13"]','semana'],
    ['Mes','.ah-day[data-date="2026-11-13"]','mes'],
    ['Año','.ah-month[data-month="2026-11"]','ano'],
  ]) {
    await button(periods,name).click();
    const selected = page.locator(selector);
    await anchor(selected);
    await settle(page);
    await corner(selected,file);
  }
  await button(periods,'Mes').click();
  const historyDetail = page.locator('.ah-day-energy');
  await anchor(historyDetail);
  await corner(historyDetail,'balance-historico');
  if (process.argv.includes('--activity-only')) return;
  if (await toggle.isVisible()) await toggle.click();
  const calendar = page.locator('.home-date-nav');
  await anchor(calendar, 'start');
  await corner(calendar, 'calendario');
  await corner(page.locator('.energy-card'), 'union-con-balance');
  const breakdown = page.locator('.fitness-breakdown summary');
  await anchor(breakdown);
  await breakdown.press('Enter');
  const body = page.locator('.fitness-breakdown-body');
  await anchor(body);
  await shot('desglose');
  await corner(body, 'desglose');
  await breakdown.press('Enter');

  const actions = page.locator('.daily-quick-actions');
  await anchor(actions, 'start');
  await shot('acciones');
  await corner(actions.getByRole('button').first(), 'accion');
  const habit = page.locator('.daily-habits > .habit-card').first();
  await anchor(habit);
  await corner(habit, 'agua', true);
  const recordList = page.locator('.daily-record-open').first();
  await anchor(recordList);
  await corner(recordList, 'registro');

  const picker = await openForm(page, 'Elegir fecha','Abrir calendario mensual');
  await shot('elegir-fecha');
  await corner(picker.window.locator('.home-month-grid'), 'grilla-de-fechas');
  await closeWithEscape(page,picker.window,picker.opener);
  const meal = await openForm(page,'Agregar comida');
  await corner(meal.window, 'hoja');
  await anchor(meal.window.locator('.entry-photo-section'));
  assert.ok(await button(meal.window,'Elegir de galería').isVisible());
  assert.ok(await button(meal.window,'Tomar foto').isVisible());
  await shot('camara-y-galeria');
  await closeWithEscape(page,meal.window,meal.opener);
  const exercise = await openForm(page,'Agregar ejercicio');
  await shot('ejercicio');
  await closeWithEscape(page,exercise.window,exercise.opener);
  const weight = await openForm(page,'Editar peso');
  await shot('peso');
  await closeWithEscape(page,weight.window,weight.opener);
  const detail = await openRecord(page, 'a-breakfast');
  await shot('detalle-registro');
  await button(detail.window,'Eliminar').press('Enter');
  const deletion = page.locator('dialog[data-record-delete][open]');
  await deletion.waitFor();
  await settle(page);
  await shot('eliminar-registro');
  await corner(deletion,'confirmacion',true);
  await button(deletion,'Cancelar').press('Enter');
  await deletion.waitFor({state:'hidden'});
  await closeWithEscape(page,detail.window,detail.opener);

  if (width < 768) await go(page,'Perfil');
  const signout = page.locator(width < 768 ? '.profile-signout' : '.sidebar-signout');
  await signout.press('Enter');
  const session = page.locator('dialog[data-signout-confirmation][open]');
  await session.waitFor();
  assert.ok(await button(session,'Cancelar').evaluate(el => el === document.activeElement));
  await shot('cerrar-sesion');
  await corner(session,'cerrar-sesion',true);
  await button(session,'Cancelar').press('Enter');
  await session.waitFor({state:'hidden'});
  assert.deepEqual(await page.evaluate(() => [window.__homeQA.writes.length,window.__homeQA.externalRequests,
    window.__homeQA.aiCalls.length,window.__homeQA.authEvents.length]),[0,0,0,0]);
}

await mkdir(directory,{recursive:true});
const browser = await start();
try {
  for (const [width,height] of sizes) for (const theme of study ? ['dark'] : ['light','dark']) {
    const { context,page,errors } = await open(browser,375,theme,theme,undefined,{deviceScaleFactor:2,hasTouch:width<768});
    try {
      await page.setViewportSize({width,height});
      await settle(page);
      assert.equal(await page.evaluate(() => window.__homeQA.phase), 'liquid-glass-home-2f-' + (before ? 'before' : 'after'));
      if (study) await explore(page,width);
      else if (process.argv.includes('--record-error')) await captureRecordError(page, width, theme);
      else await surfaces(page,width,theme);
      assert.deepEqual(errors,[]);
      if (!process.argv.includes('--record-error')) console.log(width,theme,study?'exploración':'esquinas');
    } finally { await context.close(); }
  }
} finally { await browser.close(); }
