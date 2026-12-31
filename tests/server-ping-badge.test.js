const test = require('node:test');
const assert = require('node:assert/strict');
const { setup, find } = require('./ui-helpers');

function badge(element) {
  return find(element, item => item.className === 'ping-badge');
}

test('shows direct ping counts on servers and their folder, including when collapsed', () => {
  const ui = setup();
  ui.respond('/users/@me/settings', {
    guild_folders: [{ id: 42, name: 'Games', guild_ids: ['1', '2', '3'] }]
  });
  ui.respond('/users/@me/guilds', [
    { id: '1', name: 'Alpha', mention_count: 2 },
    { id: '2', name: 'Beta', mention_count: 3 },
    { id: '3', name: 'Gamma', mention_count: 0 },
    { id: '4', name: 'Delta', mention_count: 7 }
  ]);
  const rail = ui.el('servers');
  const toggle = rail.children[0].children[0];
  assert.equal(badge(toggle).textContent, '5');
  assert.equal(badge(rail.children[1]).textContent, '7');
  toggle.onclick();
  const servers = rail.children[0].children[1].children;
  assert.equal(badge(servers[0]).textContent, '2');
  assert.equal(badge(servers[1]).textContent, '3');
  assert.equal(badge(servers[2]), undefined);
  assert.equal(badge(rail.children[0].children[0]).textContent, '5');
});

test('omits badges for missing or invalid counts', () => {
  const ui = setup();
  ui.respond('/users/@me/settings', {
    guild_folders: [{ id: 42, guild_ids: ['1', '2'] }]
  });
  ui.respond('/users/@me/guilds', [
    { id: '1', name: 'Alpha' }, { id: '2', name: 'Beta', mention_count: -1 }
  ]);
  assert.equal(badge(ui.el('servers').children[0]), undefined);
});
