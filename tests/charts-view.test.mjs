import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';

const stub = code => `data:text/javascript,${encodeURIComponent(code)}`;
globalThis.__chartsHarness = { profile: null, period: 'Semana' };
const imports = {
  react: stub(`import { useCallback, useEffect, useId, useMemo, useRef, useLayoutEffect, useSyncExternalStore } from ${JSON.stringify(import.meta.resolve('react'))};
    export const useState = initial => {
      const harness = globalThis.__chartsHarness;
      const value = typeof initial === 'function' ? initial() : initial;
      if (value && typeof value === 'object' && 'period' in value) return [{
        reference: value.reference,
        period: harness.period ?? value.period,
        bucket: harness.selectedBucket === undefined ? value.bucket : harness.selectedBucket,
      }, next => { harness.period = next.period; harness.selectedBucket = next.bucket; }];
      if (initial === null) return [null, () => {}];
      const field = initial === false ? 'plotOverflows' : 'period';
      return [harness[field] ?? initial, next => { harness[field] = typeof next === 'function' ? next(harness[field]) : next; }];
    };
    export { useCallback, useEffect, useId, useMemo, useRef, useLayoutEffect, useSyncExternalStore };`),
  '../lib/bottomNavDrag': new URL('../src/lib/bottomNavDrag.ts', import.meta.url).href,
  '../i18n/languageContext.ts': stub('export const useLanguage = () => ({ language: globalThis.__chartsHarness.language ?? "es" });'),
  '../hooks/useAppStore': stub(`export const useAppStore = () => ({
    activeProfile: globalThis.__chartsHarness.profile,
    user: { id: 'test-user' }, avatarRevision: 0, signOut() {}
  });`),
  './ThemeToggle': stub('export default () => null;'),
  './SignOutButton': stub('export default () => null;'),
  './UserAvatar': stub('export default () => null;'),
  './CaloriNavGlass': stub('export default () => null;'),
};

async function moduleURL(path) {
  const source = (await readFile(new URL(path, import.meta.url), 'utf8'))
    .replace(/import ['"][^'"]+\.css['"];?/g, '')
    .replace(/import\s+\{([^}]+)\}\s+from ['"]@phosphor-icons\/react['"];?/g, (_, names) =>
      names.split(',').map(name => name.trim()).filter(Boolean).map(name => `const ${name} = () => null;`).join('\n'));
  const code = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2023,
  } }).outputText.replace(/from ["']([^"']+)["']/g, (_, specifier) => {
    const localModule = /^\.\.\/(?:i18n|utils|lib)\//.test(specifier);
    const target = imports[specifier] || (localModule
      ? new URL(specifier.endsWith('.ts') ? specifier : specifier + '.ts', new URL(path, import.meta.url)).href
      : import.meta.resolve(specifier));
    return `from ${JSON.stringify(target)}`;
  });
  return `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`;
}
const loadModule = async path => import(await moduleURL(path));
imports['./SelectionIndicator'] = await moduleURL('../src/components/SelectionIndicator.tsx');
imports['./CaloriGlassLens'] = stub('export default () => null;');
imports['./CaloriGlassSelector'] = await moduleURL('../src/components/CaloriGlassSelector.tsx');
imports['./EntryFormShell'] = stub('export default ({children}) => children;');
imports['./HomeDatePicker'] = stub('export default () => null;');
imports['./ChartShortcuts'] = await moduleURL('../src/components/ChartShortcuts.tsx');
imports['./ChartNavigator'] = await moduleURL('../src/components/ChartNavigator.tsx');
imports['./WeightProgress'] = await moduleURL('../src/components/WeightProgress.tsx');
imports['./MealMacroTrend'] = await moduleURL('../src/components/MealMacroTrend.tsx');
const { default: CaloriGlassSelector } = await import(imports['./CaloriGlassSelector']);

const { default: ChartsView } = await loadModule('../src/components/ChartsView.tsx');
const { default: Sidebar } = await loadModule('../src/components/Sidebar.tsx');
const { default: BottomNav } = await loadModule('../src/components/BottomNav.tsx');

const NativeDate = Date;
const today = '2026-09-30';
const profile = { id: 'profile-a', user_id: 'test-user', name: 'Ana', age: 30,
  sex: 'Masculino', height: 180, weight: 80, goal: 'Mantenimiento', activity: 'Moderado', records: {} };
const meal = calories => ({ id: 'meal-a', name: 'Almuerzo', type: 'Almuerzo', calories });
const workout = calories => ({ id: 'workout-a', activity: 'Correr', duration: 30, calories, muscles: [] });
const record = (dateStr, options = {}) => ({ dateStr, date: new NativeDate(`${dateStr}T12:00:00`),
  meals: [], workouts: [], steps: 0, water: 0, ...options });

function render(records = {}, period = 'Semana', selectedBucket = null, referenceDay = today, language = 'es', selection) {
  globalThis.__chartsHarness = { profile: { ...profile, records }, language, ...(!selection && { period, selectedBucket }) };
  globalThis.Date = class extends NativeDate {
    constructor(...args) { super(...(args.length ? args : [`${referenceDay}T12:00:00`])); }
    static now() { return new NativeDate(`${referenceDay}T12:00:00`).getTime(); }
  };
  let tree;
  function Capture() { tree = ChartsView({ selection }); return tree; }
  try { return { html: renderToStaticMarkup(React.createElement(Capture)), tree }; }
  finally { globalThis.Date = NativeDate; }
}

function nodes(tree, predicate) {
  if (Array.isArray(tree)) return tree.flatMap(child => nodes(child, predicate));
  if (!React.isValidElement(tree)) return [];
  if (tree.type === CaloriGlassSelector) return nodes(CaloriGlassSelector(tree.props), predicate);
  return [...(predicate(tree) ? [tree] : []), ...nodes(tree.props.children, predicate)];
}

const html = element => renderToStaticMarkup(element);
const text = element => html(element).replace(/<[^>]+>/g, '');
const weeklyRecords = {
  '2026-09-28': record('2026-09-28', { meals: [meal(2000)], steps: 1000 }),
  '2026-09-29': record('2026-09-29', { workouts: [workout(300)] }),
  '2026-09-30': record('2026-09-30', { meals: [meal(2500)], steps: 3000, workouts: [workout(200)] }),
};
function kpis(tree) {
  const hero = nodes(tree, element => element.props.className === 'charts-summary-balance')[0];
  const metrics = nodes(tree, element => element.props.className === 'charts-summary-metrics')[0];
  return [
    { label: nodes(hero, element => element.type === 'h3')[0].props.children,
      value: nodes(hero, element => element.props.className?.split(' ').includes('charts-balance-value'))[0].props.children },
    ...nodes(metrics, element => element.type === 'div').map(element => ({
      label: nodes(element, child => child.type === 'dt')[0].props.children,
      value: nodes(element, child => child.type === 'dd')[0].props.children[0],
    })),
  ];
}

test('the reading order leads from the summary to the legend, interactive plot and selected detail', () => {
  const { tree, html: markup } = render(weeklyRecords, 'Semana', '2026-09-28');
  const sectionHeadings = nodes(tree, node => node.type === 'h2').map(node => node.props.children);
  assert.deepEqual(sectionHeadings, ['Resumen del período', 'Consumidas vs gasto', 'Actividad']);
  assert.match(markup, /Evolución de macronutrientes/);
  const energy = nodes(tree, node => node.props['aria-labelledby'] === 'charts-energy-heading')[0];
  const legend = nodes(energy, node => node.props.className === 'charts-legend')[0];
  assert.match(html(legend), /Consumidas/);
  assert.match(html(legend), /Gasto comparable/);
  assert.match(html(legend), /Gasto sin comidas/);
  assert.ok(markup.indexOf('class="charts-legend"') < markup.indexOf('class="charts-plot"'));
  assert.ok(markup.indexOf('class="charts-plot"') < markup.indexOf('id="charts-bucket-detail"'));
  const detail = nodes(energy, node => node.props.id === 'charts-bucket-detail')[0];
  assert.equal(nodes(detail, node => node.type === 'h3')[0].props.children, 'Lunes');
  assert.equal(nodes(render({}).tree, node => node.props.className === 'charts-legend').length, 0);
});

test('the visible calorie scale matches the plotted bars and exact amounts across periods', () => {
  for (const period of ['Semana', 'Mes', 'Año']) {
    const { tree } = render(weeklyRecords, period);
    const scale = nodes(tree, item => item.props.className === 'charts-scale')[0];
    const ticks = nodes(scale, item => item.type === 'span').map(
      item => Number(String(item.props.children).replaceAll('.', ''))
    );
    const [top] = ticks;
    assert.deepEqual(ticks, [top, top * .75, top * .5, top * .25, 0]);
    for (const bucket of nodes(tree, item => item.props.className === 'charts-bucket')) {
      const label = bucket.props['aria-label'];
      for (const [series, metric] of [['consumed', /Consumidas(?: promedio)?: ([\d.]+) kcal/],
        ['expenditure', /Gasto (?:estimado|comparable)(?: promedio)?: ([\d.]+) kcal/],
        ['activity', /Gasto sin comidas: ([\d.]+) kcal(?!\/día)/]]) {
        const bar = nodes(bucket, item => item.props.className === `charts-bar charts-bar-${series}`)[0];
        const amount = metric.exec(label)?.[1];
        assert.equal(Boolean(bar), amount !== undefined);
        if (bar) assert.equal(Math.round(parseFloat(bar.props.style.height) * top / 100), Number(amount.replaceAll('.', '')));
      }
    }
  }
});

test('visible KPIs share meal coverage in each period and broad expenditure is shown separately', () => {
  const records = { ...weeklyRecords,
    '2026-09-01': record('2026-09-01', { meals: [meal(1000)] }),
    '2026-08-31': record('2026-08-31', { meals: [meal(10000)] }),
    '2025-09-30': record('2025-09-30', { meals: [meal(20000)] }),
  };
  const week = render(records);
  assert.deepEqual(kpis(week.tree), [
    { label: 'Balance promedio', value: '+290' },
    { label: 'Consumidas', value: '2.250' },
    { label: 'Gasto comparable', value: '1.960' },
  ]);
  assert.match(text(week.tree), /Las tres medias usan 2 días con comidas/);
  assert.match(text(week.tree), /Gasto en todos los días con datos2\.000 kcal\/día · 3 días con datos energéticos/);
  assert.doesNotMatch(week.html, /Promedio Diario|Meta|TDEE/);

  const month = render(records, 'Mes');
  assert.deepEqual(kpis(month.tree), [
    { label: 'Balance promedio', value: '-67' },
    { label: 'Consumidas', value: '1.833' },
    { label: 'Gasto comparable', value: '1.900' },
  ]);
  assert.match(text(month.tree), /Gasto en todos los días con datos1\.945 kcal\/día · 4 días con datos energéticos/);
  assert.equal(nodes(month.tree, element => element.props.role === 'listitem').length, 5);
  assert.match(month.html, /Elegir mes · Septiembre (?:de )?2026/);

  const year = render(records, 'Año');
  assert.equal(nodes(year.tree, element => element.props.role === 'listitem').length, 12);
  assert.deepEqual(kpis(year.tree)[1], { label: 'Consumidas', value: '3.875' });
  assert.match(text(year.tree), /Las tres medias usan 4 días con comidas/);
  assert.match(text(year.tree), /Gasto en todos los días con datos1\.912 kcal\/día · 5 días con datos energéticos/);
});

test('the December example keeps the summary, grouped chart and detail on the same meal dates', () => {
  const records = {
    '2026-11-30': record('2026-11-30', { meals: [meal(2720)], workouts: [workout(1286)] }),
    '2026-12-01': record('2026-12-01', { meals: [meal(2380)], workouts: [workout(846)] }),
    '2026-12-02': record('2026-12-02', { workouts: [workout(6)] }),
    '2026-12-03': record('2026-12-03', { meals: [meal(9000)], workouts: [workout(1500)] }),
  };
  const referenceDay = '2026-12-02';
  for (const [period, values, sharedDays, broadValue, broadDays] of [
    ['Semana', ['-296', '2.550', '2.846'], '2 días', '2.493', '3 días'],
    ['Mes', ['-246', '2.380', '2.626'], '1 día', '2.206', '2 días'],
    ['Año', ['-296', '2.550', '2.846'], '2 días', '2.493', '3 días'],
  ]) {
    const { tree } = render(records, period, '2026-12-01', referenceDay);
    assert.deepEqual(kpis(tree).map(item => item.value), values);
    const coverage = nodes(tree, item => item.props.className === 'charts-summary-note')[0];
    assert.equal(text(coverage), `Las tres medias usan ${sharedDays} con comidas.`);
    const supplemental = nodes(tree, item => item.props.className === 'charts-summary-supplemental')[0];
    assert.equal(text(supplemental), `Gasto en todos los días con datos${broadValue} kcal/día · ${broadDays} con datos energéticos`);
    const selected = nodes(tree, item => item.props.className === 'charts-bucket' && item.props['aria-pressed'])[0];
    const unit = period === 'Semana' ? 'kcal' : 'kcal/día';
    assert.ok(selected.props['aria-label'].includes(`Gasto comparable: 2.626 ${unit}`));
    assert.match(html(selected), /charts-bar-expenditure/);
    const detail = nodes(tree, item => item.props.id === 'charts-bucket-detail')[0];
    assert.deepEqual(nodes(detail, item => item.type === 'dd').map(text), [`2.380 ${unit}`, `2.626 ${unit}`, `-246 ${unit}`]);
    assert.match(text(detail), /1 día con comidas/);
    const detailSupplemental = nodes(detail, item => item.props.className?.includes('charts-detail-supplemental'));
    if (period === 'Semana') assert.equal(detailSupplemental.length, 0);
    else assert.equal(text(detailSupplemental[0]), 'Gasto en todos los días con datos · 2.206 kcal/día · 2 días con datos energéticos');
  }
});

test('workout-only data show separate expenditure without inventing a comparable average', () => {
  const { tree, html: markup } = render({ '2026-09-29': weeklyRecords['2026-09-29'] });
  assert.deepEqual(kpis(tree), [
    { label: 'Balance promedio', value: 'Sin datos' },
    { label: 'Consumidas', value: 'Sin datos' },
    { label: 'Gasto comparable', value: 'Sin datos' },
  ]);
  const supplemental = nodes(tree, element => element.props.className === 'charts-summary-supplemental')[0];
  assert.match(text(supplemental), /Gasto en todos los días con datos2\.080 kcal\/día · 1 día con datos energéticos/);
  assert.match(markup, /Sin comidas registradas hasta hoy/);
  const hero = nodes(tree, element => element.props.className === 'charts-summary-balance')[0];
  assert.doesNotMatch(html(hero), /0 kcal|Mantenimiento|charts-balance-label/);
  const tuesday = nodes(tree, element => element.type === 'button' &&
    element.props['aria-label']?.startsWith('Martes, 29 sep 2026.'))[0];
  assert.ok(tuesday);
  assert.match(tuesday.props['aria-label'], /Consumidas: Sin comidas registradas/);
  assert.equal(tuesday.props['data-state'], 'activity-only');
  assert.match(tuesday.props['aria-label'], /Gasto sin comidas: 2\.080 kcal/);
  assert.match(tuesday.props['aria-label'], /Balance: Sin datos/);
  assert.match(html(tuesday), /charts-bar-activity/);
  assert.doesNotMatch(html(tuesday), /charts-bar-expenditure/);
  assert.doesNotMatch(html(tuesday), /charts-bar-consumed/);
  assert.doesNotMatch(markup, /Comparado con el período anterior/);
});

test('groups with activity and no meals have a selectable marker and separate expenditure in the detail', () => {
  const records = { '2026-09-29': weeklyRecords['2026-09-29'] };
  for (const [period, date] of [['Mes', '2026-09-29'], ['Año', '2026-09-01']]) {
    const { tree } = render(records, period, date);
    const group = nodes(tree, element => element.props.className === 'charts-bucket' && element.props['aria-pressed'])[0];
    assert.equal(group.props['data-state'], 'activity-only');
    assert.match(group.props['aria-label'], /Gasto comparable: Sin datos/);
    assert.match(group.props['aria-label'], /Sin balance comparable/);
    assert.match(html(group), /charts-bar-empty/);
    assert.doesNotMatch(html(group), /charts-bar-(consumed|expenditure|activity)"/);
    const detail = nodes(tree, element => element.props.id === 'charts-bucket-detail')[0];
    assert.deepEqual(nodes(detail, element => element.type === 'dd').map(text), ['Sin comidas registradas', 'Sin datos', 'Sin datos']);
    const supplemental = nodes(detail, element => element.props.className?.includes('charts-detail-supplemental'))[0];
    assert.match(text(supplemental), /2\.080 kcal\/día · 1 día con datos energéticos/);
  }
});

test('empty periods expose an honest accessible empty state without fake calorie values', () => {
  const { tree, html: markup } = render({ '2026-09-30': record('2026-09-30', { water: 500, weight: 80 }) });
  assert.deepEqual(kpis(tree).slice(0, 3).map(item => item.value), ['Sin datos', 'Sin datos', 'Sin datos']);
  assert.match(markup, /Hasta hoy no hay comidas, pasos ni ejercicio registrados en este período\./);
  assert.match(markup, /Registrá comidas y actividad para ver tu evolución\./);
  assert.equal(nodes(tree, element => element.props.role === 'status').length, 1);
  assert.equal(nodes(tree, element => element.props.role === 'listitem').length, 0);
  assert.doesNotMatch(markup, />0 kcal</);
});

test('only activation opens the detail while each focusable bar names its exact values', () => {
  const view = render(weeklyRecords);
  const initialDetail = nodes(view.tree, element => element.props.id === 'charts-bucket-detail')[0];
  assert.equal(initialDetail.props['data-selected'], false);
  assert.equal(nodes(initialDetail, element => element.type === 'dd').length, 0);
  assert.match(view.html, /Elegí un período del gráfico para ver su detalle/);
  const monday = nodes(view.tree, element => element.type === 'button' &&
    element.props['aria-label']?.startsWith('Lunes, 28 sep 2026.'))[0];
  assert.ok(monday);
  assert.equal(monday.props.onFocus, undefined);
  assert.equal(monday.props.onMouseEnter, undefined);
  assert.equal(typeof monday.props.onClick, 'function');
  assert.equal(monday.props.disabled, undefined);
  monday.props.onClick();
  const selected = render(weeklyRecords, 'Semana', globalThis.__chartsHarness.selectedBucket);
  const detail = nodes(selected.tree, element => element.props.id === 'charts-bucket-detail')[0];
  assert.ok(detail);
  assert.equal(detail.props.role, 'group');
  assert.equal(detail.props['data-selected'], true);
  assert.match(html(detail), /Consumidas<\/dt><dd>2\.000 kcal/);
  assert.match(html(detail), /Gasto comparable<\/dt><dd>1\.820 kcal/);
  assert.match(html(detail), /\+180 kcal/);
  assert.match(html(detail), /Superávit Leve/);
  const focused = nodes(selected.tree, element => element.type === 'button' &&
    element.props['aria-label']?.startsWith('Lunes, 28 sep 2026.'))[0];
  assert.equal(focused.props['aria-describedby'], detail.props.id);
  assert.equal(focused.props['aria-pressed'], true);

  const month = render(weeklyRecords, 'Mes', '2026-09-29');
  const monthDetail = nodes(month.tree, element => element.props.id === 'charts-bucket-detail')[0];
  assert.match(html(monthDetail), /Consumidas promedio/);
  assert.match(html(monthDetail), /Gasto comparable<\/dt><dd>2\.100 kcal\/día/);
  assert.match(html(monthDetail), /Balance promedio/);
  const supplemental = nodes(monthDetail, element => element.props.className?.includes('charts-detail-supplemental'))[0];
  assert.match(text(supplemental), /2\.090 kcal\/día · 2 días con datos energéticos/);
  const periodButton = nodes(month.tree, element => element.props.role === 'radio' && text(element) === 'Año')[0];
  periodButton.props.onClick();
  assert.equal(globalThis.__chartsHarness.period, 'Año');
  assert.equal(globalThis.__chartsHarness.selectedBucket, null);
  const year = render(weeklyRecords, globalThis.__chartsHarness.period);
  const selector = nodes(year.tree, element => element.props['aria-label'] === 'Período')[0];
  assert.equal(selector.props.role, 'radiogroup');
  const active = nodes(selector, element => element.props['aria-checked'] === true);
  assert.equal(active.length, 1);
  assert.equal(active[0].props.tabIndex, 0);
  assert.equal(text(active[0]), 'Año');
  assert.equal(nodes(active[0], element => 'data-glass-highlight' in element.props).length, 1);
  const energy = nodes(year.tree, element => element.props.className === 'charts-panel charts-energy')[0];
  assert.equal(energy.key, null);
  assert.equal(nodes(energy, element => element.props.className === 'charts-plot-scroll')[0].key, 'plot-Año-2026-01-01');
  const summary = nodes(year.tree, element => element.props.className === 'charts-panel charts-summary')[0];
  assert.equal(summary.key, null); // Keep native methodology disclosure mounted across periods.
  assert.equal(nodes(summary, element => element.type === 'details').length, 1);
  assert.equal(nodes(summary, element => element.props.className === 'charts-kpis')[0].key, 'summary-Año');
});

test('chart selection reveals detail without reserving its controls or reading space', () => {
  for (const period of ['Semana', 'Mes', 'Año']) {
    const initial = render(weeklyRecords, period);
    const strip = nodes(initial.tree, element => element.props.id === 'charts-bucket-detail')[0];
    assert.ok(strip);
    assert.equal(strip.props['data-selected'], false);
    assert.equal(strip.props.hidden, true);
    const slot = nodes(initial.tree, element => element.props.className === 'charts-detail-slot')[0];
    assert.ok(slot);
    assert.equal(nodes(slot, element => element.props.className === 'charts-detail-prompt')[0].props.hidden, false);
    assert.equal(nodes(strip, element => element.type === 'dd').length, 0);
    assert.equal(nodes(strip, element => element.type === 'button').length, 0);
    const bucket = nodes(initial.tree, element => element.type === 'button' && element.props.className === 'charts-bucket')[0];
    bucket.props.onClick();
    const selected = render(weeklyRecords, period, globalThis.__chartsHarness.selectedBucket);
    const selectedStrip = nodes(selected.tree, element => element.props.id === 'charts-bucket-detail')[0];
    assert.equal(selectedStrip.type, strip.type);
    assert.equal(selectedStrip.key, strip.key);
    assert.equal(selectedStrip.props['data-selected'], true);
    assert.equal(selectedStrip.props.hidden, false);
    assert.equal(nodes(selected.tree, element => element.props.className === 'charts-detail-prompt')[0].props.hidden, true);
    assert.equal(nodes(selectedStrip, element => element.type === 'dd').length, 3);
    assert.equal(nodes(selectedStrip, element => element.type === 'h3').length, 1);
    const activity = tree => nodes(tree, element => element.props['aria-labelledby'] === 'charts-activity-heading')[0];
    assert.equal(html(activity(selected.tree)), html(activity(initial.tree)));
    assert.deepEqual(kpis(selected.tree), kpis(initial.tree));
    const selectedClear = nodes(selectedStrip, element => element.props['aria-label'] === 'Quitar selección del gráfico')[0];
    selectedClear.props.onClick();
    assert.equal(globalThis.__chartsHarness.selectedBucket, null);
    const selectedBucket = nodes(selected.tree, element => element.type === 'button' && element.props.className === 'charts-bucket')[0];
    selectedBucket.props.onClick();
    const reopened = render(weeklyRecords, period, globalThis.__chartsHarness.selectedBucket);
    const energy = nodes(reopened.tree, element => element.props['aria-labelledby'] === 'charts-energy-heading')[0];
    let stopped = false;
    energy.props.onKeyDown({ key: 'Escape', stopPropagation() { stopped = true; } });
    assert.equal(globalThis.__chartsHarness.selectedBucket, null);
    assert.equal(stopped, true);
  }
});

test('chart detail keeps missing values honest in the compact strip', () => {
  const { tree } = render(weeklyRecords, 'Semana', '2026-09-29');
  const detail = nodes(tree, element => element.props.id === 'charts-bucket-detail')[0];
  assert.match(html(detail), /Sin comidas registradas/);
  const consumed = nodes(detail, element => element.type === 'dd')[0];
  assert.equal(consumed.props.children, 'Sin comidas registradas');
  assert.equal(consumed.props.title, 'Sin comidas registradas');
  assert.match(html(detail), /Gasto sin comidas<\/dt><dd>2\.080 kcal/);
  assert.match(html(detail), /Sin balance comparable/);
  assert.match(html(detail), /Sin datos/);
  assert.doesNotMatch(html(detail), />0 kcal</);
});

test('one summary surface places balance first, two secondary averages and coverage metadata', () => {
  const { tree } = render(weeklyRecords);
  const summaries = nodes(tree, element => element.props.className === 'charts-panel charts-summary');
  assert.equal(summaries.length, 1);
  const summary = summaries[0];
  assert.ok(summary);
  assert.deepEqual(kpis(summary).map(metric => metric.label), ['Balance promedio', 'Consumidas', 'Gasto comparable']);
  const body = nodes(summary, element => element.props.className === 'charts-summary-body')[0];
  assert.equal(body.props.children[0].props.className, 'charts-summary-balance');
  const coverage = nodes(summary, element => element.props.className === 'charts-summary-note')[0];
  assert.match(text(coverage), /Las tres medias usan 2 días con comidas/);
  assert.doesNotMatch(html(summary), /charts-kpi[ "-]|charts-registered/);
});

test('the three comparable averages share a coverage note and retain explicit daily units', () => {
  for (const period of ['Semana', 'Mes', 'Año']) {
    const { tree } = render(weeklyRecords, period);
    const hero = nodes(tree, element => element.props.className === 'charts-summary-balance')[0];
    const metrics = nodes(tree, element => element.props.className === 'charts-summary-metrics')[0];
    const [consumed, expenditure] = nodes(metrics, element => element.type === 'dd');
    assert.match(text(hero), /\+290kcal\/día/);
    assert.equal(text(consumed), '2.250kcal/día');
    assert.equal(text(expenditure), '1.960kcal/día');
    const coverage = nodes(tree, element => element.props.className === 'charts-summary-note')[0];
    assert.equal(text(coverage), 'Las tres medias usan 2 días con comidas.');
    assert.deepEqual(kpis(tree).map(item => item.value), ['+290', '2.250', '1.960']);
  }
  const empty = render({ '2026-09-30': record('2026-09-30', { water: 500 }) });
  assert.equal(nodes(empty.tree, element => element.props.className === 'charts-summary-supplemental').length, 0);
});

test('selected daily values and aggregated daily averages expose different units and selection-only copy', () => {
  for (const [period, selected, unit] of [
    ['Semana', '2026-09-28', 'kcal'],
    ['Mes', '2026-09-29', 'kcal/día'],
    ['Año', '2026-09-01', 'kcal/día'],
  ]) {
    const view = render(weeklyRecords, period, selected);
    const detail = nodes(view.tree, element => element.props.id === 'charts-bucket-detail')[0];
    for (const value of nodes(detail, element => element.type === 'dd')) assert.ok(value.props.children.endsWith(unit));
    const clear = nodes(detail, element => element.type === 'button')[0];
    assert.equal(clear.props['aria-label'], 'Quitar selección del gráfico');
    assert.equal(clear.props.title, 'Quitar selección');
    assert.match(html(clear), /Quitar selección/);
    assert.doesNotMatch(view.html, /Limpiar/);
    const plot = nodes(view.tree, element => element.props.role === 'list')[0];
    const guidance = nodes(view.tree, element => element.props.id === plot.props['aria-describedby'])[0];
    assert.match(html(guidance), /Elegí un período para ver el detalle/);
    clear.props.onClick();
    assert.equal(globalThis.__chartsHarness.selectedBucket, null);
  }
});

test('activity metrics and previous comparison stay visible only for real recorded periods', () => {
  const records = { ...weeklyRecords,
    '2026-09-21': record('2026-09-21', { meals: [meal(1800)] }),
    '2026-09-22': record('2026-09-22', { meals: [meal(1800)] }),
  };
  const { tree, html: markup } = render(records);
  const activity = nodes(tree, element => element.props['aria-labelledby'] === 'charts-activity-heading')[0];
  assert.match(html(activity).replace(/<[^>]+>/g, ''), /Pasos promedio/);
  assert.match(html(activity), />2\.000<\/p>/);
  assert.match(html(activity), /500 kcal/);
  assert.match(html(activity), /Entrenamientos registrados/);
  assert.match(html(activity), /Gasto en entrenamientos/);
  const activityValues = nodes(activity, element => element.props.className === 'charts-activity-value');
  assert.deepEqual(activityValues.map(element => element.props.children), ['2.000', '500 kcal', '2', '1 día']);
  assert.match(markup, /Comparado con el período anterior/);
  assert.doesNotMatch(markup, /Mejor|Peor/);
  const sparse = render({ ...weeklyRecords, '2026-09-21': records['2026-09-21'] });
  assert.doesNotMatch(sparse.html, /Comparado con el período anterior/);
});

for (const [period, intro, subtitle, count] of [
  ['Semana', 'Esta semana', 'Valores diarios.', 7],
  ['Mes', 'Este mes', 'Promedios diarios en grupos del mes.', 5],
  ['Año', 'Este año', 'Promedios diarios por mes.', 12],
]) {
  test(`${period} insight describes the actual average and keeps its chart buckets`, () => {
    const { tree, html: markup } = render(weeklyRecords, period);
    const insight = nodes(tree, element => element.props.className === 'charts-insight')[0];
    assert.equal(insight.props.children, `${intro} tu balance promedio fue de +290 kcal/día · Superávit Moderado.`);
    assert.equal(nodes(tree, element => element.props.role === 'listitem').length, count);
    assert.match(markup, /Consumidas vs gasto/);
    assert.ok(markup.includes(subtitle));
    assert.doesNotMatch(html(insight), /deberías|mejor|empeor|meta|ideal/i);
  });
}

for (const [calories, balance, label] of [
  [1279, '-501', 'Déficit Alto'],
  [1407, '-373', 'Déficit Moderado'],
  [1711, '-69', 'Déficit Leve'],
  [1780, '0', 'Mantenimiento'],
  [1865, '+85', 'Superávit Leve'],
  [2100, '+320', 'Superávit Moderado'],
  [2400, '+620', 'Superávit Alto'],
]) {
  test(`${label} hero and insight preserve signed balance semantics`, () => {
    const { tree } = render({ '2026-09-30': record('2026-09-30', { meals: [meal(calories)] }) });
    const hero = nodes(tree, element => element.props.className === 'charts-summary-balance')[0];
    assert.equal(kpis(tree)[0].value, balance);
    assert.equal(nodes(hero, element => element.props.className?.includes('fit-balance-text'))[0].props['data-balance-tone'], 'neutral');
    assert.equal(nodes(tree, element => element.props.className === 'charts-food-coverage').length, 1);
    assert.ok(html(hero).includes(label));
    const insight = nodes(tree, element => element.props.className === 'charts-insight')[0];
    assert.equal(insight.props.children, `Esta semana tu balance promedio fue de ${balance} kcal/día · ${label}.`);
  });
}

test('no meals yields an honest insight for water-only, steps-only and workout-only periods', () => {
  for (const records of [{ '2026-09-30': record('2026-09-30', { water: 300 }) }, { '2026-09-30': record('2026-09-30', { steps: 7000 }) },
    { '2026-09-30': record('2026-09-30', { workouts: [workout(300)] }) }]) {
    const { tree } = render(records);
    const insight = nodes(tree, element => element.props.className === 'charts-insight')[0];
    assert.equal(insight.props.children, 'Hasta hoy no hay comidas registradas en este período para calcular el balance.');
    assert.doesNotMatch(html(insight), /0 kcal|Mantenimiento|Déficit|Superávit/);
  }
});

test('comparison needs two meal days in both periods and future data never enter coverage', () => {
  const current = { '2026-09-30': weeklyRecords['2026-09-30'] };
  const previous = {
    '2026-09-21': record('2026-09-21', { meals: [meal(1800)] }),
    '2026-09-22': record('2026-09-22', { meals: [meal(1800)] }),
  };
  const records = { ...weeklyRecords, ...previous,
    '2026-10-01': record('2026-10-01', { meals: [meal(9999)], steps: 99999 }),
  };
  const complete = render(records);
  assert.match(complete.html, /Comparado con el período anterior/);
  const coverage = nodes(complete.tree, element => element.props.className === 'charts-summary-note')[0];
  assert.match(text(coverage), /Las tres medias usan 2 días con comidas/);
  const supplemental = nodes(complete.tree, element => element.props.className === 'charts-summary-supplemental')[0];
  assert.match(text(supplemental), /3 días con datos energéticos/);
  assert.equal(kpis(complete.tree)[0].value, '+290');
  assert.doesNotMatch(render({ ...current, ...previous }).html, /Comparado con el período anterior/);
  assert.doesNotMatch(render({ ...weeklyRecords, '2026-09-21': previous['2026-09-21'] }).html, /Comparado con el período anterior/);
});

test('desktop and mobile navigation use Datos and Coach while preserving destinations', () => {
  globalThis.__chartsHarness.profile = profile;
  for (const component of [Sidebar, BottomNav]) {
    const destinations = [];
    let tree;
    function Capture() {
      tree = component({ activeTab: 'chat', onTabChange(tab) { destinations.push(tab); }, onAuthOpen() {} });
      return tree;
    }
    renderToStaticMarkup(React.createElement(Capture));
    const coachButton = nodes(tree, element => element.type === 'button' &&
      renderToStaticMarkup(element).includes('Coach'))[0];
    assert.ok(coachButton);
    coachButton.props.onClick();
    const dataButton = nodes(tree, element => element.type === 'button' &&
      renderToStaticMarkup(element).includes('Datos'))[0];
    assert.ok(dataButton);
    dataButton.props.onClick();
    assert.deepEqual(destinations, ['chat', 'charts']);
    if (component === Sidebar) {
      assert.equal(coachButton.props['aria-current'], 'page');
      assert.equal(dataButton.props['aria-current'], undefined);
      assert.equal(nodes(tree, element => element.props.className === 'sidebar-nav-indicator')[0].props.value, 'chat');
      assert.match(renderToStaticMarkup(tree), /aria-hidden="true" class="navigation-indicator sidebar-nav-indicator"/);
    }
    assert.doesNotMatch(renderToStaticMarkup(tree), /Asistente|Gráficos/);
  }
});


test('the calculation disclosure explains the common coverage, separate broader metric, and partial records', () => {
  const summary = tree => nodes(tree, element => element.props.className === 'charts-panel charts-summary')[0];
  const note = tree => nodes(nodes(summary(tree), element => element.type === 'details')[0], element => element.props.className === 'charts-method-note')[0];
  const mixed = render(weeklyRecords);
  assert.match(text(note(mixed.tree)), /Consumidas, gasto comparable y balance usan los mismos días con comidas/);
  assert.match(text(note(mixed.tree)), /El balance promedia la diferencia diaria entre consumo y gasto estimado/);
  assert.match(text(note(mixed.tree)), /El redondeo puede producir pequeñas diferencias/);
  const disclosure = nodes(summary(mixed.tree), element => element.type === 'details')[0];
  assert.match(text(disclosure), /gasto de todos los días con datos incluye además los días con actividad sin comidas/);
  assert.match(text(disclosure), /Se excluyen las fechas futuras/);
  assert.match(text(disclosure), /Los registros pueden ser parciales, especialmente durante el día de hoy/);
  const withMeals = render({ '2026-09-28': weeklyRecords['2026-09-28'], '2026-09-30': weeklyRecords['2026-09-30'] });
  assert.match(text(nodes(summary(withMeals.tree), el => el.props.className === 'charts-summary-note')[0]), /Las tres medias usan 2 días con comidas/);
  assert.equal(nodes(summary(withMeals.tree), el => el.props.className === 'charts-summary-supplemental').length, 0);
  assert.equal(text(note(withMeals.tree)), text(note(mixed.tree)));
  const activity = render({ '2026-09-29': weeklyRecords['2026-09-29'] });
  assert.match(text(summary(activity.tree)), /Sin comidas registradas hasta hoy/);
  assert.equal(text(note(activity.tree)), text(note(mixed.tree)));
  assert.doesNotMatch(text(note(render({}).tree)), /0 kcal/);
});

test('monthly labels identify the exact statistical groups including the clipped last interval', () => {
  const view = render(weeklyRecords, 'Mes');
  const labels = nodes(view.tree, element => element.props.className === 'charts-bucket-label');
  assert.deepEqual(labels.map(element => element.props.children), ['1–7 sep','8–14 sep','15–21 sep','22–28 sep','29–30 sep']);
  assert.doesNotMatch(view.html, /Sem [1-5]|Promedios diarios por semana/);
  const last = nodes(view.tree, element => element.props.className === 'charts-bucket').at(-1);
  assert.match(last.props['aria-label'], /29 sep 2026 – 30 sep 2026/);
  last.props.onClick();
  const selected = render(weeklyRecords, 'Mes', globalThis.__chartsHarness.selectedBucket);
  const detail = nodes(selected.tree, element => element.props.id === 'charts-bucket-detail')[0];
  assert.equal(nodes(detail, element => element.type === 'h3')[0].props.children, '29 sep 2026 – 30 sep 2026');
});

test('the annual overview names late-year activity and keeps access to all twelve months', () => {
  const records = Object.fromEntries(['08','09','10','11'].map(month => {
    const date = '2026-' + month + '-01';
    return [date,record(date,{meals:[meal(1800)]})];
  }));
  const view = render(records, 'Año', null, '2026-11-17');
  assert.equal(nodes(view.tree, element => element.props.role === 'listitem').length, 12);
  assert.match(view.html, /Con datos de energía · ago, sep, oct, nov/);
  assert.equal(nodes(view.tree, element => element.props['data-has-energy'] === true).length, 4);
  assert.ok(nodes(view.tree, element => element.props['aria-label'] === 'Ver meses anteriores')[0]);
  assert.ok(nodes(view.tree, element => element.props['aria-label'] === 'Ver meses siguientes')[0]);
  assert.doesNotMatch(render({}, 'Año', null, '2026-11-17').html, /Con datos de energía ·|12 meses ·/);
});

test('zero consumption gets a visible marker while absent consumption stays absent', () => {
  const view = render({ '2026-09-28':record('2026-09-28',{meals:[meal(0)]}), '2026-09-29':weeklyRecords['2026-09-29'] });
  const buckets = nodes(view.tree, element => element.props.className === 'charts-bucket');
  const zero = nodes(buckets[0], element => element.props['data-zero'] === true);
  assert.equal(zero.length, 1);
  assert.equal(zero[0].props.style.height, '0%');
  assert.equal(zero[0].props.children.props.children, '0');
  assert.equal(buckets[0].props['data-state'], 'recorded');
  assert.match(buckets[0].props['aria-label'], /Consumidas: 0 kcal/);
  assert.equal(nodes(buckets[1], element => element.props['data-zero'] === true).length, 0);
  assert.equal(nodes(buckets[1], element => element.props.className === 'charts-bar charts-bar-consumed').length, 0);
  assert.match(buckets[1].props['aria-label'], /Sin comidas registradas/);
});

test('comparison discloses current cutoff, equivalent previous interval and each actual coverage', () => {
  const records = {
    '2026-01-01':record('2026-01-01',{meals:[meal(2000)]}),
    '2026-01-02':record('2026-01-02',{meals:[meal(2000)]}),
    '2026-01-03':record('2026-01-03',{steps:1000}),
    '2025-12-01':record('2025-12-01',{meals:[meal(1800)]}),
    '2025-12-02':record('2025-12-02',{meals:[meal(1800)]}),
    '2025-12-31':record('2025-12-31',{meals:[meal(9999)]}),
  };
  const view = render(records, 'Mes', null, '2026-01-03');
  const section = nodes(view.tree, element => element.props.className === 'charts-panel charts-comparison')[0];
  const periods = nodes(section, element => element.props.className === 'charts-comparison-periods')[0];
  const current = periods.props.children[0], previous = periods.props.children[1];
  assert.match(html(current), /1 ene 2026 – 3 ene 2026/);
  assert.match(html(current), /2 de 3 días comparables/);
  assert.match(html(previous), /1 dic 2025 – 3 dic 2025/);
  assert.match(html(previous), /2 de 3 días comparables/);
  assert.doesNotMatch(html(periods), /días con gasto estimado/);
  assert.deepEqual(nodes(section, element => element.type === 'td').map(text), ['2.000','1.800','+200','1.780','1.780','0','+220','+20','+200']);
  assert.match(html(section), /Gasto comparable/);
  assert.match(html(section), /Actual menos anterior/);
  assert.match(html(section), /Hoy aún está en curso/);
  assert.match(html(section), /Se compara el tramo equivalente/);
  assert.match(html(section), /Cada promedio usa días comparables/);
  assert.doesNotMatch(html(section), /mejor|peor/i);
});

test('future, empty, and recorded days stay distinct in the weekly detail', () => {
  const records = { '2026-09-28': weeklyRecords['2026-09-28'], '2026-10-02': record('2026-10-02', { steps: 567 }) };
  for (const [day, label] of [['2026-10-01', 'Fecha futura'], ['2026-09-29', 'Sin registros']]) {
    const { tree, html: screen } = render(records, 'Semana', day);
    const detail = html(nodes(tree, e => e.props.id === 'charts-bucket-detail')[0]);
    const active = nodes(tree, e => e.type === 'button' && e.props.className === 'charts-bucket' && e.props['aria-pressed'])[0];
    assert.equal(active.props['data-state'], label === 'Fecha futura' ? 'future' : 'missing');
    assert.ok(detail.includes(label));
    assert.doesNotMatch(detail, /Sin comidas|0 kcal/);
    assert.match(screen, /567 pasos/);
    assert.match(text(tree), /Las tres medias usan 1 día con comidas/);
  }
});

test('a future-only week shows the dated meal separately and explains the cutoff for all averages', () => {
  const date = '2026-11-25';
  const view = render({ [date]: record(date, { meals: [meal(500)] }) }, 'Semana', null, '2026-11-24');
  assert.match(view.html, /23 nov – 29 nov 2026/);
  assert.deepEqual(kpis(view.tree).map(item => item.value), ['Sin datos', 'Sin datos', 'Sin datos']);
  const energy = nodes(view.tree, el => el.props['aria-labelledby'] === 'charts-energy-heading')[0];
  const status = nodes(energy, el => el.props.role === 'status')[0];
  const future = nodes(energy, el => el.type === 'p' && html(el).includes('500 kcal'))[0];
  assert.match(html(future), /Fecha futura · 25 nov 2026 · Almuerzo \(500 kcal\)/);
  assert.ok(html(energy).indexOf(html(status)) < html(energy).indexOf(html(future)));
  assert.match(html(status), /Hasta hoy no hay comidas, pasos ni ejercicio registrados en este período/);
  const summary = nodes(view.tree, el => el.props.className === 'charts-panel charts-summary')[0];
  assert.match(html(summary), /Sin comidas registradas hasta hoy/);
  assert.equal(nodes(summary, el => el.props.className === 'charts-summary-supplemental').length, 0);
});

test('English Insights localizes controls, details, date ranges, coverage, and comparison values', () => {
  const previous = {
    '2026-09-21': record('2026-09-21', { meals: [meal(1800)] }),
    '2026-09-22': record('2026-09-22', { meals: [meal(1800)] }),
  };
  const records = { ...weeklyRecords, ...previous,
    '2026-10-01': record('2026-10-01', { meals: [{ ...meal(1250), name: 'Milanesa casera' }], steps: 1, water: 250, weight: 80.5 }),
  };
  const { tree, html: markup } = render(records, 'Semana', '2026-09-29', today, 'en');
  const find = (className, root = tree) => nodes(root, element => element.props.className === className)[0];
  assert.match(markup, /<h1 class="screen-title">Insights<\/h1>/);
  assert.match(markup, /Sep 28 – Oct 4, 2026/);
  const control = nodes(tree, element => element.props['aria-label'] === 'Period')[0];
  assert.deepEqual(nodes(control, element => element.type === 'button').map(text), ['Week', 'Month', 'Year']);
  assert.deepEqual(kpis(tree), [
    { label: 'Average balance', value: '+290' },
    { label: 'Intake', value: '2,250' },
    { label: 'Comparable expenditure', value: '1,960' },
  ]);
  assert.match(text(find('charts-summary-note')), /All three averages use 2 days with meals/);
  assert.match(text(find('charts-summary-supplemental')), /3 days with energy data/);
  assert.match(text(find('charts-method-note')), /same days with logged meals/);
  assert.match(text(find('charts-axis-caption')), /Balance below each period · kcal/);

  const bucket = nodes(tree, element => element.props['aria-pressed'] && element.props.className === 'charts-bucket')[0];
  assert.equal(bucket.props['data-state'], 'activity-only');
  assert.equal(bucket.props.title, bucket.props['aria-label']);
  assert.match(bucket.props.title, /^Tuesday, Sep 29, 2026\. Intake: No meals logged\. Expenditure without meals: 2,080 kcal\. Balance: No data\. No comparable balance\.$/);
  const detail = find('charts-detail');
  assert.equal(detail.props['aria-label'], 'Chart details');
  assert.equal(find('charts-detail-clear', detail).props['aria-label'], 'Clear chart selection');
  assert.match(text(detail), /Daily balance/);
  assert.match(text(detail), /No comparable balance0 days with meals1 day with activity and no meals/);

  const comparison = find('charts-panel charts-comparison');
  assert.match(text(comparison), /Current · Sep 28, 2026 – Sep 30, 2026/);
  assert.match(text(comparison), /Previous · Sep 21, 2026 – Sep 23, 2026/);
  assert.deepEqual(nodes(comparison, element => element.type === 'td').map(text), ['2,250','1,800','+450','1,960','1,780','+180','+290','+20','+270']);
  assert.match(markup, /Future date · Oct 1, 2026 · Milanesa casera \(1,250 kcal\) · 1 step · 250 ml of water · 80\.5 kg/);
  assert.doesNotMatch(markup, /Consumidas|Período|Pasos promedio/);
});

test('translated weeks, clipped groups and months preserve selections and exact bar percentages', () => {
  for (const [period, date, labels] of [
    ['Semana', '2026-09-30', ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']],
    ['Mes', '2026-09-29', ['Sep 1–7', 'Sep 8–14', 'Sep 15–21', 'Sep 22–28', 'Sep 29–30']],
    ['Año', '2026-09-01', ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']],
  ]) {
    const { tree: es } = render(weeklyRecords, period, date);
    const { tree: en } = render(weeklyRecords, period, date, today, 'en');
    const buckets = tree => nodes(tree, element => element.props.className === 'charts-bucket').map(element => ({
      active: element.props['aria-pressed'], state: element.props['data-state'],
      bars: nodes(element, child => child.props.style?.height).map(child => child.props.style.height),
    }));
    assert.deepEqual(buckets(en), buckets(es));
    assert.equal(buckets(en).filter(bucket => bucket.active).length, 1);
    assert.deepEqual(nodes(en, element => element.props.className === 'charts-bucket-label').map(text), labels);
    const scale = tree => nodes(nodes(tree, element => element.props.className === 'charts-scale')[0], element => element.type === 'span').map(text);
    assert.deepEqual(scale(en).map(label => Number(label.replaceAll(',', ''))),
      scale(es).map(label => Number(label.replaceAll('.', ''))));
    if (period === 'Año') {
      assert.match(text(en), /With energy data · Sep/);
      assert.ok(nodes(en, element => element.props['aria-label'] === 'View previous months')[0]);
      assert.ok(nodes(en, element => element.props['aria-label'] === 'View next months')[0]);
    }
  }
});

test('opening Insights again restores the saved period and bucket in the new language', () => {
  let saved;
  const selection = { read: () => saved, save: value => { saved = value; } };
  const open = language => render(weeklyRecords, undefined, undefined, today, language, selection).tree;
  const findBucket = tree => nodes(tree, item => item.props.className === 'charts-bucket').at(-1);
  const initial = open('es');
  nodes(initial, item => item.type === 'button' && text(item) === 'Mes')[0].props.onClick();
  findBucket(open('es')).props.onClick();
  assert.deepEqual(saved, { period: 'Mes', bucket: '2026-09-29' });

  const reopened = open('en');
  assert.equal(nodes(reopened, item => item.props.className === 'charts-plot')[0].props['data-period'], 'Mes');
  assert.equal(findBucket(reopened).props['aria-pressed'], true);
  assert.match(findBucket(reopened).props.title, /^Sep 29, 2026 – Sep 30, 2026\./);
  nodes(reopened, item => item.props.className === 'charts-detail-clear')[0].props.onClick();
  assert.deepEqual(saved, { period: 'Mes', bucket: null });
  assert.equal(findBucket(open('en')).props['aria-pressed'], false);
});

test('macro plot reveals selection on mount and resize, respects manual pan and handles empty periods', async t => {
  const { JSDOM } = await import('jsdom');
  const { createRoot } = await import('react-dom/client');
  const { summarizeMealMacroDays } = await import('../src/lib/mealMacros.ts');
  const { default: Trend } = await import(imports['./MealMacroTrend']);
  const dom = new JSDOM('<main></main>');
  const { window } = dom;
  let resize;
  let width = 260;
  let disconnected = false;
  class Observer {
    constructor(callback) { resize = callback; }
    observe() {}
    disconnect() { disconnected = true; }
  }
  Object.assign(globalThis, { window, document: window.document, ResizeObserver: Observer, IS_REACT_ACT_ENVIRONMENT: true });
  const host = window.document.querySelector('main');
  const root = createRoot(host);
  t.after(() => {
    React.act(() => root.unmount());
    window.close();
    for (const key of ['window', 'document', 'ResizeObserver', 'IS_REACT_ACT_ENVIRONMENT']) delete globalThis[key];
  });
  Object.defineProperty(window.HTMLElement.prototype, 'clientWidth', { get: () => width });
  window.HTMLElement.prototype.getBoundingClientRect = function () {
    const left = this.matches('button') ? 550 - host.querySelector('.macro-trend-scroll').scrollLeft : 0;
    return { left, right: left + 40 };
  };
  const show = meals => React.act(() => root.render(React.createElement(Trend, {
    today: '2026-12-31', language: 'es', period: 'Año',
    buckets: ['01', '12'].map(month => ({ start: '2026-' + month + '-01', title: month === '12' ? 'Diciembre' : 'Enero',
      macros: summarizeMealMacroDays([month === '12' ? meals : []]) })),
  })));
  globalThis.__chartsHarness = {};
  show([{ proteinG: 10 }]);
  const viewport = host.querySelector('.macro-trend-scroll');
  assert.equal(viewport.scrollLeft, 330);
  assert.match(host.querySelector('.macro-trend-detail h3').textContent, /diciembre/i);
  viewport.scrollLeft = 15;
  resize();
  assert.equal(viewport.scrollLeft, 15);
  width = 200;
  resize();
  assert.equal(viewport.scrollLeft, 390);
  show([]);
  assert.equal(host.querySelector('.macro-trend-scroll'), null);
  assert.equal(disconnected, true);
});

test('chart selection adjusts only clipped edges relative to the viewport, including after rotation', async () => {
  const { revealChartBar } = await import('../src/utils/revealChartBar.ts');
  const plot = { scrollLeft: 340, clientLeft: 1, clientWidth: 284, getBoundingClientRect: () => ({ left: 72 }) };
  const bar = { getBoundingClientRect: () => ({ left: 645 - plot.scrollLeft, right: 697 - plot.scrollLeft }) };
  revealChartBar(plot, bar);
  assert.equal(plot.scrollLeft, 340);
  plot.clientWidth = 214;
  revealChartBar(plot, bar);
  assert.equal(plot.scrollLeft, 410);
  revealChartBar(plot, bar);
  assert.equal(plot.scrollLeft, 410);
  plot.clientWidth = 700;
  revealChartBar(plot, { getBoundingClientRect: () => ({ left: 61.5, right: 113.5 }) });
  assert.equal(plot.scrollLeft, 398);
});

test('empty current week skips technical rows, offers a dated jump and restores that reference', () => {
  let value;
  const selection = { read: () => value, save: next => { value = next; } };
  const open = records => render(records, undefined, null, today, 'es', selection);
  const rows = { [today]: record(today), '2026-08-18': record('2026-08-18', { weight: 72 }) };
  const current = open(rows);
  assert.match(current.html, /Esta semana todavía no tenés registros/);
  assert.doesNotMatch(current.html, /charts-summary-balance/);
  const jump = nodes(current.tree, node => node.type === 'button' && text(node).includes('Ver último registro'))[0];
  assert.match(text(jump), /18 ago 2026/);
  jump.props.onClick();
  assert.deepEqual(value, { period: 'Semana', bucket: null, reference: '2026-08-18' });
  const past = open(rows);
  assert.match(past.html, /17 ago – 23 ago 2026/);
  assert.match(past.html, /Peso · 72\skg/);
  assert.doesNotMatch(past.html, /charts-observations/);
  assert.ok(past.html.indexOf('weight-progress') > past.html.indexOf('charts-summary-balance'));
  value.reference = '2026-08-26';
  assert.match(open(rows).html, /No hay registros para este período/);
});

test('empty states separate a new owner from a week with recent records', () => {
  assert.match(render({}).html, /Cuando registres tus comidas y actividad/);
  assert.match(render({ '2026-09-27': record('2026-09-27', { steps: 1 }) }).html, /Ver semana anterior/);
  assert.match(render({}, 'Semana', null, today, 'en').html, /Log meals and activity/);
});

test('Annual weight plot has monthly slots, unchanged KPIs and a daily drill-down', () => {
  const records = {
    '2026-01-05': record('2026-01-05',{weight:65}),
    '2026-01-25': record('2026-01-25',{weight:70}),
    '2026-03-04': record('2026-03-04',{weight:72}),
    '2026-03-05': record('2026-03-05',{weight:74}),
  };
  const page = render(records,'Año',null,'2026-03-06').html;
  assert.match(page,/aria-valuemax="3"/);
  assert.match(page,/Media mensual · 73/);
  assert.match(page,/74 kg/);
  assert.match(page,/2 mediciones/);
  assert.match(page,/Ver marzo/);
  assert.match(page,/Poca cobertura/);
  assert.match(page,/En curso/);
  assert.match(page,/data-empty="true"/);
  assert.doesNotMatch(page,/data-line="mean"/);
  const en = render(records,'Año',null,'2026-03-06','en').html;
  assert.match(en,/View March/);
  assert.match(en,/2 measurements/);
  assert.match(en,/In progress/);
});

test('Coverage is shared only for matching records, rounding help is disclosed in both languages',()=>{
  const records = {};
  for (const day of ['2026-09-21','2026-09-22','2026-09-28','2026-09-29']) {
    records[day]=record(day,{meals:[{...meal(1900),proteinG:0,carbsG:80,fatG:4}]});
  }
  const page = render(records,'Semana',null,'2026-09-30').html;
  assert.equal(page.match(/class="charts-secondary macro-common"/g)?.length,1);
  assert.match(page,/Cómo se calcula la comparación/);
  assert.match(page,/1 kcal respecto/);
  assert.match(render(records,'Semana',null,'2026-09-30','en').html,/differ by 1 kcal/);
  records['2026-09-29'].meals = [{...meal(100),proteinG:0},{...meal(150),carbsG:2,fatG:0}];
  const mixed = render(records,'Semana',null,'2026-09-30').html;
  assert.equal(mixed.match(/class="meal-macro-coverage"/g)?.length,3);
  assert.doesNotMatch(mixed,/macro-common/);
});
