const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'public', 'emoji-test.txt'), 'utf8');
let group = '';
const entries = [];
for (const line of source.split(/\r?\n/)) {
  const heading = /^# group: (.+)/.exec(line);
  if (heading) group = heading[1];
  const match = /^([0-9A-F ]+);\s*(?:fully-qualified|component)\s*#\s*\S+\s+E([\d.]+)\s+(.+)$/.exec(line);
  if (!match) continue;
  // Emoji 18 entries have no broadly available platform artwork yet.
  if (Number(match[2]) >= 18) continue;
  const emoji = String.fromCodePoint(...match[1].trim().split(/\s+/).map(hex => parseInt(hex, 16)));
  // Keep only the default appearance, including for joined emoji sequences.
  if (/[\u{1F3FB}-\u{1F3FF}]/u.test(emoji)) continue;
  entries.push([emoji, match[3].trim(), group]);
}
if (entries.length < 1500) throw new Error('Unicode emoji data is incomplete');
const output = '// Unicode emoji data. Source and terms are in emoji-test.txt.\n' +
  'var unicodeEmojiData = ' + JSON.stringify(entries) + ';\n' +
  "if (typeof module !== 'undefined' && module.exports) module.exports = unicodeEmojiData;\n";
fs.writeFileSync(path.join(root, 'public', 'emoji-data.js'), output);
console.log('Wrote ' + entries.length + ' emoji entries.');
