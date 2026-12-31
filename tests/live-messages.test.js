const test = require('node:test');
const assert = require('node:assert/strict');
const { setup } = require('./ui-helpers');

test('visible conversations refresh frequently without overlapping and back off on rate limits', () => {
  const s = setup();
  s.respond('/users/@me', { id: '1', username: 'Me' });
  s.respond('/users/@me/channels', [{ id: '10', type: 1, recipients: [{ id: '2', username: 'Alex' }] }]);
  s.el('directory').children.at(-1).onclick();
  s.respond('/channels/10/messages?limit=25', []);
  s.requests.length = 0;
  const poll = s.intervals.find(timer => timer.delay === 2000).fn;
  poll();
  assert.equal(s.requests.length, 1);
  poll();
  assert.equal(s.requests.length, 1);
  s.respond('/channels/10/messages?limit=25', { retry_after: 60 }, 429);
  poll();
  assert.equal(s.requests.length, 0);
});
