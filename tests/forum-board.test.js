const test = require('node:test');
const assert = require('node:assert/strict');
const { setup, find } = require('./ui-helpers');

function board() {
  const ui = setup();
  ui.respond('/users/@me', { id: '1', username: 'Me' });
  ui.respond('/users/@me/guilds', [{ id: '2', name: 'Server' }]);
  find(ui.el('servers'), e => e.title === 'Server').onclick();
  ui.respond('/guilds/2/channels', [
    { id: '3', type: 15, name: 'questions', topic: 'Ask here', available_tags: [{ id: '8', name: 'Help' }] },
    { id: '4', type: 0, name: 'general' }
  ]);
  find(ui.el('directory'), e => e.textContent === '▤ questions').onclick();
  return ui;
}

test('forum channels list their own active and archived posts and open replies', () => {
  const ui = board();
  assert.equal(ui.el('postBoard').hidden, false);
  ui.respond('/guilds/2/threads/active', { threads: [
    { id: '10', parent_id: '3', name: 'Question', applied_tags: ['8'] },
    { id: '11', parent_id: '4', name: 'Unrelated' }
  ] });
  ui.respond('/channels/3/threads/archived/public?limit=50', {
    threads: [{ id: '12', name: 'Archived question', thread_metadata: { archive_timestamp: '2026-06-01T10:00:00.000Z' } }],
    has_more: true
  });
  assert.equal(ui.el('activePosts').children.length, 1);
  ui.el('morePosts').onclick();
  assert.ok(ui.requests.some(r => r.url === '/api/channels/3/threads/archived/public?limit=50&before=2026-06-01T10%3A00%3A00.000Z'));
  ui.respond('/channels/3/threads/archived/public?limit=50&before=2026-06-01T10%3A00%3A00.000Z', {
    threads: [], has_more: false
  });
  find(ui.el('activePosts'), e => e.className === 'board-post').onclick();
  assert.equal(ui.el('postBoard').hidden, true);
  assert.equal(ui.el('backToBoard').hidden, false);
  assert.ok(ui.requests.some(r => r.url.startsWith('/api/channels/10/messages')));
  ui.el('backToBoard').onclick();
  assert.equal(ui.el('postBoard').hidden, false);
});

test('publishes a titled post with its selected tag', () => {
  const ui = board();
  ui.el('newPost').onclick();
  ui.el('postTitle').value = 'Question';
  ui.el('postContent').value = 'Details';
  ui.el('postTag').value = '8';
  ui.el('postForm').onsubmit({ preventDefault() {}, target: ui.el('postForm') });
  const request = ui.respond('/channels/3/threads', { id: '12', name: 'Question' });
  const body = JSON.parse(request.body);
  assert.equal(body.name, 'Question');
  assert.equal(body.message.content, 'Details');
  assert.deepEqual(body.applied_tags, ['8']);
  assert.equal(ui.el('chatTitle').textContent, 'Question');
});
