const test = require('node:test');
const assert = require('node:assert/strict');
const { setup, find } = require('./ui-helpers');

function picker() {
  const s = setup();
  s.respond('/users/@me', { id: '1', username: 'Me' });
  s.respond('/users/@me/channels', [{ id: '10', type: 1, recipients: [{ id: '2', username: 'Alex' }] }]);
  s.el('directory').children.at(-1).onclick();
  s.respond('/channels/10/messages?limit=25', [{
    id: '11', channel_id: '10', type: 0, author: { id: '2', username: 'Alex' }, content: 'Hello'
  }]);
  const trigger = find(s.el('feed'), e => e.className === 'message-menu-trigger');
  trigger.onclick();
  find(s.el('feed'), e => e.textContent === 'React').onclick();
  return { ...s, trigger, search: find(s.el('feed'), e => e.tag === 'input'),
    grid: find(s.el('feed'), e => e.className === 'emoji-grid') };
}

test('search filters emoji and sends a reaction', () => {
  const s = picker();
  s.search.value = 'pizza';
  s.search.oninput();
  assert.equal(s.grid.children.length, 1);
  s.grid.children[0].onclick();
  const sent = s.respond('/channels/10/messages/11/reactions/' + encodeURIComponent('🍕') + '/@me', {});
  assert.equal(sent.method, 'PUT');
  s.respond('/channels/10/messages?limit=25', []);
  assert.equal(s.trigger['aria-expanded'], 'false');
});

test('emoji grid loads more results when scrolled', () => {
  const s = picker();
  const count = s.grid.children.length;
  assert.equal(count, 160);
  s.grid.scrollTop = 500;
  s.grid.clientHeight = 200;
  s.grid.scrollHeight = 700;
  s.grid.onscroll();
  assert.ok(s.grid.children.length > count);
});

test('Unicode data includes flags and joined sequences with default skin tones only', () => {
  const data = require('../public/emoji-data.js');
  assert.ok(data.length > 1500);
  assert.equal(new Set(data.map(entry => entry[0])).size, data.length);
  assert.ok(data.some(entry => entry[1] === 'flag: United States'));
  assert.ok(data.every(entry => !/[\u{1F3FB}-\u{1F3FF}]/u.test(entry[0])));
  assert.ok(data.some(entry => entry[0].includes('\u200d')));
});

test('picker omits unsupported Emoji 18 entries and thumb variations', () => {
  const data = require('../public/emoji-data.js');
  const excluded = /^(cracking face|leftwards thumb sign|rightwards thumb sign|monarch butterfly|pickle|meteor|eraser)(:|$)/;
  assert.equal(data.filter(entry => excluded.test(entry[1])).length, 0);
});

test('message menu supports returning from the picker', () => {
  const s = picker();
  find(s.el('feed'), e => e.textContent === 'Back').onclick();
  assert.ok(find(s.el('feed'), e => e.textContent === 'Reply'));
  s.trigger.onclick();
  assert.equal(s.trigger['aria-expanded'], 'false');
});
