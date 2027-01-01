const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function element(tag, text = '', className) {
  return {
    tag, text, className, children: [], attrs: {},
    appendChild(child) { this.children.push(child); },
    setAttribute(key, value) { this.attrs[key] = value; }
  };
}
const source = fs.readFileSync('public/app.js', 'utf8');
const calls = [];
const context = {
  node: element,
  unicodeImage() { return null; },
  api(path, done, body, method) { calls.push({ path, method }); done({}); }
};
vm.runInNewContext(source.slice(source.indexOf('  function appendReactions('),
  source.indexOf('  function closeMessageMenu(')), context);

test('renders links and marks unavailable component buttons', () => {
  const body = element('div');
  context.appendMessageComponents(body, [{ type: 1, components: [
    { type: 2, style: 5, label: 'Website', url: 'https://example.com' },
    { type: 2, style: 1, label: 'Run' }
  ] }]);
  assert.equal(body.children[0].href, 'https://example.com');
  assert.equal(body.children[1].attrs['aria-disabled'], 'true');
});

test('disabled links remain unavailable', () => {
  const body = element('div');
  context.appendMessageComponents(body, [
    { type: 2, style: 5, url: 'https://example.com', disabled: true }
  ]);
  assert.equal(body.children[0].href, undefined);
  assert.equal(body.children[0].attrs['aria-disabled'], 'true');
});

test('toggles reactions and updates counts after a successful request', () => {
  const body = element('div');
  const message = { id: '2', channel_id: '1', reactions: [{ emoji: { name: '👍' }, count: 2, me: false }] };
  context.appendReactions(body, message);
  body.children[0].children[0].onclick();
  assert.equal(calls.at(-1).method, 'PUT');
  assert.equal(message.reactions[0].count, 3);
  body.children[0].children[0].onclick();
  assert.equal(calls.at(-1).method, 'DELETE');
  assert.equal(message.reactions[0].count, 2);
});
