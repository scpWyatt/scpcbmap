// Checks predictions against real save files.
//
//   node tools/check-saves.js <folder or save.cb> [...]
//
// Finds every save.cb below the given folders, parses it and compares it with the
// prediction for its seed. Exit code 1 if any save differs.

import fs from 'node:fs';
import path from 'node:path';
import { parseSave } from '../src/save.js';
import { compareSave } from '../src/compare.js';

function findSaves(p, out = []) {
  const st = fs.statSync(p);
  if (st.isFile()) {
    out.push(p);
  } else {
    for (const e of fs.readdirSync(p)) findSaves(path.join(p, e), out);
  }
  return out.filter((f) => path.basename(f).toLowerCase() === 'save.cb');
}

const targets = process.argv.slice(2);
if (!targets.length) {
  console.error('usage: node tools/check-saves.js <folder or save.cb> [...]');
  process.exit(2);
}
const files = [...new Set(targets.flatMap((t) => findSaves(t)))].sort();
let passed = 0;
let failed = 0;
for (const f of files) {
  let res;
  try {
    const save = parseSave(fs.readFileSync(f));
    res = compareSave(save);
    res.parsed = `${save.bytesParsed}/${save.bytesTotal} bytes`;
  } catch (e) {
    console.log(`\n${f}\n  PARSE ERROR: ${e.message}`);
    failed++;
    continue;
  }
  const head = `${res.ok ? 'MATCH' : 'DIFF '}  seed "${res.seed}"  (${path.relative(process.cwd(), f)})`;
  console.log(`\n${head}`);
  console.log(`  version ${res.version}, ${res.difficulty}, intro ${res.introEnabled ? 'on' : 'off'}, parsed ${res.parsed}`);
  console.log(`  ${res.stats.rooms} rooms, ${res.stats.gridRooms} on the grid, ${res.stats.named} hand-placed/fixed names checked, ${res.stats.anglesChecked} angles checked`);
  for (const c of res.checks) {
    if (c.ok) continue;
    console.log(`  x ${c.what}: expected ${JSON.stringify(c.expected ?? '')} got ${JSON.stringify(c.actual ?? '')}${c.count ? ` (${c.count})` : ''}`);
    for (const d of c.detail || []) console.log(`      ${JSON.stringify(d)}`);
  }
  if (res.ok) passed++;
  else failed++;
}
console.log(`\n${passed} of ${files.length} saves match exactly${failed ? `, ${failed} differ` : ''}.`);
process.exitCode = failed ? 1 : 0;
