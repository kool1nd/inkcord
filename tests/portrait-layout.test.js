const test = require('node:test');
const assert = require('node:assert/strict');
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
