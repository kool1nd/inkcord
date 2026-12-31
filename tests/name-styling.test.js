const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { setup, find } = require('./ui-helpers');

test('message authors are plain text while avatars remain buttons', () => {
  const s = setup();
  s.respond('/users/@me', { id: '1', username: 'Me' });
  s.respond('/users/@me/channels', [{ id: '10', type: 1, recipients: [{ id: '2', username: 'Alex' }] }]);
  s.el('directory').children.at(-1).onclick();
  s.respond('/channels/10/messages?limit=25', [{ id: '11', channel_id: '10', type: 0, author: { id: '2', username: 'Alex' }, content: 'Hello' }]);
  const author = find(s.el('feed'), e => e.className === 'author');
  const avatar = find(s.el('feed'), e => e.className === 'avatar');
  assert.equal(author.tag, 'span');
  assert.equal(author.textContent, 'Alex');
  assert.equal(author.onclick, undefined);
  assert.equal(avatar.tag, 'button');
  assert.equal(typeof avatar.onclick, 'function');
});

test('focus outlines are neutral and limited to keyboard-visible focus', () => {
  const css = fs.readFileSync('public/style.css', 'utf8');
  assert.match(css, /:focus\s*\{\s*outline:\s*none/);
  assert.match(css, /:focus-visible\s*\{\s*outline:\s*2px solid currentColor/);
});
