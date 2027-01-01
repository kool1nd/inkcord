const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { setup, find } = require('./ui-helpers');

test('opening a conversation shows the reading pane and back returns to the directory', () => {
  const ui = setup();
  ui.respond('/users/@me', { id: '1', username: 'Me' });
  ui.respond('/users/@me/channels', [
    { id: '4', type: 1, recipients: [{ id: '5', username: 'Alex' }] }
  ]);
  find(ui.el('directory'), item => item.textContent === 'Alex').parentNode.onclick();
  assert.equal(ui.el('app').className, 'conversation-open');
  ui.el('backToDirectory').onclick();
  assert.equal(ui.el('app').className, '');
  assert.equal(ui.el('chatTitle').textContent, 'Alex');
  find(ui.el('directory'), item => item.textContent === 'Alex').parentNode.onclick();
  assert.equal(ui.el('app').className, 'conversation-open');
});

test('server navigation has a horizontal scrolling strip above the sidebar', () => {
  const html = fs.readFileSync('public/index.html', 'utf8');
  const css = fs.readFileSync('public/style.css', 'utf8');
  assert.match(html, /class="server-strip"[\s\S]*id="servers"/);
  assert.match(css, /\.server-strip\s*\{[^}]*overflow-x:\s*auto/);
  assert.match(css, /#sidebar\s*\{\s*width:\s*26%/);
  assert.doesNotMatch(css, /\.conversation-open #rail\s*[,\{]/);
});
