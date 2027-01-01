import test from 'node:test';
import assert from 'node:assert/strict';
import { CARDS } from './cards.mjs';
import { recommend, fermentation, load, toMarkdown, stats, pct } from './core.mjs';

test('every mood has two cards', () => {
  const moods = [...new Set(CARDS.map((c) => c.mood))];
  assert.equal(moods.length, 10);
  for (const m of moods) assert.equal(recommend(CARDS, [], m).length, 2);
});

test('a failed result lowers the win rate and can reorder', () => {
  const [first] = recommend(CARDS, [], '불안·조급');
  const logs = [1, 2, 3].map((i) => ({ type: 'result', id: first.id, ok: false, ts: i }));
  const after = recommend(CARDS, logs, '불안·조급');
  assert.notEqual(after[0].id, first.id);
  assert.ok(after[1].pct < first.pct);
});

test('fermentation keeps 72h and weights recent most; breakthrough raises rate', () => {
  const H = 3600e3;
  const logs = [
    { type: 'result', id: 'MA-079', ok: true, ts: 0 },
    { type: 'result', id: 'MA-080', ok: true, ts: 50 * H },
    { type: 'result', id: 'MA-061', ok: false, ts: 60 * H },
  ];
  const f = fermentation(logs, 73 * H);
  assert.deepEqual(f.map((x) => x.id), ['MA-080']);
  const base = pct(stats(CARDS, logs).get('MA-080'));
  assert.ok(pct(stats(CARDS, [...logs, { type: 'breakthrough', ts: 51 * H }]).get('MA-080')) >= base);
});

test('broken storage is ignored, writing exports', () => {
  assert.deepEqual(load('nope').logs, []);
  assert.match(toMarkdown(CARDS, [{ type: 'result', id: 'MA-061', ok: true, ts: 0, text: '한 줄' }]), /한 줄/);
});
