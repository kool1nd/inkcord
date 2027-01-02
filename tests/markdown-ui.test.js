const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

class Element {
  constructor(tag, text = '') {
    this.tag = tag;
    this.text = text;
    this.children = [];
    this.attrs = {};
  }
  appendChild(child) { this.children.push(child); return child; }
  setAttribute(key, value) { this.attrs[key] = value; }
  addEventListener(key, fn) { this['on' + key] = fn; }
  get textContent() { return this.text + this.children.map(c => c.textContent).join(''); }
}

const source = fs.readFileSync('public/app.js', 'utf8');
const context = {
  node: (tag, text, cls) => Object.assign(new Element(tag, text), { className: cls }),
  document: {
    createDocumentFragment: () => new Element('fragment'),
    createTextNode: text => new Element('text', text)
  },
  channelNames: {},
  displayName: user => user.username,
  Event: class Event { constructor(type) { this.type = type; } }
};
vm.runInNewContext(
  source.slice(source.indexOf('  function flagAsset('), source.indexOf('  function appendEmbeds(')),
  context
);
function all(element) { return [element, ...element.children.flatMap(all)]; }

test('renders common Markdown and keeps code literal', () => {
  const result = context.formattedMessage(
    '**bold** *italic* __under__ ~~gone~~ ||hidden|| `*code*`\n- first\n- second\n3. third\n```\n**literal**\n```'
  );
  const nodes = all(result);
  for (const tag of ['strong', 'em', 'u', 's', 'ul', 'ol', 'li', 'pre', 'code']) {
    assert.ok(nodes.some(n => n.tag === tag), tag);
  }
  assert.equal(nodes.find(n => n.tag === 'ol').start, 3);
  assert.ok(nodes.some(n => n.tag === 'code' && n.textContent === '**literal**'));
  const spoiler = nodes.find(n => n.className === 'spoiler');
  spoiler.onclick();
  assert.equal(spoiler.className, 'spoiler revealed');
});

test('formatting controls wrap selections and prefix multiple lines', () => {
  const input = {
    value: 'one\ntwo', selectionStart: 0, selectionEnd: 7, maxLength: 2000,
    addEventListener(key, fn) { this[key] = fn; },
    setRangeText(text, start, end) { this.value = this.value.slice(0, start) + text + this.value.slice(end); },
    setSelectionRange(start, end) { this.selectionStart = start; this.selectionEnd = end; },
    focus() {}, dispatchEvent(event) { this.lastEvent = event.type; }
  };
  const tools = context.formattingTools(input);
  const more = tools.children.find(b => b.text === 'More formatting');
  const extra = tools.children.find(b => b.className === 'format-extra');
  assert.equal(extra.hidden, true);
  more.onclick();
  assert.equal(extra.hidden, false);
  assert.equal(more.attrs['aria-expanded'], 'true');
  extra.children.find(b => b.attrs['aria-label'] === 'Bulleted list').onclick();
  more.onclick();
  assert.equal(extra.hidden, true);
  assert.equal(more.attrs['aria-expanded'], 'false');
  assert.equal(input.value, '- one\n- two');
  assert.equal(input.lastEvent, 'input');
  input.selectionStart = 2; input.selectionEnd = 5;
  tools.children.find(b => b.attrs['aria-label'] === 'Bold').onclick();
  assert.equal(input.value, '- **one**\n- two');
});

test('reaction picker searches by category and loads additional rows', () => {
  class PickerElement extends Element {
    constructor(tag, text = '', cls = '') {
      super(tag, text);
      this.className = cls;
      this.style = {};
      this.value = '';
    }
    set textContent(value) { this.text = value; this.children = []; }
    get textContent() { return super.textContent; }
    get firstChild() { return this.children[0]; }
    getBoundingClientRect() { return { right: 500, top: 100, bottom: 140 }; }
    focus() {}
  }
  const calls = [];
  const pickerContext = {
    node: (tag, text, cls) => new PickerElement(tag, text, cls),
    window: { innerWidth: 800, innerHeight: 600 },
    activeMessageMenu: null,
    unicodeEmojiData: require('../public/emoji-data.js'),
    guild: null,
    unicodeImage() { return null; },
    me: { id: 'me' },
    room: { id: '1' },
    feed() {},
    api(path, done) { calls.push(path); done({}); },
    closeMessageMenu() { pickerContext.activeMessageMenu = null; }
  };
  vm.runInNewContext(
    source.slice(source.indexOf('  function positionMessageMenu('), source.indexOf('  function appendAttachments(')),
    pickerContext
  );
  const row = new PickerElement('article');
  pickerContext.messageMenu(row, { id: '2', channel_id: '1', author: { id: 'other' } });
  const controls = row.firstChild;
  controls.firstChild.onclick();
  const panel = controls.children[1];
  panel.children.find(b => b.text === 'React').onclick();
  const search = panel.children.find(e => e.tag === 'input');
  const layout = panel.children.find(e => e.className === 'emoji-layout');
  const [categories, grid] = layout.children;
  assert.equal(grid.children.length, 160);
  grid.scrollTop = 500; grid.clientHeight = 200; grid.scrollHeight = 700;
  grid.onscroll();
  assert.equal(grid.children.length, 320);
  categories.children.find(e => e.text === 'Food & Drink').onclick();
  search.value = 'pizza'; search.oninput();
  assert.equal(grid.children.length, 1);
  grid.firstChild.onclick();
  assert.match(calls[0], /\/reactions\//);
});
