const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { setup } = require('./ui-helpers');

test('server artwork uses the top bar color even when selected', () => {
  const ui = setup();
  ui.respond('/users/@me/guilds', [
    { id: '1', name: 'Artwork', icon: 'image' },
    { id: '2', name: 'Initial' }
  ]);
  const [artwork, initial] = ui.el('servers').children;
  assert.match(artwork.className, /has-image/);
  assert.match(initial.className, /no-image/);
  assert.equal(artwork.children[0].tag, 'img');
  const css = fs.readFileSync('public/style.css', 'utf8');
  assert.match(css, /#rail \.server\.has-image\s*\{[^}]*background:\s*var\(--rail-color\)/);
  assert.match(css, /#rail \.server\.has-image\s*\{[^}]*border-radius:\s*14px/);
  assert.match(css, /#rail \.server\.has-image img\s*\{[^}]*border-radius:\s*inherit/);
});
