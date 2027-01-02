const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { setup } = require('./ui-helpers');

test('marks newer channel messages and clears the mark when opened', () => {
  const ui = setup({ inkcord_channel_read_1: JSON.stringify({ 10: '100', 11: '200' }) });
  ui.respond('/users/@me', { id: '1', username: 'Me' });
  ui.respond('/users/@me/guilds', [{ id: '2', name: 'Server' }]);
  ui.el('servers').children[0].onclick();
  ui.respond('/guilds/2/channels', [
    { id: '10', name: 'general', type: 0, last_message_id: '101' },
    { id: '11', name: 'news', type: 5, last_message_id: '200' }
  ]);
  const [general, news] = ui.el('directory').children;
  assert.match(general.className, /has-channel-unread/);
  assert.doesNotMatch(news.className, /has-channel-unread/);
  general.onclick();
  assert.doesNotMatch(ui.el('directory').children[0].className, /has-channel-unread/);
  assert.equal(JSON.parse(ui.storage.inkcord_channel_read_1)['10'], '101');
  ui.intervals.filter(timer => timer.delay === 30000).forEach(timer => timer.fn());
  ui.respond('/guilds/2/channels', [
    { id: '10', name: 'general', type: 0, last_message_id: '101' },
    { id: '11', name: 'news', type: 5, last_message_id: '201' }
  ]);
  assert.match(ui.el('directory').children[1].className, /has-channel-unread/);
});

test('unread marker is positioned outside the text flow', () => {
  const css = fs.readFileSync('public/style.css', 'utf8');
  assert.match(css, /\.channel-entry\.has-channel-unread::before\s*\{[^}]*position: absolute;[^}]*left: -10px;[^}]*width: 3px;[^}]*height: 12px;/);
});
