const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function setup(initialStorage = {}) {
  class Element {
    constructor(tag) {
      this.tag = tag; this.children = []; this.value = ''; this.textContent = ''; this.style = {};
      this.classList = { add() {}, remove() {} };
    }
    appendChild(child) { child.parentNode = this; this.children.push(child); return child; }
    insertBefore(child, before) { child.parentNode = this; this.children.splice(this.children.indexOf(before), 0, child); }
    removeChild(child) { this.children = this.children.filter(c => c !== child); }
    get firstChild() { return this.children[0]; }
    set textContent(value) { this.text = value; this.children = []; }
    get textContent() { return this.text; }
    setAttribute(key, value) { this[key] = value; }
    addEventListener() {}
    getBoundingClientRect() { return { top: 0, bottom: 0, right: 0, left: 0 }; }
    focus() {}
    scrollIntoView(options) { this.scrolled = options; }
    querySelector() { return this.submitButton || (this.submitButton = new Element('button')); }
  }
  const elements = {}, requests = [], intervals = [];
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
  const storage = { ...initialStorage };
  const context = { document, unicodeEmojiData: require('../public/emoji-data.js'), emojiArtNames: require('../public/emoji-art-data.js'), window: { innerWidth: 1000, innerHeight: 800 }, XMLHttpRequest: XHR, localStorage: { getItem: key => storage[key] || null, setItem(key, value) { storage[key] = value; }, removeItem(key) { delete storage[key]; } }, setInterval(fn, delay) { intervals.push({ fn, delay }); }, location: {} };
  vm.runInNewContext(fs.readFileSync('public/app.js', 'utf8'), context);
  function respond(url, data, status = 200) {
    const index = requests.findIndex(r => r.url === '/api' + url);
    assert.notEqual(index, -1, url);
    const request = requests.splice(index, 1)[0];
    request.status = status; request.responseText = JSON.stringify(data); request.onload();
    return request;
  }
  return { el: document.getElementById, requests, respond, storage, intervals };
}


function find(element, predicate) {
  if (predicate(element)) return element;
  for (const child of element.children || []) {
    const match = find(child, predicate);
    if (match) return match;
  }
}
module.exports = { setup, find };
