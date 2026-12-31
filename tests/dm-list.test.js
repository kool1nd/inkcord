const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync('public/app.js', 'utf8');
const start = source.indexOf('  function dmEntries(');
const end = source.indexOf('  function loadDms(', start);
const context = { me: { id: '1' }, displayName: u => u.global_name || u.username };
vm.runInNewContext(source.slice(start, end), context);

test('maps direct and group conversations to sidebar entries', () => {
  const entries = context.dmEntries([
    { id: '10', type: 1, recipients: [{ id: '2', username: 'Alex' }] },
    { id: '11', type: 3, recipients: [{ id: '1', username: 'Me' }, { id: '3', global_name: 'Sam' }] },
    { id: '12', type: 3, name: 'Group', recipients: [] },
    { id: '13', type: 0, name: 'Server channel' }
  ]);
  assert.deepEqual(JSON.parse(JSON.stringify(entries)), [
    { id: '10', name: 'Alex', icon: null, lastMessageId: null },
    { id: '11', name: 'Sam', icon: null, lastMessageId: null },
    { id: '12', name: 'Group', icon: null, lastMessageId: null }
  ]);
});

test('includes recipient and group icons and latest message IDs', () => {
  context.cdn = (kind, id, hash) => `${kind}/${id}/${hash}`;
  const entries = context.dmEntries([
    { id: '10', type: 1, last_message_id: '123', recipients: [{ id: '2', username: 'Alex', avatar: 'abc' }] },
    { id: '11', type: 3, icon: 'xyz', last_message_id: '124', recipients: [] }
  ]);
  assert.equal(entries[0].icon, 'avatars/2/abc');
  assert.equal(entries[1].icon, 'channel-icons/11/xyz');
  assert.equal(entries[1].lastMessageId, '124');
});
