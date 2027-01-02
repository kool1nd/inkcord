const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function setup() {
  class Element {
    constructor(tag) { this.tag = tag; this.children = []; this.style = {}; this.hidden = true; this.value = ''; this.classList = { add() {}, remove() {} }; }
    appendChild(child) { this.children.push(child); return child; }
    set textContent(value) { this.text = value; this.children = []; }
    get textContent() { return this.text || ''; }
    setAttribute(key, value) { this[key] = value; }
    removeAttribute(key) { delete this[key]; }
    addEventListener() {}
    focus() {}
  }
  const elements = {}, requests = [], storage = {};
  const get = id => elements[id] || (elements[id] = new Element(id));
  const document = {
    body: new Element('body'), getElementById: get,
    createElement: tag => new Element(tag),
    createTextNode: text => Object.assign(new Element('text'), { textContent: text }),
    createDocumentFragment: () => new Element('fragment'),
    querySelectorAll: () => [], querySelector: () => null
  };
  class XHR {
    open(method, url) { this.method = method; this.url = url; }
    setRequestHeader() {}
    send() { requests.push(this); }
  }
  const context = {
    document, XMLHttpRequest: XHR, setInterval() {}, location: {},
    localStorage: { getItem: key => storage[key] || null, setItem: (key, value) => { storage[key] = value; } }
  };
  vm.runInNewContext(fs.readFileSync('public/app.js', 'utf8'), context);
  function respond(path, data) {
    const i = requests.findIndex(r => r.url === '/api' + path);
    assert.notEqual(i, -1, path);
    const r = requests.splice(i, 1)[0];
    r.status = 200; r.responseText = JSON.stringify(data); r.onload();
  }
  return { get, respond, storage, requests };
}

test('Discord folders determine server grouping and order', () => {
  const s = setup();
  s.respond('/users/@me/settings', {
    guild_folders: [
      { id: null, guild_ids: ['3'] },
      { id: 42, name: 'Games', guild_ids: ['2', '1', 'missing', '2'] }
    ],
    guild_positions: ['3', '2', '1', '4']
  });
  s.respond('/users/@me/guilds', [
    { id: '1', name: 'Alpha' }, { id: '2', name: 'Beta' },
    { id: '3', name: 'Gamma' }, { id: '4', name: 'Delta' }
  ]);
  const rail = s.get('servers').children;
  assert.equal(rail[0].title, 'Gamma');
  assert.equal(rail[1].children[0].children[0].textContent, 'Games');
  rail[1].children[0].onclick();
  const children = s.get('servers').children[1].children[1].children;
  assert.deepEqual(children.map(c => c.title), ['Beta', 'Alpha']);
  assert.equal(s.get('servers').children[2].title, 'Delta');
  assert.equal(s.storage.inkcord_server_layout, undefined);
});

test('server order falls back to Discord positions when folders are absent', () => {
  const s = setup();
  s.respond('/users/@me/guilds', [{ id: '1', name: 'Alpha' }, { id: '2', name: 'Beta' }]);
  s.respond('/users/@me/settings', { guild_positions: ['2', '1'] });
  assert.deepEqual(s.get('servers').children.map(c => c.title), ['Beta', 'Alpha']);
});

test('attachments load only after a click and open in the viewer', () => {
  const s = setup();
  s.respond('/users/@me', { id: '1', username: 'Me' });
  s.respond('/users/@me/channels', [{ id: '10', type: 1, recipients: [{ id: '2', username: 'Alex' }] }]);
  s.get('directory').children[0].onclick();
  s.respond('/channels/10/messages?limit=25', [{
    id: '11', channel_id: '10', author: { id: '2', username: 'Alex' }, content: '',
    attachments: [{ filename: 'photo.png', url: 'https://example.test/photo.png', width: 200, height: 100 }]
  }]);
  function find(el, cls) {
    if (el.className === cls) return el;
    return el.children.map(child => find(child, cls)).find(Boolean);
  }
  const placeholder = find(s.get('feed'), 'load-image');
  assert.ok(placeholder);
  assert.equal(s.get('largeImage').src, undefined);
  placeholder.onclick();
  find(s.get('feed'), 'image-preview').onclick();
  assert.equal(s.get('largeImage').src, 'https://example.test/photo.png');
  assert.equal(s.get('imageViewer').hidden, false);
  s.get('closeImage').onclick();
  assert.equal(s.get('imageViewer').hidden, true);
});

test('settings close from the backdrop and profiles expose badge details', () => {
  const s = setup();
  s.get('settingsButton').onclick();
  assert.equal(s.get('settings').hidden, false);
  s.get('dialogBackdrop').onclick();
  assert.equal(s.get('settings').hidden, true);
  s.respond('/users/@me', { id: '1', username: 'Me' });
  s.respond('/users/@me/channels', [{ id: '10', type: 1, recipients: [{ id: '2', username: 'Alex' }] }]);
  s.get('directory').children[0].onclick();
  s.respond('/channels/10/messages?limit=25', [{
    id: '11', channel_id: '10', author: { id: '2', username: 'Alex' }, content: 'Hello'
  }]);
  function find(el, cls) {
    if (el.className === cls) return el;
    return el.children.map(child => find(child, cls)).find(Boolean);
  }
  find(s.get('feed'), 'avatar').onclick();
  const profilePath = '/users/2/profile?with_mutual_guilds=true&with_mutual_friends=true';
  const profileRequest = s.requests.find(r => r.url === '/api' + profilePath);
  assert.equal(profileRequest.method, 'GET');
  s.respond(profilePath, {
    user: { id: '2', username: 'Alex', games: ['One', 'Two'] }, user_profile: { bio: 'Hello' },
    mutual_friends: [{ id: '1' }]
  });
  assert.equal(s.get('profile').hidden, false);
  const badges = find(s.get('profileBody'), 'profile-badges');
  const badge = badges.children.find(child => child.textContent === 'Games played');
  badge.onclick();
  assert.equal(badge['aria-expanded'], 'true');
  assert.equal(badges.children.at(-1).textContent, '2 played');
  s.get('closeProfile').onclick();
  assert.equal(s.get('profile').hidden, true);
});
