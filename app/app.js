import { OFF_GRID_ROOMS, randomSeedLikeGame, fillerCandidates, normalizeSeed } from '../src/generator.js';
import { FLOORPLANS } from '../src/data/floorplans.js';

const $ = (id) => document.getElementById(id);
const SVG_NS = 'http://www.w3.org/2000/svg';
const SVG_TAGS = new Set(['svg', 'g', 'rect', 'line', 'text', 'circle', 'path', 'polygon', 'defs', 'pattern', 'filter',
  'feGaussianBlur', 'feMerge', 'feMergeNode', 'title']);

// ---------------------------------------------------------------- constants
const X_MIN = 1;
const X_MAX = 19;
const Y_MIN = 1;
const Y_MAX = 20;
const CELL = 40;
const LEFT = 46;
const TOP = 22;
const PAD = 8;
const COLS = X_MAX - X_MIN + 1;
const ROWS = Y_MAX - Y_MIN + 1;
// Debug Mode map orientation: screen column = MapGridSize - 1 - x, screen row = y.
const px = (x) => LEFT + (X_MAX - x) * CELL;
const py = (y) => TOP + (y - Y_MIN) * CELL;

const SHORT = {
  cont1_173: '173', cont1_005: '005', room1_storage: 'Stor1', cont1_914: '914', cont1_205: '205',
  room2_closets: 'Clos', room2_test_lcz: 'Test', cont2_427_714_860_1025: '427+', room2_storage: 'Stor2',
  room2_gw_2: 'GW2', cont2_012: '012', room2_sl: 'SL', cont2_500_1499: '500+', room2_closets_2: 'Clos2',
  cont2_1123: '1123', room2_js: 'JS', room2_elevator: 'Elev', cont2c_066_1162_arc: '066+', room2c_gw_lcz: 'GWc',
  room3_storage: 'Stor3', cont3_513: '513', cont3_372: '372', room4_ic: 'IC',
  cont1_079: '079', cont1_106: '106', cont1_035: '035', cont1_895: '895', room2_nuke: 'Nuke', cont2_409: '409',
  room2_mt: 'MT', cont2_008: '008', room2_tesla_2_hcz: 'Tsla', room2_shaft: 'Shaft', cont2_049: '049',
  room2_test_hcz: 'Test', room2_servers_hcz: 'Srv', cont2c_096: '096', cont3_009: '009', cont3_966: '966',
  room4_gw: 'GW4', gate_b_entrance: 'B', gate_a_entrance: 'A', room1_cmr: 'CMR', room1_lifts: 'Lifts',
  room2_scientists: 'Sci', room2_cafeteria: 'Cafe', room2_6_ez: '2·6', room2_office_3: 'Off3',
  room2_servers_ez: 'Srv', room2_office: 'Off1', room2_office_2: 'Off2', cont2_860_1: '860', room2_medibay: 'Med',
  room2_scientists_2: 'Sci2', room2_ic: 'IC', room2c_ec: 'EC', room2c_research: 'Res', room3_2_ez: '3·2',
  room3_office: 'OffT', room3_3_ez: '3·3', room2_gw: 'GW', room3_gw: 'GW3',
  room2_checkpoint_lcz_hcz: '', room2_checkpoint_hcz_ez: '',
};
// Labels for random rooms: room2_3_lcz -> 2·3, room2c_lcz -> 2C, room2_tesla_lcz -> Tsla
function shortLabel(name) {
  if (name in SHORT) return SHORT[name];
  if (name.includes('tesla')) return 'Tsla';
  let m = /^room(\d)(c?)_(\d+)_(lcz|hcz|ez)$/.exec(name);
  if (m) return `${m[1]}${m[2] ? 'C' : ''}·${m[3]}`;
  m = /^room(\d)(c?)_(lcz|hcz|ez)$/.exec(name);
  if (m) return `${m[1]}${m[2] ? 'C' : ''}`;
  return name.slice(0, 5);
}
const EXITS = new Set(['gate_a_entrance', 'gate_b_entrance']);
const ZONE_FULL = { LCZ: 'Light Containment', HCZ: 'Heavy Containment', EZ: 'Entrance' };
const ZONE_NUM = { LCZ: 1, HCZ: 2, EZ: 3 };
const SHAPE = {
  ROOM1: ['Dead end', 'ROOM1', 0],
  ROOM2: ['Straight', 'ROOM2', 1],
  ROOM2C: ['Corner', 'ROOM2C', 2],
  ROOM3: ['T-junction', 'ROOM3', 3],
  ROOM4: ['Four-way', 'ROOM4', 4],
};
const CODE_DOORS = [
  ['drMaynard', "Dr. Maynard's office", 'room2_scientists'],
  ['drGears', "Dr. Gears' office", 'room2_scientists'],
  ['cmr', 'CMR', 'room1_cmr'],
  ['maintenanceTunnels', 'Maintenance tunnels', 'room2_mt'],
];
const DIFF_LABEL = { safe: 'Safe', euclid: 'Euclid', keter: 'Keter', apollyon: 'Apollyon', esoteric: 'Esoteric' };

let current = null;
let selected = -1;
let query = '';

// ---------------------------------------------------------------- dom helpers
function el(tag, attrs = {}, ...children) {
  const node = SVG_TAGS.has(tag) ? document.createElementNS(SVG_NS, tag) : document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === false || v === null || v === undefined) continue;
    if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    node.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return node;
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = el('textarea', { class: 'clip', 'aria-hidden': 'true' });
    ta.value = text;
    document.body.append(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }
}

function cmdline(text, compact = false) {
  const btn = el('button', { type: 'button', class: 'key', 'aria-label': `Copy ${text}` }, 'Copy');
  btn.addEventListener('click', async () => {
    const ok = await copyText(text);
    btn.textContent = ok ? 'Copied' : 'Failed';
    btn.classList.toggle('done', ok);
    setTimeout(() => {
      btn.textContent = 'Copy';
      btn.classList.remove('done');
    }, 1400);
  });
  return el('div', { class: compact ? 'cmdline compact' : 'cmdline' }, el('code', {}, text), btn);
}

function kindOf(t) {
  if (t.name.startsWith('room2_checkpoint')) return 'cp';
  if (EXITS.has(t.name)) return 'exit';
  if (t.random && t.name.includes('tesla')) return 'tesla';
  if (t.random) return 'random';
  return 'room';
}

function fmtTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds - m * 60);
  return s === 60 ? `${m + 1} min 0 s` : `${m} min ${s} s`;
}

// ---------------------------------------------------------------- settings
const SETTINGS_KEY = 'scpcb-ue-seedmap:settings';
const DEFAULTS = {
  difficulty: 'euclid',
  otherFactors: 1,
  aggressiveNPCs: false,
  intro: false,
  debugMode: false,
  unlocks: { keter: false, apollyon: false, snav: false, ereader: false },
};
let settings = loadSettings();

function loadSettings() {
  try {
    const s = JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null');
    if (s) return { ...DEFAULTS, ...s, unlocks: { ...DEFAULTS.unlocks, ...(s.unlocks || {}) } };
  } catch {
    // storage unavailable
  }
  return structuredClone(DEFAULTS);
}

function saveSettings() {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // storage unavailable
  }
}

function settingsToForm() {
  $('set-difficulty').value = settings.difficulty;
  $('set-otherfactors').value = String(settings.otherFactors);
  $('set-aggressive').checked = settings.aggressiveNPCs;
  $('set-intro').checked = settings.intro;
  $('set-debug').checked = settings.debugMode;
  $('set-keter').checked = settings.unlocks.keter;
  $('set-apollyon').checked = settings.unlocks.apollyon;
  $('set-snav').checked = settings.unlocks.snav;
  $('set-ereader').checked = settings.unlocks.ereader;
  $('esoteric-opts').hidden = settings.difficulty !== 'esoteric';
  $('settings-summary').textContent = settingsSummary();
}

function formToSettings() {
  settings = {
    difficulty: $('set-difficulty').value,
    otherFactors: Number($('set-otherfactors').value),
    aggressiveNPCs: $('set-aggressive').checked,
    intro: $('set-intro').checked,
    debugMode: $('set-debug').checked,
    unlocks: {
      keter: $('set-keter').checked,
      apollyon: $('set-apollyon').checked,
      snav: $('set-snav').checked,
      ereader: $('set-ereader').checked,
    },
  };
  $('esoteric-opts').hidden = settings.difficulty !== 'esoteric';
  $('settings-summary').textContent = settingsSummary();
  saveSettings();
}

function settingsSummary() {
  const parts = [DIFF_LABEL[settings.difficulty]];
  parts.push(settings.intro ? 'intro on' : 'intro off');
  if (settings.debugMode) parts.push('Debug Mode');
  const u = Object.entries(settings.unlocks).filter(([, v]) => v).map(([k]) => ({ keter: 'Keter', apollyon: 'Apollyon', snav: 'S-NAV', ereader: 'E-Reader' })[k]);
  if (u.length) parts.push('unlocked: ' + u.join(', '));
  return parts.join(' · ');
}

// URL hash: #seed=...&d=euclid&i=0&g=0&u=keter,snav&of=1&ag=0
function hashFor(seed) {
  const p = new URLSearchParams();
  p.set('seed', seed);
  p.set('d', settings.difficulty);
  if (settings.difficulty === 'esoteric') {
    p.set('of', String(settings.otherFactors));
    p.set('ag', settings.aggressiveNPCs ? '1' : '0');
  }
  p.set('i', settings.intro ? '1' : '0');
  if (settings.debugMode) p.set('g', '1');
  const u = Object.entries(settings.unlocks).filter(([, v]) => v).map(([k]) => k);
  if (u.length) p.set('u', u.join(','));
  return '#' + p.toString();
}

function readHash() {
  if (!location.hash.startsWith('#')) return null;
  const p = new URLSearchParams(location.hash.slice(1));
  if (!p.has('seed')) return null;
  if (p.has('d') && DIFF_LABEL[p.get('d')]) settings.difficulty = p.get('d');
  if (p.has('of')) settings.otherFactors = Math.max(0, Math.min(3, Number(p.get('of')) || 0));
  if (p.has('ag')) settings.aggressiveNPCs = p.get('ag') === '1';
  if (p.has('i')) settings.intro = p.get('i') === '1';
  settings.debugMode = p.get('g') === '1';
  if (p.has('u') || p.has('d')) {
    const u = (p.get('u') || '').split(',');
    for (const k of Object.keys(settings.unlocks)) settings.unlocks[k] = u.includes(k);
  }
  return p.get('seed');
}

// ---------------------------------------------------------------- worker
let worker = null;
let reqId = 0;
let fallbackPredict = null;
function startWorker() {
  try {
    worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = (e) => onResult(e.data);
    worker.onerror = () => {
      worker = null;
    };
  } catch {
    worker = null;
  }
}

async function request(seed) {
  const id = ++reqId;
  $('busy').hidden = false;
  const payload = { id, seed, settings: { ...settings, otherFactors: settings.otherFactors, aggressiveNPCs: settings.aggressiveNPCs } };
  if (worker) {
    worker.postMessage(payload);
    return;
  }
  // no module workers: compute on the main thread
  if (!fallbackPredict) fallbackPredict = (await import('../src/predict.js')).predict;
  setTimeout(() => {
    try {
      onResult({ id, ok: true, result: fallbackPredict(seed, payload.settings) });
    } catch (err) {
      onResult({ id, ok: false, error: String(err) });
    }
  }, 0);
}

function onResult(msg) {
  if (msg.id !== reqId) return; // a newer request is on its way
  $('busy').hidden = true;
  if (!msg.ok) {
    $('notices').replaceChildren(el('p', { class: 'notice missing' }, el('b', {}, 'Error'), 'Could not compute this map: ', msg.error.split('\n')[0]));
    return;
  }
  render(msg.result);
}

// ---------------------------------------------------------------- navigator
function drawMap(r) {
  const svg = $('map');
  svg.replaceChildren();
  const W = LEFT + COLS * CELL + PAD;
  const H = TOP + ROWS * CELL + PAD;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.append(
    el('defs', {},
      el('pattern', { id: 'hz', width: 6, height: 6, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' },
        el('rect', { width: 6, height: 6, fill: '#1b160a' }),
        el('rect', { width: 3, height: 6, fill: '#e2ac30' })),
      el('filter', { id: 'glow', x: '-20%', y: '-20%', width: '140%', height: '140%' },
        el('feGaussianBlur', { stdDeviation: 2.2, result: 'b' }),
        el('feMerge', {}, el('feMergeNode', { in: 'b' }), el('feMergeNode', { in: 'SourceGraphic' })))),
  );
  for (const [zone, y0, y1] of [['EZ', 1, 7], ['HCZ', 8, 14], ['LCZ', 15, 20]]) {
    const top = py(y0);
    const h = (y1 - y0 + 1) * CELL;
    svg.append(el('rect', { x: LEFT, y: top, width: COLS * CELL, height: h, class: `m-band-${zone}` }));
    const cx = 13;
    const cy = top + h / 2;
    svg.append(el('text', { x: cx, y: cy, class: 'm-zone-tag', transform: `rotate(-90 ${cx} ${cy})` }, zone));
  }
  for (const y of [8, 15]) svg.append(el('line', { x1: 4, x2: LEFT + COLS * CELL, y1: py(y), y2: py(y), class: 'm-zone-rule' }));
  for (let x = X_MIN; x <= X_MAX; x++) svg.append(el('text', { x: px(x) + CELL / 2, y: TOP / 2, class: 'm-tick' }, x));
  for (let y = Y_MIN; y <= Y_MAX; y++) svg.append(el('text', { x: LEFT - 11, y: py(y) + CELL / 2, class: 'm-tick' }, y));

  const byPos = new Map(r.tiles.map((t, i) => [`${t.x},${t.y}`, i]));
  const has = (x, y) => byPos.has(`${x},${y}`);
  const dots = el('g', {});
  for (let y = Y_MIN; y <= Y_MAX; y++)
    for (let x = X_MIN; x <= X_MAX; x++) if (!has(x, y)) dots.append(el('circle', { cx: px(x) + CELL / 2, cy: py(y) + CELL / 2, r: 1.3, class: 'm-dot' }));
  svg.append(dots);

  const links = el('g', { filter: 'url(#glow)' });
  for (const t of r.tiles) {
    const cx = px(t.x) + CELL / 2;
    const cy = py(t.y) + CELL / 2;
    if (has(t.x - 1, t.y)) links.append(el('line', { x1: cx, y1: cy, x2: cx + CELL, y2: cy, class: 'm-link' }));
    if (has(t.x, t.y + 1)) links.append(el('line', { x1: cx, y1: cy, x2: cx, y2: cy + CELL, class: 'm-link' }));
  }
  svg.append(links);

  const rooms = el('g', { filter: 'url(#glow)' });
  r.tiles.forEach((t, i) => {
    const x = px(t.x);
    const y = py(t.y);
    const kind = kindOf(t);
    const isKey = r.whiteKey.inMap && t.order === r.whiteKey.roomOrder;
    const isStart = t.name === 'cont1_173';
    const g = el('g', {
      class: `m-tile m-${kind}${isKey ? ' m-key' : ''}`,
      'data-i': i,
      tabindex: i === 0 ? 0 : -1,
      role: 'button',
      'aria-label': `${t.name}${t.random ? ' (random)' : ''}, ${ZONE_FULL[t.zone]}, grid ${t.x} ${t.y}`,
    });
    g.append(el('rect', { x: x + 1, y: y + 1, width: CELL - 2, height: CELL - 2, class: 'hit' }));
    if (kind === 'cp') {
      g.append(el('rect', { x: x + 6, y: y + 13, width: CELL - 12, height: 14, class: 'node' }));
    } else {
      const label = shortLabel(t.name);
      g.append(el('rect', { x: x + 4, y: y + 8, width: CELL - 8, height: CELL - 16, class: 'node' }));
      g.append(el('text', { x: x + CELL / 2, y: y + CELL / 2 + 0.5, class: `lbl${label.length > 4 ? ' long' : ''}` }, label));
    }
    if (isKey) {
      const kx = x + CELL - 6;
      const ky = y + 7;
      g.append(el('path', { d: `M${kx} ${ky - 5}L${kx + 5} ${ky}L${kx} ${ky + 5}L${kx - 5} ${ky}Z`, class: 'm-key-mark' }));
    }
    if (isStart) g.append(el('rect', { x: x + 1, y: y + 4, width: CELL - 2, height: CELL - 8, class: 'm-start-ring' }));
    rooms.append(g);
  });
  svg.append(rooms);
  svg.append(el('g', { id: 'hl' }));
  svg.append(el('path', { id: 'sel', class: 'm-sel', d: '' }));
}

function moveSelection(i) {
  const t = current.tiles[i];
  const x = px(t.x);
  const y = py(t.y);
  const a = 9;
  const x2 = x + CELL;
  const y2 = y + CELL;
  $('sel').setAttribute('d', [`M${x} ${y + a}V${y}H${x + a}`, `M${x2 - a} ${y}H${x2}V${y + a}`, `M${x2} ${y2 - a}V${y2}H${x2 - a}`, `M${x + a} ${y2}H${x}V${y2 - a}`].join(''));
}

function select(i, { focus = false, scroll = false } = {}) {
  selected = i;
  for (const g of document.querySelectorAll('.m-tile[tabindex="0"]')) g.setAttribute('tabindex', '-1');
  const g = document.querySelector(`.m-tile[data-i="${i}"]`);
  if (g) {
    g.setAttribute('tabindex', '0');
    if (focus) g.focus({ preventScroll: true });
  }
  moveSelection(i);
  renderFile(current.tiles[i], i);
  if (scroll) {
    $('screen-scroll').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    const sc = $('screen-scroll');
    const box = g?.getBoundingClientRect();
    const view = sc.getBoundingClientRect();
    if (box && (box.left < view.left || box.right > view.right)) sc.scrollBy({ left: box.left - view.left - view.width / 2 + box.width / 2, behavior: 'smooth' });
  }
}

function neighbour(i, key) {
  const t = current.tiles[i];
  const dir = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[key];
  if (!dir) return -1;
  let best = -1;
  let bestScore = Infinity;
  current.tiles.forEach((o, j) => {
    const along = (o.x - t.x) * dir[0] + (o.y - t.y) * dir[1];
    if (along <= 0) return;
    const across = Math.abs(dir[0] ? o.y - t.y : o.x - t.x);
    const score = along + across * 3.5;
    if (score < bestScore) {
      bestScore = score;
      best = j;
    }
  });
  return best;
}

// ---------------------------------------------------------------- room file
function countList(names) {
  const m = new Map();
  for (const n of names) m.set(n, (m.get(n) || 0) + 1);
  return [...m.entries()].map(([n, c]) => (c > 1 ? `${n} ×${c}` : n));
}

function renderFile(t, i) {
  const box = $('room-file');
  box.replaceChildren();
  box.append(el('span', { class: 'file-no' }, 'No. ' + String(t.order + 1).padStart(3, '0')));
  box.append(el('h3', { class: 'file-name' }, t.name));
  if (t.descr) box.append(el('p', { class: 'file-descr' }, t.descr));

  const dl = el('dl');
  const row = (k, v, cls) => dl.append(el('dt', {}, k), el('dd', { class: cls }, v));
  row('Zone', ZONE_FULL[t.zone]);
  row('Shape', `${SHAPE[t.shape][0]} (${SHAPE[t.shape][1]})`);
  row('Grid', el('span', { class: 'data' }, `x ${t.x} · y ${t.y}`));
  row('Rotation', el('span', { class: 'data' }, `${t.angle}°`));
  if (t.random) {
    const cands = fillerCandidates(t.createZone, SHAPE[t.shape][2]);
    const c = cands.find((x) => x.name === t.name);
    row('Picked', c ? `At random: ${Math.round(c.p * 100)}% of ${ZONE_FULL[{ 1: 'LCZ', 2: 'HCZ', 3: 'EZ' }[t.createZone]].toLowerCase()} ${SHAPE[t.shape][0].toLowerCase()}s are this room` : 'At random');
  } else row('Picked', t.name.startsWith('room2_checkpoint') ? 'Checkpoint between zones' : 'Hand-placed by the map generator');
  if (t.name === 'cont1_173') row('Note', current.settings.intro ? 'After the intro you arrive here' : 'You start here', 'flag');
  if (current.whiteKey.inMap && t.order === current.whiteKey.roomOrder) row('Note', 'The White Key is here (see below)', 'flag');
  if (EXITS.has(t.name)) row('Note', 'Leads to the surface gate', 'flag');
  if (t.random && t.createZone !== ZONE_NUM[t.zone]) row('Note', 'On the zone border row: picked from Light Containment rooms', 'flag');
  if (t.movedByOverlap) row('Note', "Moved by the game's overlap fix-up", 'flag');
  box.append(dl);

  if (t.events.length) {
    box.append(el('p', { class: 'label sub-head' }, 'Events'));
    box.append(el('ul', { class: 'chips' }, ...t.events.map((e) => el('li', { class: 'chip chip-event' }, e))));
  }
  if (t.items.length) {
    box.append(el('p', { class: 'label sub-head' }, `Items at the start (${t.items.length})`));
    box.append(el('ul', { class: 'chips' }, ...countList(t.items).map((e) => el('li', { class: 'chip' }, e))));
  }
  if (t.name === 'cont2_860_1' && current.forest) {
    box.append(el('p', { class: 'label sub-head' }, "SCP-860-1's forest"));
    box.append(forestMap(current.forest.grid));
    box.append(el('p', { class: 'fine' }, 'The path through the forest, door to door, drawn the same way round as the map.'));
  }
  const first = current.rooms.find((r) => r.name === t.name);
  if (first && first.order === t.order) box.append(cmdline(`teleport ${t.name}`));
  else box.append(el('p', { class: 'muted' }, `teleport ${t.name} goes to the first ${t.name}, not this one.`));
}

function forestMap(grid) {
  const S = 14;
  const svg = el('svg', { class: 'forest', viewBox: `0 0 ${10 * S} ${10 * S}`, role: 'img', 'aria-label': 'Forest path' });
  for (let ty = 0; ty < 10; ty++)
    for (let tx = 0; tx < 10; tx++) {
      const v = grid[ty * 10 + tx];
      const x = (9 - tx) * S;
      const y = ty * S;
      svg.append(el('rect', { x: x + 1, y: y + 1, width: S - 2, height: S - 2, class: v === 3 ? 'f-door' : v > 0 ? 'f-path' : 'f-tree' }));
    }
  return svg;
}

// ---------------------------------------------------------------- facts
function roomButton(order, label) {
  const i = current.tiles.findIndex((t) => t.order === order);
  if (i < 0) return el('span', { class: 'room' }, label);
  return el('button', { type: 'button', class: 'roomlink', onclick: () => select(i, { scroll: true }) }, label);
}

function floorPlan(wk) {
  const plan = FLOORPLANS[wk.room];
  if (!plan) return null;
  const a = (wk.angle * Math.PI) / 180;
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  // room-local (x, z) -> screen, same orientation as the map: rotate by the room's yaw,
  // then mirror x and put +z downward
  const tf = (lx, lz) => [-(lx * cos - lz * sin), lx * sin + lz * cos];
  const polys = plan.rects.map(([x, z, w, h, level]) => {
    const x0 = plan.origin[0] + x * plan.cell;
    const z0 = plan.origin[1] + z * plan.cell;
    const x1 = x0 + w * plan.cell;
    const z1 = z0 + h * plan.cell;
    return { pts: [tf(x0, z0), tf(x1, z0), tf(x1, z1), tf(x0, z1)], level };
  });
  const all = polys.flatMap((p) => p.pts);
  const minX = Math.min(...all.map((p) => p[0]));
  const maxX = Math.max(...all.map((p) => p[0]));
  const minY = Math.min(...all.map((p) => p[1]));
  const maxY = Math.max(...all.map((p) => p[1]));
  const pad = 120;
  const svg = el('svg', {
    class: 'plan',
    viewBox: `${minX - pad} ${minY - pad} ${maxX - minX + 2 * pad} ${maxY - minY + 2 * pad}`,
    role: 'img',
    'aria-label': `Floor plan of ${wk.room} with the White Key spot marked`,
  });
  for (const p of polys) svg.append(el('polygon', { points: p.pts.map((q) => q.join(',')).join(' '), class: `p-l${p.level}` }));
  const r = Math.max(maxX - minX, maxY - minY) / 28;
  wk.spots.forEach((s, i) => {
    const [x, y] = tf(s.pos[0], s.pos[2]);
    if (i === wk.spotIndex) return;
    svg.append(el('circle', { cx: x, cy: y, r: r * 0.7, class: 'p-other' }));
  });
  const [kx, ky] = tf(wk.spots[wk.spotIndex].pos[0], wk.spots[wk.spotIndex].pos[2]);
  svg.append(el('path', { d: `M${kx} ${ky - r * 1.4}L${kx + r * 1.4} ${ky}L${kx} ${ky + r * 1.4}L${kx - r * 1.4} ${ky}Z`, class: 'p-key' }));
  return svg;
}

function renderFacts(r) {
  $('seed-out').textContent = r.seed;
  $('seed-number').textContent = String(r.seedNumber);
  $('count-rooms').textContent = r.tiles.length;
  $('count-hand').textContent = r.tiles.length - r.stats.random;
  $('count-random').textContent = r.stats.random;
  $('settings-line').textContent = settingsSummary();

  // White Key
  const wk = r.whiteKey;
  const box = $('white-key');
  box.replaceChildren();
  if (!wk.inMap) {
    box.append(el('p', { class: 'ledger-val' }, el('span', { class: 'room' }, wk.room), el('span', { class: 'muted' }, ' is not in this facility, so there is no White Key.')));
  } else {
    box.append(el('p', { class: 'ledger-val' }, roomButton(wk.roomOrder, wk.room), el('span', { class: 'muted' }, ` · grid ${wk.x}, ${wk.y}`)));
    const level = wk.spots[wk.spotIndex]?.level;
    const many = wk.spots.length > 1;
    // spots that share a description: say which one, as drawn (same orientation as the map)
    let which = '';
    const twins = wk.spots.filter((s) => s.text === wk.text);
    if (twins.length === 2) {
      const a = (wk.angle * Math.PI) / 180;
      const scr = (s) => [-(s.pos[0] * Math.cos(a) - s.pos[2] * Math.sin(a)), s.pos[0] * Math.sin(a) + s.pos[2] * Math.cos(a)];
      const me = scr(wk.spots[wk.spotIndex]);
      const other = scr(twins.find((s) => s !== wk.spots[wk.spotIndex]));
      const dx = me[0] - other[0];
      const dy = me[1] - other[1];
      which = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? ' The left one as drawn below.' : ' The right one as drawn below.') : dy < 0 ? ' The top one as drawn below.' : ' The bottom one as drawn below.';
    }
    box.append(
      el('p', { class: 'ledger-val key-spot' },
        many ? el('b', {}, `Spot ${wk.spotIndex + 1} of ${wk.spots.length}. `) : null,
        wk.text + which),
    );
    const plan = floorPlan(wk);
    if (plan) {
      box.append(
        el('figure', { class: 'plan-fig' }, plan,
          el('figcaption', {},
            el('span', { class: 'pl pl-key' }), 'White Key',
            many ? [el('span', { class: 'pl pl-other' }), 'other possible spots'] : null,
            el('span', { class: 'pl pl-up' }), 'higher floors are lighter')),
      );
    }
    const LEVEL_TEXT = { lower: 'Lower than the hallway floor.', raised: 'On the raised level.', upper: 'On the upper floor.' };
    if (LEVEL_TEXT[level]) box.append(el('p', { class: 'fine' }, LEVEL_TEXT[level]));
  }

  // SCP-106
  const tb = $('timer106');
  tb.replaceChildren();
  if (r.timer106) {
    const agg = r.settings.difficulty === 'keter' || r.settings.difficulty === 'apollyon' || (r.settings.difficulty === 'esoteric' && r.settings.aggressiveNPCs);
    const secs = r.timer106.seconds / (agg ? 2 : 1);
    tb.append(
      el('p', { class: 'timer' }, el('span', { class: 'digits' }, fmtTime(secs)), el('span', { class: 'timer-cap' }, 'until SCP-106 first comes for you')),
      el('p', { class: 'fine' }, `That's time spent in ordinary rooms${agg ? ', counted twice as fast because NPCs are aggressive on this difficulty' : ''}. The timer runs at half speed in some rooms, stops 20 seconds short in others, and is paused in special rooms such as SCP-173's chamber.`),
    );
  }

  $('scp005').textContent = r.scp005.text;
  $('codes').replaceChildren(
    ...CODE_DOORS.map(([k, who, where]) =>
      el('li', { class: 'keypad' }, el('span', { class: 'digits' }, String(r.codes[k]).padStart(4, '0')), el('span', { class: 'who' }, who), el('span', { class: 'where' }, where))),
  );

  const n = $('notices');
  n.replaceChildren();
  for (const w of r.warnings) n.append(el('p', { class: 'notice' }, el('b', {}, 'Note'), w));
  if (r.unplaced.length) {
    n.append(
      el('p', { class: 'notice missing' }, el('b', {}, 'Missing'), 'Not in this facility: ', ...r.unplaced.flatMap((u, k) => [k ? ', ' : '', el('code', {}, u)]),
        `. The game found no free tile of the right shape for ${r.unplaced.length === 1 ? 'it' : 'them'}.`),
    );
  }
}

// ---------------------------------------------------------------- index + search
function matches(t, q) {
  if (!q) return null;
  const hits = [];
  if (t.name.toLowerCase().includes(q) || (t.descr || '').toLowerCase().includes(q)) hits.push('name');
  for (const it of t.items) if (it.toLowerCase().includes(q)) hits.push(it);
  for (const ev of t.events) if (ev.toLowerCase().includes(q)) hits.push('event: ' + ev);
  return hits.length ? hits : null;
}

function renderIndex(r) {
  const host = $('room-index');
  host.replaceChildren();
  const q = query.trim().toLowerCase();
  let shown = 0;
  for (const zone of ['LCZ', 'HCZ', 'EZ']) {
    const rows = r.tiles
      .map((t, i) => [t, i])
      .filter(([t]) => t.zone === zone)
      .filter(([t]) => !q || matches(t, q))
      .sort(([a], [b]) => (a.random - b.random) || a.name.localeCompare(b.name) || a.order - b.order);
    if (!rows.length) continue;
    shown += rows.length;
    const tbody = el('tbody');
    for (const [t, i] of rows) {
      const tags = [];
      if (t.name === 'cont1_173') tags.push(el('span', { class: 'tag tag-start' }, 'Start'));
      if (r.whiteKey.inMap && t.order === r.whiteKey.roomOrder) tags.push(el('span', { class: 'tag tag-key' }, 'White Key'));
      if (EXITS.has(t.name)) tags.push(el('span', { class: 'tag tag-exit' }, 'Gate'));
      if (t.random) tags.push(el('span', { class: `tag tag-random${t.name.includes('tesla') ? ' tag-tesla' : ''}` }, t.name.includes('tesla') ? 'Tesla' : 'Random'));
      const hits = q ? matches(t, q).filter((h) => h !== 'name') : [];
      const first = r.rooms.find((x) => x.name === t.name);
      tbody.append(
        el('tr', {},
          el('td', { class: 'nm' },
            el('button', { type: 'button', class: 'roomlink', onclick: () => select(i, { scroll: true }) }, t.name),
            ...tags,
            t.descr ? el('span', { class: 'rdescr' }, t.descr) : null,
            hits.length ? el('span', { class: 'rhit' }, 'Has: ' + countList(hits).join(', ')) : null),
          el('td', { class: 'pos' }, `${t.x}, ${t.y}`),
          el('td', { class: 'rot' }, `${t.angle}°`),
          el('td', { class: 'cmd' }, first && first.order === t.order ? cmdline(`teleport ${t.name}`, true) : el('span', { class: 'muted small' }, 'teleport goes to the first one')),
        ),
      );
    }
    host.append(
      el('div', { class: `zone-block zone-${zone}` },
        el('h3', { class: 'zone-title' }, `${ZONE_FULL[zone]} Zone`, el('small', {}, q ? `${rows.length} matching` : `${rows.length} rooms`)),
        el('div', { class: 'table-wrap' },
          el('table', {},
            el('thead', {}, el('tr', {}, el('th', {}, 'Room'), el('th', {}, 'Grid x, y'), el('th', {}, 'Rotation'), el('th', {}, 'Console'))),
            tbody))),
    );
  }
  if (!q) {
    const off = el('tbody');
    for (const o of OFF_GRID_ROOMS.filter((x) => !x.introOnly || r.settings.intro)) {
      off.append(el('tr', {}, el('td', { class: 'nm' }, el('span', { class: 'data' }, o.name)), el('td', { colspan: 2, class: 'muted' }, o.note), el('td', { class: 'cmd' }, cmdline(`teleport ${o.name}`, true))));
    }
    host.append(
      el('div', { class: 'zone-block zone-OFF' },
        el('h3', { class: 'zone-title' }, 'Outside the grid', el('small', {}, 'always built')),
        el('div', { class: 'table-wrap' }, el('table', {}, el('thead', {}, el('tr', {}, el('th', {}, 'Room'), el('th', { colspan: 2 }, 'What'), el('th', {}, 'Console'))), off))),
    );
  }
  $('search-count').textContent = q ? `${shown} room${shown === 1 ? '' : 's'}` : '';
  if (q && !shown) host.append(el('p', { class: 'muted' }, 'No room, item or event matches.'));
  highlight(q);
}

function highlight(q) {
  const g = $('hl');
  if (!g) return;
  g.replaceChildren();
  if (!q) return;
  current.tiles.forEach((t) => {
    if (!matches(t, q)) return;
    g.append(el('rect', { x: px(t.x) + 1.5, y: py(t.y) + 1.5, width: CELL - 3, height: CELL - 3, class: 'm-hit' }));
  });
}

// ---------------------------------------------------------------- wiring
function render(r) {
  current = r;
  $('main').hidden = false;
  renderFacts(r);
  drawMap(r);
  renderIndex(r);
  const keep = selected >= 0 && selected < r.tiles.length ? selected : 0;
  select(keep);
  if (!render.centred) {
    const sc = $('screen-scroll');
    sc.scrollLeft = (sc.scrollWidth - sc.clientWidth) / 2;
    render.centred = true;
  }
  document.title = `“${r.seed}” · Facility map · SCP:CB UER v2.2 Beta`;
}

function show(input) {
  const { seed } = normalizeSeed(input);
  if (!seed) {
    $('main').hidden = true;
    return;
  }
  const hash = hashFor(seed);
  if (location.hash !== hash) history.replaceState(null, '', hash);
  request(seed);
}

$('seed-form').addEventListener('submit', (e) => {
  e.preventDefault();
  selected = -1;
  show($('seed').value);
});
$('random-seed').addEventListener('click', () => {
  $('seed').value = randomSeedLikeGame();
  selected = -1;
  show($('seed').value);
});
for (const id of ['set-difficulty', 'set-otherfactors', 'set-aggressive', 'set-intro', 'set-debug', 'set-keter', 'set-apollyon', 'set-snav', 'set-ereader']) {
  $(id).addEventListener('change', () => {
    formToSettings();
    if ($('seed').value) show($('seed').value);
  });
}
$('search').addEventListener('input', (e) => {
  query = e.target.value;
  if (current) renderIndex(current);
});

const SIZES = [['', 'Zoom in'], ['zoomed', 'Fit'], ['fit', 'Normal']];
let sizeIdx = 0;
$('zoom').addEventListener('click', (e) => {
  document.body.classList.remove('zoomed', 'fit');
  sizeIdx = (sizeIdx + 1) % SIZES.length;
  if (SIZES[sizeIdx][0]) document.body.classList.add(SIZES[sizeIdx][0]);
  e.currentTarget.textContent = SIZES[sizeIdx][1];
  if (selected >= 0) moveSelection(selected);
});

const map = $('map');
map.addEventListener('click', (e) => {
  const g = e.target.closest('.m-tile');
  if (g) select(Number(g.dataset.i), { focus: true });
});
map.addEventListener('keydown', (e) => {
  const g = e.target.closest('.m-tile');
  if (!g) return;
  const i = Number(g.dataset.i);
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    select(i, { focus: true });
    return;
  }
  const j = neighbour(i, e.key);
  if (j >= 0) {
    e.preventDefault();
    select(j, { focus: true, scroll: true });
  }
});

startWorker();
function boot() {
  const seed = readHash();
  settingsToForm();
  if (seed !== null) {
    $('seed').value = seed;
    show(seed);
  } else {
    $('seed').value = 'DONTBLINK';
    show('DONTBLINK');
  }
}
window.addEventListener('hashchange', () => {
  const seed = readHash();
  if (seed === null) return;
  settingsToForm();
  saveSettings();
  if (seed !== $('seed').value || !current || current.seed !== seed) {
    $('seed').value = seed;
    show(seed);
  }
});
boot();
