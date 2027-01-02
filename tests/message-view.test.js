const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function setup() {
  class Element {
    constructor(tag) { this.tag = tag; this.children = []; this.value = ''; this.textContent = ''; this.style = {}; this.classList = { add() {}, remove() {} }; }
    appendChild(child) { this.children.push(child); return child; }
    get firstChild() { return this.children[0]; }
    set textContent(value) { this.text = value; this.children = []; }
    get textContent() { return this.text; }
    setAttribute(key, value) { this[key] = value; }
    addEventListener() {}
    getBoundingClientRect() { return { top: 0, bottom: 0, right: 0, left: 0 }; }
    focus() {}
    querySelector() { return this.submitButton || (this.submitButton = new Element('button')); }
  }
  const elements = {}, requests = [];
  const document = {
    body: new Element('body'),
    getElementById(id) { return elements[id] || (elements[id] = new Element(id)); },
    createElement: tag => new Element(tag),
    createTextNode: text => Object.assign(new Element('text'), { textContent: text }),
    createDocumentFragment: () => new Element('fragment'),
    querySelectorAll: () => [], querySelector: () => null
  };
  class XHR {
    open(method, url) { this.method = method; this.url = url; }
    setRequestHeader() {}
    send(body) { this.body = body; requests.push(this); }
  }
  const context = { document, window: { innerWidth: 1000, innerHeight: 800 }, XMLHttpRequest: XHR, localStorage: { getItem: () => null, setItem() {} }, setInterval() {}, location: {} };
  vm.runInNewContext(fs.readFileSync('public/app.js', 'utf8'), context);
  function respond(url, data, status = 200) {
    const index = requests.findIndex(r => r.url === '/api' + url);
    assert.notEqual(index, -1, url);
    const request = requests.splice(index, 1)[0];
    request.status = status; request.responseText = JSON.stringify(data); request.onload();
    return request;
  }
  return { el: document.getElementById, requests, respond };
}

test('history navigation replaces the page and returns toward the newest messages', () => {
  const s = setup();
  const messages = Array.from({ length: 25 }, (_, i) => ({
    id: String(100 - i), channel_id: '10', type: 0,
    author: { id: '2', username: 'Alex' }, content: 'Message ' + i
  }));
  s.respond('/users/@me', { id: '1', username: 'Me' });
  s.respond('/users/@me/channels', [{ id: '10', type: 1, recipients: [{ id: '2', username: 'Alex' }] }]);
  s.el('directory').children.at(-1).onclick();
  s.respond('/channels/10/messages?limit=25', messages);
  assert.equal(s.el('olderControl').hidden, false);
  assert.equal(s.el('newerControl').hidden, true);
  s.el('older').onclick();
  s.respond('/channels/10/messages?limit=25&before=76', [{ ...messages[0], id: '75' }]);
  assert.equal(s.el('feed').children.length, 2);
  assert.equal(s.el('olderControl').hidden, true);
  assert.equal(s.el('newerControl').hidden, false);
  s.el('newer').onclick();
  s.respond('/channels/10/messages?limit=25', messages);
  assert.equal(s.el('newerControl').hidden, true);
  assert.equal(s.el('feed').children.length, 26);
});

test('opens and sends at the newest messages, while older pages start at the top', () => {
  const s = setup();
  const viewport = s.el('feed');
  let top = 0;
  viewport.clientHeight = 100;
  Object.defineProperty(viewport, 'scrollHeight', { get: () => viewport.children.length * 100 });
  Object.defineProperty(viewport, 'scrollTop', {
    get: () => top,
    set: value => { top = Math.max(0, Math.min(value, viewport.scrollHeight - viewport.clientHeight)); }
  });
  const messages = Array.from({ length: 25 }, (_, i) => ({
    id: String(100 - i), channel_id: '10', type: 0,
    author: { id: '2', username: 'Alex' }, content: 'Message ' + i
  }));
  s.respond('/users/@me', { id: '1', username: 'Me' });
  s.respond('/users/@me/channels', [{ id: '10', type: 1, recipients: [{ id: '2', username: 'Alex' }] }]);
  s.el('directory').children.at(-1).onclick();
  s.respond('/channels/10/messages?limit=25', messages);
  assert.equal(viewport.scrollTop, 2500);
  s.el('older').onclick();
  s.respond('/channels/10/messages?limit=25&before=76', messages);
  assert.equal(viewport.scrollTop, 0);
  s.el('message').value = 'Reply';
  s.el('composer').onsubmit({ preventDefault() {}, target: s.el('composer') });
  s.respond('/channels/10/messages', { id: '101' });
  s.respond('/channels/10/messages?limit=25', messages);
  assert.equal(viewport.scrollTop, 2500);
});

test('opens a DM, renders messages, and preserves drafts when sending fails', () => {
  const s = setup();
  s.respond('/users/@me', { id: '1', username: 'Me' });
  s.respond('/users/@me/channels', [{ id: '10', type: 1, recipients: [{ id: '2', username: 'Alex' }] }]);
  s.el('directory').children.at(-1).onclick();
  s.respond('/channels/10/messages?limit=25', [{ id: '11', channel_id: '10', type: 0, author: { id: '2', username: 'Alex' }, content: 'Hello', timestamp: '2025-01-01' }]);
  assert.equal(s.el('feed').children.at(-1).tag, 'article');
  s.el('message').value = 'Reply';
  s.el('composer').onsubmit({ preventDefault() {}, target: s.el('composer') });
  const sent = s.respond('/channels/10/messages', { message: 'Failed' }, 403);
  assert.equal(JSON.parse(sent.body).content, 'Reply');
  assert.equal(s.el('message').value, 'Reply');
  assert.equal(s.el('composer').submitButton.disabled, false);
});

test('reply sends a reference and prevents duplicate submissions', () => {
  const s = setup();
  s.respond('/users/@me', { id: '1', username: 'Me' });
  s.respond('/users/@me/channels', [{ id: '10', type: 1, recipients: [{ id: '2', username: 'Alex' }] }]);
  s.el('directory').children.at(-1).onclick();
  s.respond('/channels/10/messages?limit=25', [{ id: '11', channel_id: '10', type: 0, author: { id: '2', username: 'Alex' }, content: 'Hello' }]);
  function findReply(el) {
    if (el.textContent === 'Reply' && el.tag === 'button') return el;
    return el.children.map(findReply).find(Boolean);
  }
  function findMenu(el) {
    if (el.className === 'message-menu-trigger') return el;
    return el.children.map(findMenu).find(Boolean);
  }
  findMenu(s.el('feed')).onclick();
  findReply(s.el('feed')).onclick();
  s.el('message').value = 'Answer';
  const submit = () => s.el('composer').onsubmit({ preventDefault() {}, target: s.el('composer') });
  submit(); submit();
  assert.equal(s.requests.filter(r => r.url === '/api/channels/10/messages').length, 1);
  const sent = s.respond('/channels/10/messages', { id: '12' });
  assert.equal(JSON.parse(sent.body).message_reference.message_id, '11');
  assert.equal(s.el('message').value, '');
});

test('orders DMs by latest message and exposes reactions in the message menu', () => {
  const s = setup();
  s.respond('/users/@me', { id: '1', username: 'Me' });
  s.respond('/users/@me/channels', [
    { id: '10', type: 1, last_message_id: '999999999999999999', recipients: [{ id: '2', username: 'Alex' }] },
    { id: '20', type: 1, last_message_id: '1000000000000000000', recipients: [{ id: '3', username: 'Sam' }] }
  ]);
  const entries = s.el('directory').children;
  assert.equal(entries[0].children[1].textContent, 'Sam');
  assert.equal(entries[1].children[1].textContent, 'Alex');
  entries[0].onclick();
  s.respond('/channels/20/messages?limit=25', [{ id: '30', channel_id: '20', type: 0, author: { id: '1', username: 'Me' }, content: 'Hello' }]);
  const row = s.el('feed').children[0];
  const controls = row.children.find(c => c.className === 'message-controls');
  const [trigger, panel] = controls.children;
  trigger.onclick();
  assert.equal(panel.hidden, false);
  assert.deepEqual(panel.children.map(c => c.textContent), ['Edit', 'Reply', 'Forward', 'React']);
  panel.children[3].onclick();
  const grid = panel.children.find(c => c.className === 'emoji-layout').children.find(c => c.className === 'emoji-grid');
  grid.children[0].onclick();
  const reaction = s.respond('/channels/20/messages/30/reactions/' + encodeURIComponent('👍') + '/@me', {});
  assert.equal(reaction.method, 'PUT');
  assert.equal(panel.hidden, true);
});
