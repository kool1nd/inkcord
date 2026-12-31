const test = require('node:test');
const assert = require('node:assert/strict');
const { setup, find } = require('./ui-helpers');

const key = 'inkcord_last_room';
function start(saved) {
  return setup(saved ? { [key]: JSON.stringify(saved) } : {});
}
function button(root, label) {
  return find(root, item => item.textContent === label);
}
function me(ui) { ui.respond('/users/@me', { id: '1', username: 'Me' }); }
function guilds(ui) { ui.respond('/users/@me/guilds', [{ id: '2', name: 'Server' }]); }

test('restores a previously selected server channel after loading channels', () => {
  const ui = start({ user: '1', guild: '2', id: '3' });
  guilds(ui);
  me(ui);
  ui.respond('/guilds/2/channels', [{ id: '3', type: 0, name: 'general' }]);
  assert.equal(ui.el('chatTitle').textContent, '# general');
  assert.deepEqual(JSON.parse(ui.storage[key]), { id: '3', guild: '2', user: '1' });
  assert.ok(ui.requests.some(r => r.url.startsWith('/api/channels/3/messages')));
});

test('restores a DM and remembers subsequent selections', () => {
  const ui = start({ user: '1', guild: null, id: '4' });
  me(ui);
  ui.respond('/users/@me/channels', [
    { id: '4', type: 1, recipients: [{ id: '5', username: 'Alex' }] },
    { id: '6', type: 3, name: 'Group' }
  ]);
  assert.equal(ui.el('chatTitle').textContent, 'Alex');
  find(ui.el('directory'), item => item.textContent === 'Group').parentNode.onclick();
  assert.deepEqual(JSON.parse(ui.storage[key]), { id: '6', guild: null, user: '1' });
});

test('ignores another account or a missing channel', () => {
  const other = start({ user: '9', guild: '2', id: '3' });
  me(other); guilds(other);
  assert.equal(other.requests.some(r => r.url === '/api/guilds/2/channels'), false);
  const missing = start({ user: '1', guild: '2', id: '3' });
  me(missing); guilds(missing);
  missing.respond('/guilds/2/channels', [{ id: '7', type: 0, name: 'other' }]);
  assert.notEqual(missing.el('chatTitle').textContent, '# other');
});

test('does not override navigation while restoring', () => {
  const ui = start({ user: '1', guild: '2', id: '3' });
  me(ui); guilds(ui);
  ui.el('home').onclick();
  ui.respond('/guilds/2/channels', [{ id: '3', type: 0, name: 'general' }]);
  assert.notEqual(ui.el('chatTitle').textContent, '# general');
});
