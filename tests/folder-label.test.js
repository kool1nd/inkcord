const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

test('folder labels wrap inside icon-sized rounded buttons without hover tooltips', () => {
  const css = fs.readFileSync('public/style.css', 'utf8');
  const rule = css.match(/\.folder-name\s*\{([^}]+)\}/)[1];
  assert.match(rule, /max-width:\s*100%/);
  assert.match(rule, /overflow-wrap:\s*anywhere/);
  assert.match(rule, /white-space:\s*normal/);
  assert.match(rule, /-webkit-line-clamp:\s*4/);
  const button = css.match(/^\.server-strip \.folder-toggle\s*\{([^}]+)\}/m)[1];
  assert.match(button, /width:\s*56px/);
  assert.match(button, /height:\s*56px/);
  assert.match(button, /border-radius:\s*12px/);
  assert.doesNotMatch(fs.readFileSync('public/app.js', 'utf8'), /toggle\.title\s*=\s*item\.name/);
});
