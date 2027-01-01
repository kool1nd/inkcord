const test = require('node:test');
const assert = require('node:assert/strict');
const { setup, find } = require('./ui-helpers');

function message(id, extra = {}) {
  return { id, channel_id: '10', type: 0, author: { id: '2', username: 'Alex' },
    content: 'Hello', timestamp: '2025-01-01', ...extra };
}

function open(messages) {
  const s = setup();
  s.respond('/users/@me', { id: '1', username: 'Me' });
  s.respond('/users/@me/channels', [{ id: '10', type: 1, recipients: [{ id: '2', username: 'Alex' }] }]);
  s.el('directory').children.at(-1).onclick();
  s.respond('/channels/10/messages?limit=25', messages);
  return s;
}

test('formats only the reply excerpt while leaving the author name literal', () => {
  const s = open([message('30', { type: 19, message_reference: { message_id: '20', channel_id: '10' },
    referenced_message: message('20', { author: { id: '2', username: '**Alex**' }, content: '**Hello**\n*there*' }) })]);
  const preview = find(s.el('feed'), c => c.className === 'reply-preview');
  const author = find(preview, c => c.className === 'reply-author');
  const excerpt = find(preview, c => c.className === 'reply-excerpt');
  assert.equal(author.textContent, '**Alex**');
  assert.ok(find(find(excerpt, c => c.tag === 'strong'), c => c.tag === 'text' && c.textContent === 'Hello'));
  assert.ok(find(find(excerpt, c => c.tag === 'em'), c => c.tag === 'text' && c.textContent === 'there'));
});

test('a reply scrolls to an original already on the page', () => {
  const s = open([message('30', { type: 19, message_reference: { message_id: '20', channel_id: '10' },
    referenced_message: message('20') }), message('20')]);
  const rows = s.el('feed').children.filter(c => c.tag === 'article');
  const preview = find(rows[1], c => c.className === 'reply-preview');
  preview.onclick();
  assert.equal(rows[0].scrolled.block, 'center');
  assert.equal(s.requests.some(r => r.url.includes('/messages?')), false);
});

test('a reply loads the page containing an older original and can return', () => {
  const s = open([message('30', { type: 19, message_reference: { message_id: '20', channel_id: '10' } })]);
  find(s.el('feed'), c => c.className === 'reply-preview').onclick();
  s.respond('/channels/10/messages?limit=25&before=21', [message('20')]);
  const row = find(s.el('feed'), c => c.tag === 'article');
  assert.equal(row.scrolled.block, 'center');
  s.el('newer').onclick();
  s.respond('/channels/10/messages?limit=25', [message('30')]);
});
