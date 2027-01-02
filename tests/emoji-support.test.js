const test = require('node:test');
const assert = require('node:assert/strict');
const { setup, find } = require('./ui-helpers');

function server(nitro) {
  const ui = setup({ inkcord_last_room: JSON.stringify({ user: '1', guild: '2', id: '3' }) });
  ui.respond('/users/@me', { id: '1', username: 'Me', premium_type: nitro ? 2 : 0 });
  ui.respond('/users/@me/guilds', [{ id: '2', name: 'Alpha' }, { id: '4', name: 'Beta' }]);
  ui.respond('/guilds/2/channels', [{ id: '3', type: 0, name: 'general' }]);
  ui.respond('/channels/3/messages?limit=25', [{ id: '5', channel_id: '3', type: 0,
    author: { id: '9', username: 'Other' }, content: 'Hello' }]);
  return ui;
}
function openPicker(ui) {
  ui.el('composePicker').hidden = true;
  ui.el('composeEmoji').onclick();
  const panel = ui.el('composePicker');
  return { search: find(panel, n => n.tag === 'input'), grid: find(panel, n => n.className === 'emoji-grid') };
}

test('emoji categories use side navigation buttons', () => {
  const ui = server(false);
  const { grid } = openPicker(ui);
  const panel = ui.el('composePicker');
  const categories = find(panel, n => n.className === 'emoji-categories');
  assert.ok(categories.children.every(n => n.tag === 'button'));
  categories.children.find(n => n.textContent === 'Food & Drink').onclick();
  assert.equal(grid.children[0].title, 'grapes');
});
test('non-Nitro accounts see only the current server emotes and can insert one', () => {
  const ui = server(false);
  const { search, grid } = openPicker(ui);
  assert.ok(!ui.requests.some(r => r.url === '/api/guilds/4/emojis'));
  ui.respond('/guilds/2/emojis', [{ id: '8', name: 'wave', animated: true }]);
  search.value = 'wave'; search.oninput();
  const button = grid.children.find(b => b.title === 'wave');
  assert.ok(button);
  ui.el('message').value = 'Hi ';
  ui.el('message').selectionStart = ui.el('message').selectionEnd = 3;
  button.onclick();
  assert.equal(ui.el('message').value, 'Hi <a:wave:8>');
  assert.equal(ui.el('composePicker').hidden, true);
});
test('Nitro accounts can react with another server emote', () => {
  const ui = server(true);
  find(ui.el('feed'), n => n.className === 'message-menu-trigger').onclick();
  find(ui.el('feed'), n => n.textContent === 'React').onclick();
  ui.respond('/guilds/2/emojis', [{ id: '8', name: 'wave' }]);
  ui.respond('/guilds/4/emojis', [{ id: '9', name: 'dance', animated: true }]);
  const grid = find(ui.el('feed'), n => n.className === 'emoji-grid');
  grid.children.find(b => b.title === 'dance').onclick();
  const request = ui.respond('/channels/3/messages/5/reactions/dance%3A9/@me', {});
  assert.equal(request.method, 'PUT');
});
test('DM picker never requests server emotes for Nitro accounts', () => {
  const ui = setup();
  ui.respond('/users/@me', { id: '1', username: 'Me', premium_type: 2 });
  ui.respond('/users/@me/guilds', [{ id: '2', name: 'Alpha' }]);
  ui.respond('/users/@me/channels', [{ id: '10', type: 1, recipients: [{ id: '9', username: 'Other' }] }]);
  ui.el('directory').children.at(-1).onclick();
  openPicker(ui);
  assert.ok(!ui.requests.some(r => /\/emojis$/.test(r.url)));
});
test('picker and messages use bundled artwork for joined emoji and custom emotes', () => {
  const ui = server(false);
  const { search, grid } = openPicker(ui);
  search.value = 'heart on fire'; search.oninput();
  assert.match(grid.children[0].children[0].src, /^\/emoji-art\/.+\.svg$/);
  const other = setup();
  other.respond('/users/@me', { id: '1', username: 'Me' });
  other.respond('/users/@me/channels', [{ id: '10', type: 1, recipients: [{ id: '9', username: 'Other' }] }]);
  other.el('directory').children.at(-1).onclick();
  other.respond('/channels/10/messages?limit=25', [{ id: '11', channel_id: '10', type: 0,
    author: { id: '9', username: 'Other' }, content: '😀 <:wave:8>' }]);
  const images = [];
  function walk(n) { if (n.tag === 'img') images.push(n); (n.children || []).forEach(walk); }
  walk(other.el('feed'));
  assert.ok(images.some(n => n.src === '/emoji-art/1f600.svg'));
  assert.ok(images.some(n => n.src === 'https://cdn.discordapp.com/emojis/8.png?size=48'));
});

test('renders variation selectors and preserves unsupported joined sequences', () => {
  const ui = setup();
  ui.respond('/users/@me', { id: '1', username: 'Me' });
  ui.respond('/users/@me/channels', [{ id: '10', type: 1, recipients: [{ id: '2', username: 'Alex' }] }]);
  ui.el('directory').children.at(-1).onclick();
  ui.respond('/channels/10/messages?limit=25', [{ id: '11', channel_id: '10', type: 0,
    author: { id: '2', username: 'Alex' }, content: '❤️‍🔥 👩🏽‍🚀 🫩‍🚀' }]);
  const images = [];
  function walk(n) { if (n.tag === 'img') images.push(n); (n.children || []).forEach(walk); }
  walk(ui.el('feed'));
  assert.ok(images.some(n => n.alt === '❤️‍🔥' && n.src.startsWith('/emoji-art/')));
  assert.ok(images.some(n => n.alt === '👩🏽‍🚀' && n.src.startsWith('/emoji-art/')));
  const native = find(ui.el('feed'), n => n.tag === 'text' && n.textContent === '🫩‍🚀');
  assert.ok(native);
});
