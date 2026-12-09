// Parser for save.cb files written by SaveGame() in Source Code/Save_Core.bb
// (SCP:CB Ultimate Edition Reborn v2.2 Beta). Works in Node and in the browser.
//
// Blitz file I/O is little-endian: WriteByte = 1 byte, WriteInt = int32,
// WriteFloat = float32, WriteString = int32 length followed by the bytes.
// The field order below follows SaveGame() line by line.

import { ROOM_TEMPLATES } from './data/rooms.js';
import { ANIMATED_ITEM_TEMPLATES } from './data/items.js';

const NPC_TYPE_MTF = 24; // NPCs_Core.bb: NPCTypeMTF
const MAX_NPC_EMITTERS = 18; // NPCs_Core.bb: MaxNPCEmitters
const MAX_ROOM_NPCS = 16; // Map_Core.bb: MaxRoomNPCs
const MAX_ROOM_LEVERS = 4; // Map_Core.bb: MaxRoomLevers
const MAX_ROOM_EMITTERS = 8; // Map_Core.bb: MaxRoomEmitters
const FOREST_GRID_SIZE = 10; // Map_Core.bb: ForestGridSize
const MAP_GRID_SIZE = 21; // Map_Core.bb: MapGridSize
const DIFFICULTY_NAMES = ['Safe', 'Euclid', 'Keter', 'Apollyon', 'Esoteric'];

class Reader {
  constructor(bytes) {
    this.u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    this.dv = new DataView(this.u8.buffer, this.u8.byteOffset, this.u8.byteLength);
    this.pos = 0;
  }
  need(n, what) {
    if (this.pos + n > this.u8.length) {
      throw new Error(`save.cb ended early reading ${what} at byte ${this.pos}`);
    }
  }
  byte(what = 'byte') {
    this.need(1, what);
    return this.u8[this.pos++];
  }
  int(what = 'int') {
    this.need(4, what);
    const v = this.dv.getInt32(this.pos, true);
    this.pos += 4;
    return v;
  }
  float(what = 'float') {
    this.need(4, what);
    const v = this.dv.getFloat32(this.pos, true);
    this.pos += 4;
    return v;
  }
  floats(n, what) {
    const out = [];
    for (let i = 0; i < n; i++) out.push(this.float(what));
    return out;
  }
  string(what = 'string') {
    const len = this.int(what + ' length');
    if (len < 0 || len > 1 << 20) throw new Error(`bad string length ${len} for ${what} at byte ${this.pos - 4}`);
    this.need(len, what);
    const bytes = this.u8.subarray(this.pos, this.pos + len);
    this.pos += len;
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
      return String.fromCharCode(...bytes);
    }
  }
}

export function parseSave(bytes, { stopAfter = null } = {}) {
  const r = new Reader(bytes);
  const s = { sections: {} };
  const mark = (name) => {
    s.sections[name] = r.pos;
    return stopAfter === name;
  };

  s.time = r.string('CurrentTime');
  s.date = r.string('CurrentDate');
  s.version = r.string('VersionNumber');
  s.isCustomMap = r.byte('custom map flag') !== 0;
  if (s.isCustomMap) s.customMap = r.string('custom map name');
  else s.seed = r.string('RandomSeed');
  s.difficultyName = r.string('difficulty name');
  s.saveName = r.string('save name');
  s.codes = {
    drMaynard: r.int(),
    cmr: r.int(),
    maintenanceTunnels: r.int(),
    drGears: r.int(),
  };
  s.player = {
    position: r.floats(3, 'player pos'),
    head: r.floats(3, 'head pos'),
    pitch: r.float(),
    yaw: r.float(),
  };
  r.floats(4, 'blink'); // BlinkTimer, BLINKFREQ, BlinkEffect, BlinkEffectTimer
  r.floats(2, 'blur/heal'); // BlurTimer, HealTimer
  r.byte('crouch');
  r.floats(3, 'stamina');
  r.floats(2, 'eyes');
  r.floats(2, 'injuries');
  r.floats(2, 'prev injuries');
  s.deathMsg = r.string('DeathMsg');
  r.int('funds');
  r.byte('used mastercard');
  r.float('VomitTimer');
  r.byte('Vomit');
  r.float('CameraShakeTimer');
  r.floats(2, 'camera shake');
  r.floats(2, 'light blink/flash');
  r.float('sanity');
  r.int('RefinedItems');
  r.floats(2, '714/hazmat timers');
  r.floats(2, 'I_2022');
  s.chance005 = r.byte('I_005\\ChanceToSpawn');
  r.floats(7, 'I_1025 State');
  r.floats(6, 'I_1025 FineState');
  r.float('008 timer');
  r.byte('008 revert');
  r.float('009 timer');
  r.byte('009 revert');
  r.float('409 timer');
  r.byte('409 revert');
  r.byte('035 sad');
  s.difficulty = r.byte('difficulty index');
  if (s.difficulty === 4) {
    s.esoteric = {
      aggressiveNPCs: r.byte(),
      saveType: r.byte(),
      otherFactors: r.byte(),
      inventorySlots: r.byte(),
    };
  }
  s.difficultyLabel = DIFFICULTY_NAMES[s.difficulty] ?? String(s.difficulty);
  r.float('GasMaskFogTimer');
  for (let i = 0; i < 7; i++) r.byte('wearables');
  r.byte('1499 using');
  r.floats(6, '1499 positions');
  r.floats(2, '1499 prev room');
  r.floats(2, '966');
  r.float('1048A timer');
  r.byte('1048A revert');
  r.byte('268 using');
  r.floats(2, '268 timers');
  r.byte('427 using');
  r.float('427 timer');
  r.byte('714 using');
  r.byte('294 using');
  s.seed2 = r.string('RandomSeed (second copy)');
  r.floats(2, 'SecondaryLightOn/LightVolume');
  r.byte('IsBlackOut');
  r.byte('PrevIsBlackOut');
  r.byte('RemoteDoorOn');
  r.byte('SoundTransmission');
  s.key2SpawnRate = r.byte('KEY2_SPAWNRATE');
  s.achievements = [];
  for (;;) {
    const id = r.string('achievement');
    if (id === 'EOA') break;
    s.achievements.push(id);
  }
  s.usedConsole = r.byte('UsedConsole') !== 0;
  s.mtfTimer = r.float('MTFTimer');

  // Grid: written x-major, index x + y * MapGridSize, for x, y in 0..MapGridSize.
  // Indices alias (x = 21 is the next row's x = 0), so later writes win, as in memory.
  const flat = new Array((MAP_GRID_SIZE + 1) ** 2).fill(0);
  const found = new Array((MAP_GRID_SIZE + 1) ** 2).fill(0);
  for (let x = 0; x <= MAP_GRID_SIZE; x++) {
    for (let y = 0; y <= MAP_GRID_SIZE; y++) {
      flat[x + y * MAP_GRID_SIZE] = r.byte('grid');
      found[x + y * MAP_GRID_SIZE] = r.byte('found');
    }
  }
  s.grid = flat;
  s.gridFound = found;
  if (r.byte('marker 1') !== 1) throw new Error('marker 1 not found: save layout differs from v2.2 Beta');
  if (mark('grid')) return s;

  // NPCs
  const npcCount = r.int('NPC count');
  s.npcs = [];
  for (let i = 0; i < npcCount; i++) {
    const n = {};
    n.type = r.byte('NPCType');
    n.position = r.floats(3, 'npc pos');
    n.rotation = r.floats(3, 'npc rot');
    n.state = r.float();
    n.state2 = r.float();
    n.state3 = r.float();
    n.tempState = r.float();
    n.prevState = r.int();
    n.idle = r.byte();
    n.lastSeen = r.float();
    n.currSpeed = r.float();
    n.angle = r.float();
    n.reload = r.float();
    n.iceTimer = r.float();
    n.id = r.int('npc id');
    n.targetId = r.int();
    n.enemy = r.floats(3, 'npc enemy');
    n.texture = r.string('npc texture');
    n.hasAsset = r.byte();
    if (n.hasAsset) n.assetId = r.int();
    n.hasAnim = r.byte();
    if (n.hasAnim) n.animTime = r.float();
    n.contained = r.byte();
    n.isDead = r.byte();
    n.hp = r.int();
    n.modelScale = r.float();
    n.textureId = r.byte();
    n.hideFromNVG = r.byte();
    n.teslaHit = r.byte();
    if (n.type === NPC_TYPE_MTF) n.mtfRole = r.byte();
    s.npcs.push(n);
  }
  if (r.byte('marker 2') !== 2) throw new Error('marker 2 not found after NPCs');
  if (mark('npcs')) return s;

  s.transition = [r.byte(), r.byte()];
  s.hasCustomForest = r.byte();
  const roomCount = r.int('room count');
  s.rooms = [];
  for (let i = 0; i < roomCount; i++) {
    const room = {};
    room.templateId = r.int('room template id');
    const t = ROOM_TEMPLATES[room.templateId];
    room.name = t ? t.name : `#${room.templateId}`;
    room.angle = r.int('room angle');
    room.x = r.float();
    room.y = r.float();
    room.z = r.float();
    room.found = r.byte();
    room.zone = r.int('room zone');
    room.isPlayerRoom = r.byte() !== 0;
    room.npcIds = [];
    for (let k = 0; k < MAX_ROOM_NPCS; k++) room.npcIds.push(r.int());
    room.levers = [];
    for (let k = 0; k < MAX_ROOM_LEVERS; k++) room.levers.push(r.byte());
    room.forest = r.byte('forest flag');
    if (room.forest) {
      const g = [];
      for (let k = 0; k < FOREST_GRID_SIZE * FOREST_GRID_SIZE; k++) g.push(r.byte());
      room.forestGrid = g;
      room.forestPivot = r.floats(3, 'forest pivot');
    }
    s.rooms.push(room);
  }
  if (r.byte('marker 3') !== 3) throw new Error('marker 3 not found after rooms');
  if (mark('rooms')) return s;

  const emitterCount = r.int('emitter count');
  s.emitters = [];
  for (let i = 0; i < emitterCount; i++) {
    s.emitters.push({
      position: r.floats(3),
      particleId: r.int(),
      state: r.byte(),
      emitterId: r.int(),
    });
  }
  for (let i = 0; i < roomCount; i++) for (let k = 0; k < MAX_ROOM_EMITTERS; k++) r.int('room emitter');
  for (let i = 0; i < npcCount; i++) for (let k = 0; k < MAX_NPC_EMITTERS; k++) r.int('npc emitter');

  const doorCount = r.int('door count');
  s.doors = [];
  for (let i = 0; i < doorCount; i++) {
    const d = {};
    d.frame = r.floats(3, 'door frame');
    d.open = r.byte();
    d.openState = r.float();
    d.locked = r.byte();
    d.autoClose = r.byte();
    d.obj = r.floats(5, 'door obj');
    d.obj2 = r.floats(5, 'door obj2');
    d.timer = r.float();
    d.timerState = r.float();
    d.isElevatorDoor = r.byte();
    d.mtfClose = r.byte();
    d.isAffected = r.byte();
    d.isBreak = r.byte();
    d.breakDirection = r.byte();
    s.doors.push(d);
  }
  if (r.byte('marker 4') !== 4) throw new Error('marker 4 not found after doors');
  if (mark('doors')) return s;

  const decalCount = r.int('decal count');
  s.decals = [];
  for (let i = 0; i < decalCount; i++) {
    const de = {};
    de.id = r.int();
    de.position = r.floats(3);
    de.rotation = r.floats(3);
    de.size = r.float();
    de.maxSize = r.float();
    de.alpha = r.float();
    de.fx = r.byte();
    de.blendMode = r.byte();
    de.rgb = [r.byte(), r.byte(), r.byte()];
    r.floats(4, 'decal timers');
    de.is914 = r.byte();
    s.decals.push(de);
  }
  if (mark('decals')) return s;

  const eventCount = r.int('event count');
  s.events = [];
  for (let i = 0; i < eventCount; i++) {
    s.events.push({
      eventId: r.byte('event id'),
      states: r.floats(4, 'event states'),
      roomX: r.float(),
      roomZ: r.float(),
      str: r.string('EventStr'),
    });
  }
  if (mark('events')) return s;

  const itemCount = r.int('item count');
  s.items = [];
  for (let i = 0; i < itemCount; i++) {
    const it = {};
    it.templateName = r.string('item template name');
    it.templateId = r.int();
    it.name = r.string('item name');
    it.displayName = r.string('item display name');
    it.position = r.floats(3, 'item pos');
    it.rgb = [r.byte(), r.byte(), r.byte()];
    it.alpha = r.float();
    it.pitch = r.float();
    it.yaw = r.float();
    it.state = r.floats(3, 'item states');
    it.usageTimer = r.float();
    it.picked = r.byte();
    it.explodeTimer = r.float();
    it.burned = r.byte();
    it.selected = r.byte();
    it.invSlot = r.byte();
    if (ANIMATED_ITEM_TEMPLATES.has(it.templateName)) it.animTime = r.float();
    it.invSlots = r.byte();
    it.id = r.int();
    it.customInvImg = r.byte();
    s.items.push(it);
  }
  if (mark('items')) return s;

  s.bytesParsed = r.pos;
  s.bytesTotal = r.u8.length;
  return s;
}

// Grid coordinates of a room created by CreateMap() (x = gridX * 8, z = gridY * 8).
export function roomGridPos(room) {
  const gx = room.x / 8;
  const gy = room.z / 8;
  if (room.y !== 0 || !Number.isInteger(gx) || !Number.isInteger(gy)) return null;
  if (gx < 0 || gx > 20 || gy < 0 || gy > 20) return null;
  return { x: gx, y: gy };
}
