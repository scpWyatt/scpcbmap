// Ground-truth tests. Each one skips when its data is not available.
//
//  - Saves: every save.cb under test/fixtures/saves, and under the folders listed in
//    the SCPCB_SAVES environment variable (separated by the platform's path delimiter).
//  - seedfinder.py: upstream/ntf307-seed/seedfinder.py (NTF307/seed, not part of this
//    project) and Python 3 on PATH.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseSave } from '../src/save.js';
import { compareSave } from '../src/compare.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function findSaves(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) findSaves(p, out);
    else if (e.name.toLowerCase() === 'save.cb') out.push(p);
  }
  return out;
}

const dirs = [path.join(root, 'test', 'fixtures', 'saves'), ...(process.env.SCPCB_SAVES || '').split(path.delimiter).filter(Boolean)];
const saves = dirs.flatMap((d) => findSaves(d));

test('predictions match real save files', { skip: saves.length ? false : 'no save files found' }, () => {
  for (const f of saves) {
    const res = compareSave(parseSave(fs.readFileSync(f)));
    const failed = res.checks.filter((c) => !c.ok);
    assert.deepEqual(failed, [], `${f} (seed ${res.seed})`);
  }
});

const oracle = path.join(root, 'upstream', 'ntf307-seed', 'seedfinder.py');
let python = false;
try {
  execFileSync('python', ['--version'], { stdio: 'ignore' });
  python = true;
} catch {
  // no python
}

test('layout matches NTF307 seedfinder.py on 2000 seeds', { skip: fs.existsSync(oracle) && python ? false : 'seedfinder.py or python not available', timeout: 120000 }, () => {
  const out = execFileSync('node', [path.join(root, 'tools', 'compare-seedfinder.js'), '2000', oracle], { encoding: 'utf8' });
  assert.match(out, /mismatches:\s+0\b/);
});
