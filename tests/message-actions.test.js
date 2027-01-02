const test = require('node:test');
const assert = require('node:assert/strict');
const { setup, find } = require('./ui-helpers');

function openMessage() {
  const s = setup();
  s.respond('/users/@me', { id: '1', username: 'Me' });
  s.respond('/users/@me/channels', [{ id: '10', type: 1, recipients: [{ id: '2', username: 'Alex' }] }]);
  s.el('directory').children.at(-1).onclick();
  s.respond('/channels/10/messages?limit=25', [{
    id: '11', channel_id: '10', type: 0, author: { id: '1', username: 'Me' }, content: 'Original'
  }]);
  const menu = find(s.el('feed'), e => e.className === 'message-menu-trigger');
  menu.onclick();
  return { ...s, action: label => find(s.el('feed'), e => e.textContent === label && e.tag === 'button') };
}

test('sending an explicit role mention permits that role notification', () => {
  const s = openMessage();
  s.el('message').value = 'Hello <@&379224576821035018>';
  s.el('composer').onsubmit({ preventDefault() {}, target: s.el('composer') });
  const sent = s.respond('/channels/10/messages', { id: '12' });
  assert.deepEqual(JSON.parse(sent.body).allowed_mentions, {
    parse: [], roles: ['379224576821035018'], replied_user: false
  });
});

test('reply sends a reference and editing updates the original', () => {
  const s = openMessage();
  s.action('Reply').onclick();
  s.el('message').value = 'Reply';
  s.el('composer').onsubmit({ preventDefault() {}, target: s.el('composer') });
  const sent = s.respond('/channels/10/messages', { id: '12' });
  assert.equal(JSON.parse(sent.body).message_reference.message_id, '11');
  s.respond('/channels/10/messages?limit=25', [{
    id: '11', channel_id: '10', type: 0, author: { id: '1', username: 'Me' }, content: 'Original'
  }]);
  find(s.el('feed'), e => e.className === 'message-menu-trigger').onclick();
  s.action('Edit').onclick();
  const bar = s.el('editBar');
  assert.equal(bar.hidden, false);
  assert.ok(find(bar, e => e.className === 'original-message'));
  assert.equal(find(s.el('feed'), e => e.className === 'content').hidden, true);
  assert.equal(find(s.el('feed'), e => e.className === 'editor'), undefined);
  const input = s.el('message');
  assert.equal(input.value, 'Original');
  input.value = 'Updated';
  s.el('composer').onsubmit({ preventDefault() {}, target: s.el('composer') });
  const patch = s.respond('/channels/10/messages/11', { content: 'Updated' });
  assert.equal(patch.method, 'PATCH');
  assert.equal(JSON.parse(patch.body).content, 'Updated');
  assert.equal(bar.hidden, true);
  assert.equal(find(s.el('feed'), e => e.className === 'content').hidden, false);
});

test('canceling an edit restores the unsent draft', () => {
  const s = openMessage();
  s.el('message').value = 'Unsent draft';
  s.action('Edit').onclick();
  s.el('message').value = 'Changed';
  find(s.el('editBar'), e => e.tag === 'button' && e.textContent === 'Cancel').onclick();
  assert.equal(s.el('message').value, 'Unsent draft');
  assert.equal(s.el('editBar').hidden, true);
  assert.ok(!s.requests.some(r => r.method === 'PATCH'));
});

test('forward selects a server channel and sends a reference', () => {
  const s = openMessage();
  s.respond('/users/@me/guilds', [{ id: '20', name: 'Server' }]);
  s.action('Forward').onclick();
  s.el('forwardDestination').value = 'guild:20';
  s.el('forwardDestination').onchange();
  s.respond('/guilds/20/channels', [{ id: '40', name: 'general', type: 0 }]);
  s.el('forwardChannel').value = '40';
  s.el('forwardChannel').onchange();
  s.el('forwardForm').onsubmit({ preventDefault() {}, target: s.el('forwardForm') });
  const sent = s.respond('/channels/40/messages', {});
  assert.equal(JSON.parse(sent.body).message_reference.type, 1);
  assert.equal(JSON.parse(sent.body).message_reference.message_id, '11');
  assert.equal(s.el('forwardPanel').hidden, true);
});
