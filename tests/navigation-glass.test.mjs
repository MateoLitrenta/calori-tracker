import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import postcss from 'postcss';

const readCSS = async file => postcss.parse(await readFile(new URL('../src/' + file, import.meta.url), 'utf8'));
const [styles, palette, home] = await Promise.all([
  readCSS('components/NavigationGlass.css'), readCSS('FitnessSystem.css'), readCSS('components/FitnessHome.css'),
]);
const surfaces = ['.bottom-nav-track', '.app-sidebar'];
const indicators = ['.bottom-nav-indicator', '.sidebar-nav-indicator'];
const root = parent => parent.type === 'root';
const query = (name, condition) => parent => parent.type === 'atrule' && parent.name === name && condition.test(parent.params);
const glassSupport = query('supports', /backdrop-filter.*color-mix/);
const contrastPreference = query('media', /prefers-contrast: more.*prefers-reduced-transparency: reduce/);
const forcedColors = query('media', /forced-colors: active/);
const selectionMaterial = query('supports', /background: color-mix/);

function value(css, selector, property, inScope = root) {
  let result;
  css.walkRules(rule => {
    if (rule.selectors.includes(selector) && inScope(rule.parent)) {
      rule.walkDecls(property, declaration => { result = declaration.value; });
    }
  });
  return result;
}

test('navigation material falls back to an opaque surface and keeps blur scoped to its two surfaces', () => {
  for (const surface of surfaces) {
    assert.equal(value(styles, surface, 'background'), 'var(--fit-surface)');
    assert.equal(value(styles, surface, 'backdrop-filter'), undefined);
    assert.match(value(styles, surface, 'background', glassSupport), /radial-gradient\([\s\S]*var\(--glass-nav-reflection-depth\)/);
    for (const property of ['backdrop-filter', '-webkit-backdrop-filter']) {
      assert.match(value(styles, surface, property, glassSupport), /^blur\(/);
      assert.equal(value(styles, surface, property, contrastPreference), 'none');
      assert.equal(value(styles, surface, property, forcedColors), 'none');
    }
    assert.equal(value(styles, surface, 'background', contrastPreference), 'var(--fit-surface)');
    assert.equal(value(styles, surface, 'background', forcedColors), 'Canvas');
  }
  styles.walkDecls(/^(?:-webkit-)?backdrop-filter$/, declaration => {
    if (declaration.value === 'none') return;
    assert.ok(declaration.parent.selectors.every(selector => surfaces.includes(selector)));
    assert.ok(glassSupport(declaration.parent.parent));
  });
});

test('navigation selection has a solid fallback and pairs system colors in forced-colors mode', () => {
  for (const indicator of indicators) {
    assert.equal(value(styles, indicator, 'background'), 'var(--fit-selection-fill)');
    assert.equal(value(styles, indicator, 'border'), '1px solid var(--fit-selection-edge)');
    assert.equal(value(styles, indicator, 'background', forcedColors), 'Highlight');
  }
  const current = ':is(.bottom-nav-item, .sidebar-nav-item)[aria-current="page"]';
  assert.equal(value(styles, current, 'color', forcedColors), 'HighlightText');
  assert.equal(value(styles, current + ':focus-visible', 'outline-color', forcedColors), 'HighlightText');
  assert.equal(value(styles, ':is(.bottom-nav-item, .sidebar-nav-item):focus-visible', 'outline-color', forcedColors), 'ButtonText');
});

test('dark navigation reuses the day gradient and its single border with an opaque accessibility fallback', () => {
  const nav = ':where(html.dark) :is(.bottom-nav-indicator, .sidebar-nav-indicator)';
  const day = '.fitness-home .home-week-indicator';
  for (const property of ['background', 'border-color']) {
    const datePaint = value(home, day, property, selectionMaterial);
    assert.ok(datePaint);
    assert.equal(value(styles, nav, property, selectionMaterial), datePaint);
  }
  assert.equal(value(styles, nav, 'box-shadow'), 'none');
  const fallback = ':where(html.dark .bottom-nav-track:not([data-glass-controlled], [data-dragging], [data-drag-release])) > .bottom-nav-indicator';
  assert.equal(value(styles, fallback, 'background-color', selectionMaterial), 'var(--fit-surface)');
  assert.equal(value(styles, nav, 'background', contrastPreference), 'var(--fit-selection-fill)');
  assert.equal(value(styles, nav, 'border-color', contrastPreference), 'var(--fit-selection-edge)');
});

const rgb = hex => {
  assert.match(hex, /^#[\da-f]{6}$/i);
  return hex.slice(1).match(/../g).map(channel => Number.parseInt(channel, 16) / 255);
};
const mix = (top, bottom, alpha) => top.map((value, index) => alpha * value + (1 - alpha) * bottom[index]);
function luminance(rgb) {
  const channels = rgb.map(value => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4);
  return .2126 * channels[0] + .7152 * channels[1] + .0722 * channels[2];
}
function contrast(a, b) {
  const [low, high] = [luminance(a), luminance(b)].sort((left, right) => left - right);
  return (high + .05) / (low + .05);
}
const percent = token => {
  assert.match(token, /^\d+(?:\.\d+)?%$/);
  return Number.parseFloat(token) / 100;
};
test('navigation tokens retain text, icon, focus and selection contrast across backdrop extremes', () => {
  for (const button of ['.bottom-nav-item', '.sidebar-nav-item']) {
    assert.equal(value(styles, button, 'color'), 'var(--fit-ink)');
  }
  assert.match(value(styles, ':is(.bottom-nav-item, .sidebar-nav-item):focus-visible', 'outline'), /var\(--fit-focus\)/);
  // With a fixed alpha scrim, black and white bound the luminance of any RGB
  // backdrop. The browser runner independently samples the rendered gradient.
  const backgroundExtremes = [[0, 0, 0], [1, 1, 1]];
  for (const theme of ['Claro', 'Oscuro']) {
    const token = (css, property) => (theme === 'Oscuro' ? value(css, 'html.dark', property) : undefined)
      ?? value(css, ':root', property);
    const color = property => {
      const raw = token(palette, property);
      const reference = raw.match(/^var\((--[\w-]+)\)$/);
      return reference ? color(reference[1]) : rgb(raw);
    };
    const ink = color('--fit-ink'), focus = color('--fit-focus');
    const surface = color('--fit-surface'), soft = color('--fit-soft');
    const selectedEdge = color('--fit-accent'), selected = color('--fit-selection-fill');
    assert.equal(token(palette, '--fit-selection-edge'), 'var(--fit-accent)');
    const selectedInk = color('--fit-selection-ink');
    assert.equal(value(styles, ':is(.bottom-nav-item, .sidebar-nav-item)[aria-current="page"]', 'color'), 'var(--fit-selection-ink)');
    const reflection = token(styles, '--glass-nav-reflection').match(/^rgb\(255 255 255 \/ ([.\d]+)\)$/)?.[1];
    assert.ok(reflection);

    for (const target of surfaces) {
      const opacity = percent((theme === 'Oscuro' && value(styles, 'html.dark ' + target, '--glass-nav-opacity'))
        || value(styles, target, '--glass-nav-opacity'));
      const glass = backgroundExtremes.map(backdrop => mix(surface, backdrop, opacity));
      const illuminated = glass.map(backdrop => mix([1, 1, 1], backdrop, Number(reflection)));
      for (const backdrop of [...glass, ...illuminated, surface]) {
        assert.ok(contrast(ink, backdrop) >= 4.5, theme + ' ' + target + ' label/icon');
        assert.ok(contrast(focus, backdrop) >= 3, theme + ' ' + target + ' focus');
        assert.ok(contrast(selectedEdge, backdrop) >= 3, theme + ' ' + target + ' active edge');
        if (target === '.app-sidebar') {
          for (const property of ['--fit-quiet', '--fit-accent']) {
            assert.ok(contrast(color(property), backdrop) >= 4.5, theme + ' sidebar ' + property);
          }
        }
      }
      assert.ok(contrast(selectedInk, selected) >= 4.5, theme + ' selected label/icon');
      if (theme === 'Oscuro') {
        const gradient = value(styles, ':root', '--calori-date-selection-background');
        const minimumOpacity = percent(/var\(--fit-orange\) (\d+%), transparent\)\)$/.exec(gradient)[1]);
        assert.ok(contrast(selectedInk, mix(selected, [0, 0, 0], minimumOpacity)) >= 4.5, target + ' date material ink');
      }
      assert.ok(contrast(selectedInk, selected) >= 3, theme + ' selected inset focus');
      assert.ok(contrast(ink, soft) >= 4.5, theme + ' hover label/icon');
      assert.ok(contrast(focus, soft) >= 3, theme + ' hover focus');
    }
  }
});
