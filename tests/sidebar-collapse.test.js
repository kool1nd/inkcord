const test = require('node:test');
const assert = require('node:assert/strict');
const { setup } = require('./ui-helpers');

function servers(ui) {
  ui.respond('/users/@me/guilds', [
    { id: '1', name: 'Alpha' },
    { id: '2', name: 'Beta' }
  ]);
  return ui.el('servers').children;
}

test('server toggle hides the server list and restores its state after reload', () => {
  const ui = setup();
  servers(ui);
  const toggle = ui.el('toggleServers');
  assert.equal(ui.el('servers').hidden, false);
  toggle.onclick();
  assert.equal(ui.el('servers').hidden, true);
  assert.equal(ui.el('rail').className, 'rail-is-collapsed');
  assert.equal(toggle['aria-expanded'], 'false');
  assert.equal(toggle['aria-label'], 'Expand servers');
  const reloaded = setup(ui.storage);
  assert.equal(reloaded.el('servers').hidden, true);
  reloaded.el('toggleServers').onclick();
  assert.equal(reloaded.el('servers').hidden, false);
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
