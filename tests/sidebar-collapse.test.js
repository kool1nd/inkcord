const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { setup } = require('./ui-helpers');

function servers(ui) {
  ui.respond('/users/@me/guilds', [
    { id: '1', name: 'Alpha' },
    { id: '2', name: 'Beta' }
  ]);
  return ui.el('servers').children;
}

test('servers stay visible even with an old collapsed preference', () => {
  const ui = setup({ inkcord_sidebar_collapsed: JSON.stringify({ servers: true, channels: {} }) });
  assert.equal(servers(ui).length, 2);
  assert.notEqual(ui.el('servers').hidden, true);
  assert.doesNotMatch(fs.readFileSync('public/index.html', 'utf8'), /toggleServers/);
});

test('channel collapse is per server and leaves direct messages visible', () => {
  const ui = setup();
  const buttons = servers(ui);
  buttons[0].onclick();
  const toggle = ui.el('toggleChannels');
  assert.equal(toggle['aria-label'], 'Collapse channels');
  toggle.onclick();
  assert.equal(ui.el('sidebar').className, 'sidebar-is-collapsed');
  ui.respond('/guilds/1/channels', [{ id: '10', name: 'general', type: 0 }]);
  assert.equal(ui.el('directory').hidden, true);
  assert.equal(toggle['aria-expanded'], 'false');
  buttons[1].onclick();
  assert.equal(ui.el('sidebar').className, '');
  ui.respond('/guilds/2/channels', [{ id: '20', name: 'chat', type: 0 }]);
  assert.equal(ui.el('directory').hidden, false);
  buttons[0].onclick();
  assert.equal(ui.el('directory').hidden, true);
  toggle.onclick();
  assert.equal(ui.el('directory').hidden, false);
  toggle.onclick();
  ui.el('home').onclick();
  assert.equal(toggle['aria-label'], 'Collapse direct messages');
  assert.equal(ui.el('directory').hidden, false);
  toggle.onclick();
  assert.equal(ui.el('directory').hidden, true);
  assert.equal(toggle['aria-expanded'], 'false');
  buttons[1].onclick();
  assert.equal(ui.el('directory').hidden, false);
  ui.el('home').onclick();
  assert.equal(ui.el('directory').hidden, true);
  toggle.onclick();
  assert.equal(ui.el('directory').hidden, false);
});
