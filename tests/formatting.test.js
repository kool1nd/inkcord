const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

class Element {
  constructor(tag, text = '') {
    this.tag = tag;
    this.text = text;
    this.childNodes = [];
    this.style = {};
    this.classList = { add() {} };
  }
  appendChild(child) { this.childNodes.push(child); return child; }
  setAttribute(name, value) { this[name] = value; }
  get textContent() { return this.text + this.childNodes.map(child => child.textContent).join(''); }
  set textContent(value) { this.text = value; this.childNodes = []; }
}

const document = {
  createElement: tag => new Element(tag),
  createDocumentFragment: () => new Element('fragment'),
  createTextNode: value => new Element('text', value)
};
const source = fs.readFileSync('public/app.js', 'utf8');
const formatting = source.slice(source.indexOf('  function flagAsset('), source.indexOf('  function formattingTools('));
const rendering = source.slice(source.indexOf('  function appendEmbeds('), source.indexOf('  function closeMessageMenu(')) +
  source.slice(source.indexOf('\n  function appendAttachments('), source.indexOf('\n  function draw(')) +
  source.slice(source.indexOf('\n  function draw('), source.indexOf('\n  function editor('));
const context = {
  document, Date, isNaN, guild: null, editing: null, emojiArtNames: require('../public/emoji-art-data.js'), roles: { '379224576821035018': 'Members' }, channelNames: { '123': 'general' }, prefs: { media: 'links' },
  node: (tag, text, cls) => Object.assign(new Element(tag, text), { className: cls }),
  displayName: user => user && (user.global_name || user.username) || 'Unknown',
  avatar: () => new Element('avatar'), profile() {}, el: () => new Element('feed')
};
vm.runInNewContext(formatting + rendering, context);

test('empty message text produces no line before a forwarded snapshot', () => {
  assert.equal(context.formattedMessage('').childNodes.length, 0);
  assert.equal(context.formattedMessage(undefined).childNodes.length, 0);
});
function tags(element) {
  return [element.tag, ...element.childNodes.flatMap(tags)];
}

test('renders flags in messages as images with Unicode alternative text', () => {
  const result = context.formattedMessage('Hello 🇺🇸 and **🇬🇧**', {});
  function images(element) {
    return [...(element.tag === 'img' ? [element] : []), ...element.childNodes.flatMap(images)];
  }
  assert.deepEqual(images(result).map(image => [image.src, image.alt]), [
    ['/emoji-art/1f1fa-1f1f8.svg', '🇺🇸'],
    ['/emoji-art/1f1ec-1f1e7.svg', '🇬🇧']
  ]);
});

test('bundles artwork for every flag in the emoji picker', () => {
  const flags = require('../public/emoji-data.js').filter(entry => entry[2] === 'Flags');
  for (const [emoji, name] of flags) {
    if (!/^[\u{1F1E6}-\u{1F1FF}]{2}$/u.test(emoji)) continue;
    const asset = context.flagAsset(emoji);
    assert.ok(asset && fs.existsSync('public' + asset), name);
  }
});

test('formats markup, links, mentions and blocks', () => {
  const result = context.formattedMessage('# Heading\n> **Quoted**\n[Example](https://example.com) <#123> <@42>', {
    mentions: [{ id: '42', username: 'Alex' }]
  });
  for (const tag of ['blockquote', 'strong', 'a']) assert.ok(tags(result).includes(tag));
  assert.match(result.textContent, /#general @Alex/);
});

test('formats Discord timestamps, role mentions and channel links', () => {
  const result = context.formattedMessage('<t:1798684200:F> – <t:1799251140:F> <@&379224576821035018> https://discord.com/channels/1/123');
  assert.equal(tags(result).filter(tag => tag === 'time').length, 2);
  assert.match(result.textContent, /@Members #general/);
  assert.ok(!result.textContent.includes('discord.com'));
});

test('renders welcome notices without requiring content', () => {
  const feed = new Element('feed');
  context.draw({ type: 7, author: { username: 'Alex' }, timestamp: '2025-01-01' }, feed);
  assert.match(feed.textContent, /Welcome Alex to the server/);
});

test('renders forwarded snapshots, replies and embeds', () => {
  const feed = new Element('feed');
  context.draw({
    type: 19, author: { username: 'Alex' }, timestamp: '2025-01-01',
    referenced_message: { author: { username: 'Sam' }, content: 'Original' },
    message_snapshots: [{ message: { content: '**Forwarded text**', embeds: [{ title: 'Card', description: 'Details' }] } }]
  }, feed);
  assert.match(feed.textContent, /SamOriginal/);
  assert.match(feed.textContent, /Forwarded message/);
  assert.match(feed.textContent, /Forwarded text/);
  assert.match(feed.textContent, /CardDetails/);
});

test('shows compact reply previews and unavailable originals', () => {
  const feed = new Element('feed');
  context.draw({
    type: 19, author: { username: 'Alex' }, timestamp: '2025-01-01',
    referenced_message: { author: { username: 'Sam' }, content: 'First\n  second' },
    content: 'Response'
  }, feed);
  const body = feed.childNodes[0].childNodes[1];
  assert.equal(body.childNodes[0].className, 'reply-preview');
  assert.equal(body.childNodes[0].childNodes[2].textContent, 'First second');
  const missing = new Element('feed');
  context.draw({
    type: 19, author: { username: 'Alex' }, timestamp: '2025-01-01',
    message_reference: { message_id: '123' }, referenced_message: null
  }, missing);
  assert.match(missing.textContent, /Original message unavailable/);
});
