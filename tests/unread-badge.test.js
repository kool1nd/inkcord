const test = require('node:test');
const assert = require('node:assert/strict');
const { setup, find } = require('./ui-helpers');

function channels(last) {
  return [{ id: '10', type: 1, last_message_id: last, recipients: [{ id: '2', username: 'Alex' }] }];
}

test('shows a small unread badge only when a DM gets a newer message', () => {
  const ui = setup();
  ui.respond('/users/@me', { id: '1', username: 'Me' });
  ui.respond('/users/@me/channels', channels('100'));
  assert.doesNotMatch(ui.el('home').className, /has-unread/);

  // The periodic DM refresh uses the same response handler.
  const resumed = setup({ inkcord_dm_read_1: JSON.stringify({ '10': '100' }) });
  resumed.respond('/users/@me', { id: '1', username: 'Me' });
  resumed.respond('/users/@me/channels', channels('101'));
  assert.match(resumed.el('home').className, /has-unread/);
  const icon = find(resumed.el('directory'), item => item.className === 'dm-icon has-unread');
  assert.ok(icon);
  icon.parentNode.onclick();
  const request = resumed.requests.find(r => r.url.startsWith('/api/channels/10/messages?'));
  resumed.respond(request.url.slice(4), [{ id: '101', author: { id: '2', username: 'Alex' }, content: 'Hello' }]);
  assert.doesNotMatch(resumed.el('home').className, /has-unread/);
  assert.equal(JSON.parse(resumed.storage.inkcord_dm_read_1)['10'], '101');
});

test('keeps read history separate for each account', () => {
  const ui = setup({ inkcord_dm_read_9: JSON.stringify({ '10': '100' }) });
  ui.respond('/users/@me', { id: '1', username: 'Me' });
  ui.respond('/users/@me/channels', channels('101'));
  assert.doesNotMatch(ui.el('home').className, /has-unread/);
});
