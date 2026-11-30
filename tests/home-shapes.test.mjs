import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import postcss from 'postcss';

const system = postcss.parse(await readFile(new URL('../src/FitnessSystem.css', import.meta.url), 'utf8'));
const activity = postcss.parse(await readFile(new URL('../src/components/ActivityHistory.css', import.meta.url), 'utf8'));

function property(sheet, selector, property) {
  let value;
  sheet.walkRules(selector, rule => rule.walkDecls(property, declaration => { value = declaration.value; }));
  assert.ok(value, selector + ' / ' + property);
  return value;
}

test('la selección y el pigmento diario ocupan el mismo contorno, aunque cambie la intensidad', () => {
  for (const key of ['inset', 'border-radius']) {
    assert.equal(property(activity, '.ah-day::before', key), property(activity, '.ah-day-fill', key));
  }
  assert.match(property(activity, ".ah-day[aria-pressed='true']::before", 'opacity'), /^1$/);
  assert.notEqual(property(activity, '.ah-day::before', 'z-index'), property(activity, '.ah-day-fill', 'z-index'));
});

test('el mes deriva su radio del mismo espacio que separa las celdas del borde anual', () => {
  const pad = property(activity, '.ah-year', 'padding');
  const selected = property(activity, ".ah-month:is([data-selected='true'], :focus-visible, :enabled:hover)", 'border-radius');
  assert.equal(pad, 'var(--ah-board-padding)');
  assert.ok(selected.includes('--ah-board-padding') && selected.includes('--ah-year-radius'));
  assert.equal(property(activity, '.ah-year', 'border-radius'), 'var(--ah-year-radius)');
});

test('las cápsulas y los controles reutilizan las escalas del sistema', () => {
  assert.equal(property(system, ':root', '--shape-control'), 'var(--radius-control)');
  assert.equal(property(system, ':root', '--shape-capsule'), 'var(--radius-pill)');
  assert.equal(property(system, ':root', '--shape-dialog'), 'var(--shape-surface)');
});

test('la cabecera del selector mensual y la del editor usan el mismo borde interior', async () => {
  const picker = postcss.parse(await readFile(new URL('../src/components/HomeDatePicker.css', import.meta.url), 'utf8'));
  const forms = postcss.parse(await readFile(new URL('../src/components/FitnessForms.css', import.meta.url), 'utf8'));
  const calendar = property(picker, '.home-variants [role="dialog"]:has(> .home-date-picker) > .entry-sheet-header', 'border-radius');
  assert.equal(calendar, property(forms, '.entry-desktop-modal[data-entry-glass] .entry-sheet-header', 'border-radius'));
  assert.ok(calendar.includes('var(--entry-sheet-inner-radius)'));
});
