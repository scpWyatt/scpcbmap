// Full-simulation checks against real game saves (test/fixtures/saves, saved right after
// starting a new game). Everything the page shows has to match exactly.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseSave } from '../src/save.js';
import { compareSimToSave } from '../src/compare-sim.js';
import { predict } from '../src/predict.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = path.join(root, 'test', 'fixtures', 'saves');
const saves = fs.existsSync(dir) ? fs.readdirSync(dir).filter((d) => fs.existsSync(path.join(dir, d, 'save.cb'))) : [];

// Items an event creates during the first seconds of play (not at generation time).
const MADE_DURING_PLAY = new Set(['Document SCP-789-J']);

for (const name of saves) {
  test(`simulation matches save ${name}`, { timeout: 60000 }, () => {
    const save = parseSave(fs.readFileSync(path.join(dir, name, 'save.cb')));
    const r = compareSimToSave(save);
    const sec = Object.fromEntries(r.sections.map((s) => [s.name, s]));
    for (const k of ['rooms', 'forest', 'doors', 'events']) {
      assert.equal(sec[k].mismatches, 0, `${k}: ${JSON.stringify(sec[k].firstBad)}`);
      assert.equal(sec[k].simCount, sec[k].saveCount, `${k} count`);
    }
    assert.equal(r.timer106.sim, r.timer106.save, 'SCP-106 timer');
    // items: every generated item matches; the save may have extra ones made during play
    const items = sec.items;
    const extra = save.items.slice(items.simCount);
    assert.ok(extra.every((it) => MADE_DURING_PLAY.has(it.name)), `unexpected extra items: ${extra.map((i) => i.name)}`);
    assert.equal(items.mismatches, extra.length, `items: ${JSON.stringify(items.firstBad)}`);
  });
}

test('settings: difficulty and intro never change the rooms; Debug Mode and profile unlocks do', { timeout: 60000 }, () => {
  const sig = (r) => r.rooms.filter((x) => x.onGrid).map((x) => x.name + ':' + x.angle).join();
  const base = predict('settings1', { difficulty: 'euclid' });
  assert.equal(sig(predict('settings1', { difficulty: 'apollyon' })), sig(base));
  assert.equal(sig(predict('settings1', { difficulty: 'euclid', intro: true })), sig(base));
  assert.notEqual(sig(predict('settings1', { difficulty: 'euclid', debugMode: true })), sig(base));
  assert.notEqual(sig(predict('settings1', { difficulty: 'euclid', unlocks: { apollyon: true } })), sig(base));
});

test('the overlap fix-up never moves a room (room boxes are computed without position)', { timeout: 60000 }, () => {
  for (const seed of ['ov1', 'ov2', 'ov3']) {
    const r = predict(seed, {});
    assert.deepEqual(r.rooms.filter((x) => x.movedByOverlap).map((x) => x.name), []);
  }
});
