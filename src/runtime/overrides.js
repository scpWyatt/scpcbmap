// Hand-written replacements for a few game functions (see OVERRIDES in tools/build-game.js).
// Each is either UI/rendering code or a loader whose data comes from src/data.

import { RMESH, RMESH_FIELDS } from '../data/rmesh.js';

const F = Math.fround;

export function createOverrides(rt) {
  const noop = () => 0;
  const O = {
    // UI / rendering. RenderLoading() restores the random seed on every exit path.
    renderloading: noop,
    updateloadingcontinuous: noop,
    catcherrors: noop,
    initlauncher: noop,
    playstartupvideos: noop,
    updateerrormessages: noop,
    loadfonts: noop,
    initloadingscreens: noop,
    initmainmenuassets: noop,
    deinitmainmenuassets: noop,
    applygraphicoptions: noop,
    graphics3dex: noop,
    resizeimageex: (img) => img || rt.eng.handle(),
    scaleimageex: (img) => img || rt.eng.handle(),
    setfontex: noop,
    // Per-frame and rendering work at the end of InitNewGame(). They run after SCP-106's
    // timer is rolled, and LoadEvents() reseeds before choosing events.
    updatenpcs: noop,
    raycastitems: noop,
    resetrender: noop,
    generatereflectionprobes: noop,

    // LoadRMesh(): builds the entity hierarchy the game builds (OBJ with children
    // [pivot, drawn mesh, hidden mesh, pivot, pivot, collision pivot]) and, for room
    // templates, the Temp* point entities from src/data/rmesh.js.
    loadrmesh(file, rtpl) {
      const { eng } = rt;
      const obj = eng.create('pivot');
      eng.create('pivot', obj);
      const opaque = eng.create('mesh', obj);
      eng.create('mesh', obj);
      eng.create('pivot', obj);
      eng.create('pivot', obj);
      eng.create('pivot', obj);
      const key = file.replace(/\//g, '\\').toLowerCase();
      const data = RMESH[key];
      if (data) eng.get(opaque).bounds = { min: data.full.slice(0, 3), max: data.full.slice(3, 6) };
      if (rtpl && data) {
        const { T, $ } = rt.game;
        for (const [type, fields] of Object.entries(RMESH_FIELDS)) {
          for (const values of data[type] || []) {
            const o = $.newObj(T[type]);
            fields.forEach((f, i) => {
              if (f in o) o[f] = values[i];
            });
            o.roomtemplate = rtpl;
          }
        }
      } else if (rtpl && !data) throw new Error(`no rmesh data for ${file}`);
      return obj;
    },

    // CalculateRoomTemplateExtents(): GetMeshExtents(GetChild(OBJ, 2), 1590) then
    // GetMeshExtents(GetChild(OBJ, 2)), from precomputed vertex extents.
    calculateroomtemplateextents(r) {
      const data = RMESH[r.objpath.replace(/\//g, '\\').toLowerCase()];
      if (!data) throw new Error(`no rmesh data for ${r.objpath}`);
      const set = (prefix, e) => {
        const [minx, miny, minz, maxx, maxy, maxz] = e;
        r[prefix + 'minx'] = minx;
        r[prefix + 'miny'] = miny;
        r[prefix + 'minz'] = minz;
        r[prefix + 'maxx'] = maxx;
        r[prefix + 'maxy'] = maxy;
        r[prefix + 'maxz'] = maxz;
        r[prefix + 'midx'] = F(F(minx + maxx) / 2);
        r[prefix + 'midy'] = F(F(miny + maxy) / 2);
        r[prefix + 'midz'] = F(F(minz + maxz) / 2);
        return { minx, miny, minz, maxx, maxy, maxz };
      };
      set('bounds', data.limited);
      const e = set('', data.full);
      const G = rt.game.G;
      G.mesh_minx = e.minx;
      G.mesh_miny = e.miny;
      G.mesh_minz = e.minz;
      G.mesh_maxx = e.maxx;
      G.mesh_maxy = e.maxy;
      G.mesh_maxz = e.maxz;
      G.mesh_midx = r.midx;
      G.mesh_midy = r.midy;
      G.mesh_midz = r.midz;
      G.mesh_magx = F(e.maxx - e.minx);
      G.mesh_magy = F(e.maxy - e.miny);
      G.mesh_magz = F(e.maxz - e.minz);
      return 0;
    },
  };
  return O;
}
