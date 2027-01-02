const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const css = fs.readFileSync('public/style.css', 'utf8');

test('narrow settings expose choice buttons when native selects are hidden', () => {
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)];
  const choices = rules.filter(([, selector, body]) =>
    selector.split(',').some(s => s.trim() === '.setting-choices') && /display\s*:/.test(body));
  assert.match(choices.at(-1)[2], /display:\s*block/);
  assert.match(css, /\.native-setting\s*\{\s*display:\s*none\s*!important/);
  assert.match(css, /#settings\s*\{[^}]*overflow-y:\s*auto/);
});

test('image viewer has explicit positioning and scrolling fallbacks', () => {
  const viewer = [...css.matchAll(/\.image-viewer\s*\{([^}]*)\}/g)].at(-1)[1];
  for (const edge of ['top', 'right', 'bottom', 'left']) assert.match(viewer, new RegExp(edge + ':\\s*0'));
  assert.match(viewer, /display:\s*block/);
  assert.match(viewer, /overflow:\s*auto/);
});
