// Compares a full simulation (src/sim.js) with a parsed save (src/save.js), section by
// section, in creation order. Rooms, doors, events and the forest are compared exactly;
// item positions and angles with a small tolerance (items are physics objects and can
// settle a little before the game is saved).

import { simulate } from './sim.js';

const near = (a, b, tol) => Math.abs(a - b) <= tol;
const angleNear = (a, b, tol) => {
  const d = Math.abs((((a - b) % 360) + 540) % 360 - 180);
  return d <= tol;
};

export function simOptionsFromSave(save) {
  return {
    difficulty: save.difficulty,
    otherFactors: save.esoteric?.otherFactors,
    intro: save.rooms.some((r) => r.name === 'cont1_173_intro'),
    unlocks: {
      keter: save.achievements.includes('keter'),
      apollyon: save.achievements.includes('apollyon'),
    },
  };
}

export function collect(sim) {
  const { T, $ } = { ...sim.game, $: sim.game.$ };
  const B = sim.B;
  const list = (t) => {
    const out = [];
    for (let o = $.first(T[t]); o; o = $.next(o)) out.push(o);
    return out;
  };
  return {
    rooms: list('rooms').map((r) => ({
      templateId: r.roomtemplate.id,
      name: r.roomtemplate.name,
      angle: r.angle,
      x: r.x,
      y: r.y,
      z: r.z,
      zone: r.zone,
      forestGrid: r.fr ? Array.from(r.fr.grid.slice(0, 100)) : null,
    })),
    doors: list('doors').map((d) => ({
      frame: [B.entityx(d.frameobj, 1), B.entityy(d.frameobj, 1), B.entityz(d.frameobj, 1)],
      open: d.open,
      locked: d.locked,
      autoClose: d.autoclose,
      isAffected: d.isaffected,
    })),
    items: list('items').map((it) => ({
      name: it.name,
      position: [B.entityx(it.collider, 1), B.entityy(it.collider, 1), B.entityz(it.collider, 1)],
      yaw: B.entityyaw(it.collider, 0),
      state: it.state,
    })),
    events: list('events').map((e) => ({ eventId: e.eventid, roomX: B.entityx(e.room.obj, 0), roomZ: B.entityz(e.room.obj, 0), room: e.room.roomtemplate.name })),
    npcs: list('npcs').map((n) => ({ type: n.npctype, state2: n.state2 })),
    decals: list('decals').map((d) => ({ id: d.id, position: [B.entityx(d.obj, 1), B.entityy(d.obj, 1), B.entityz(d.obj, 1)], size: d.size })),
  };
}

export function compareSimToSave(save, sim = null) {
  if (!sim) sim = simulate(save.seed, simOptionsFromSave(save));
  const got = collect(sim);
  const sections = [];
  const section = (name, n1, n2, rows) => {
    const bad = rows.filter((r) => !r.ok);
    sections.push({ name, simCount: n1, saveCount: n2, compared: rows.length, mismatches: bad.length, firstBad: bad.slice(0, 5) });
  };

  // rooms
  {
    const rows = [];
    const n = Math.max(got.rooms.length, save.rooms.length);
    for (let i = 0; i < n; i++) {
      const a = got.rooms[i];
      const b = save.rooms[i];
      const ok = !!(a && b && a.templateId === b.templateId && a.angle === b.angle && a.x === b.x && a.y === b.y && a.z === b.z && a.zone === b.zone);
      rows.push({ i, ok, sim: a && `${a.name} ${a.angle} (${a.x},${a.z}) z${a.zone}`, save: b && `${b.name} ${b.angle} (${b.x},${b.z}) z${b.zone}` });
    }
    section('rooms', got.rooms.length, save.rooms.length, rows);
  }
  // forest grid (SCP-860-1)
  {
    const rows = [];
    save.rooms.forEach((b, i) => {
      if (!b.forestGrid) return;
      const a = got.rooms[i];
      rows.push({ i, ok: !!(a && a.forestGrid && a.forestGrid.join() === b.forestGrid.join()), room: b.name });
    });
    section('forest', rows.length, rows.length, rows);
  }
  // doors: position, and the open/auto-close rolls made at creation
  {
    const rows = [];
    const n = Math.max(got.doors.length, save.doors.length);
    for (let i = 0; i < n; i++) {
      const a = got.doors[i];
      const b = save.doors[i];
      const ok = !!(a && b && a.frame.every((v, k) => near(v, b.frame[k], 0.01)) && a.autoClose === b.autoClose);
      rows.push({ i, ok, sim: a && `${a.frame.map((v) => v.toFixed(2))} auto${a.autoClose} open${a.open}`, save: b && `${b.frame.map((v) => v.toFixed(2))} auto${b.autoClose} open${b.open}` });
    }
    section('doors', got.doors.length, save.doors.length, rows);
  }
  // items: name, x/z position and spawn yaw
  {
    const rows = [];
    const n = Math.max(got.items.length, save.items.length);
    for (let i = 0; i < n; i++) {
      const a = got.items[i];
      const b = save.items[i];
      const ok = !!(a && b && a.name === b.name && near(a.position[0], b.position[0], 0.05) && near(a.position[2], b.position[2], 0.05) && angleNear(a.yaw, b.yaw, 0.5));
      rows.push({ i, ok, sim: a && `${a.name} ${a.position[0].toFixed(2)},${a.position[2].toFixed(2)} yaw ${a.yaw.toFixed(1)}`, save: b && `${b.name} ${b.position[0].toFixed(2)},${b.position[2].toFixed(2)} yaw ${b.yaw.toFixed(1)}` });
    }
    section('items', got.items.length, save.items.length, rows);
  }
  // events: which event in which room, in order
  {
    const rows = [];
    const n = Math.max(got.events.length, save.events.length);
    for (let i = 0; i < n; i++) {
      const a = got.events[i];
      const b = save.events[i];
      const ok = !!(a && b && a.eventId === b.eventId && near(a.roomX, b.roomX, 0.001) && near(a.roomZ, b.roomZ, 0.001));
      rows.push({ i, ok, sim: a && `${a.eventId} @${a.roomX},${a.roomZ} ${a.room}`, save: b && `${b.eventId} @${b.roomX},${b.roomZ}` });
    }
    section('events', got.events.length, save.events.length, rows);
  }
  // decals: id and position (rolled after SCP-106's timer)
  {
    const rows = [];
    const n = Math.max(got.decals.length, save.decals.length);
    for (let i = 0; i < n; i++) {
      const a = got.decals[i];
      const b = save.decals[i];
      const ok = !!(a && b && a.id === b.id && near(a.position[0], b.position[0], 0.01) && near(a.position[2], b.position[2], 0.01));
      rows.push({ i, ok, sim: a && `${a.id} ${a.position.map((v) => v.toFixed(2))}`, save: b && `${b.id} ${b.position.map((v) => v.toFixed(2))}` });
    }
    section('decals', got.decals.length, save.decals.length, rows);
  }
  // SCP-106's timer (NPC State2 when created; it counts down while playing)
  const a106 = got.npcs.find((n) => n.type === 7);
  const b106 = save.npcs.find((n) => n.type === 7);
  return { seed: save.seed, sections, timer106: { sim: a106?.state2, save: b106?.state2 }, sim, got };
}
