const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync('public/app.js', 'utf8');
const start = source.indexOf('  function channelSections(');
const end = source.indexOf('  function showGuild(', start);
const context = { compareMessageIds: (a, b) => String(a).length - String(b).length || String(a).localeCompare(String(b)) };
vm.runInNewContext(source.slice(start, end), context);
const sections = channels => JSON.parse(JSON.stringify(context.channelSections(channels)));

test('groups text and announcement channels by category and position', () => {
  const result = sections([
    { id: '20', type: 4, position: 2 },
    { id: '10', type: 4, position: 1 },
    { id: '31', type: 5, parent_id: '10', position: 2 },
    { id: '30', type: 0, parent_id: '10', position: 1 },
    { id: '40', type: 0, parent_id: null, position: 0 },
    { id: '50', type: 2, parent_id: '10', position: 0 }
  ]);
  assert.deepEqual(result.map(s => s.category && s.category.id), [null, '10', '20']);
  assert.deepEqual(result.map(s => s.channels.map(c => c.id)), [['40'], ['30', '31'], []]);
});

test('keeps channels with missing categories accessible and breaks position ties by ID', () => {
  const result = sections([
    { id: '100', type: 0, parent_id: 'missing', position: 0 },
    { id: '99', type: 0, position: 0 }
  ]);
  assert.deepEqual(result[0].channels.map(c => c.id), ['99', '100']);
  assert.deepEqual(sections([]), []);
});
