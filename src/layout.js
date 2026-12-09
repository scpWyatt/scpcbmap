// Port of the layout part of CreateMap() (Source Code/Map_Core.bb) and of the seed-only
// rolls in InitNewGame() (Source Code/Loading_Core.bb), SCP:CB Ultimate Edition
// Reborn v2.2 Beta. Variable names follow the BlitzBasic source.
//
// This file stops before the first CreateRoom() call: everything here depends only on
// the seed. ROOM2 and ROOM4 angles and filler rooms are rolled while rooms are being
// created, after FillRoom() has consumed random numbers, so they are not decided here.

import { BlitzRandom, f32, generateSeedNumber, idiv } from './blitz.js';

export const MAP_GRID_SIZE = 21;
export const ROOM1 = 0;
export const ROOM2 = 1;
export const ROOM2C = 2;
export const ROOM3 = 3;
export const ROOM4 = 4;
export const SHAPE_NAMES = ['ROOM1', 'ROOM2', 'ROOM2C', 'ROOM3', 'ROOM4'];
export const ZONE_NAMES = ['LCZ', 'HCZ', 'EZ'];

const MapGrid_NoTile = 0;
const MapGrid_Tile = 1;
const MapGrid_CheckpointTile = 255;
const ZONEAMOUNT = 3;
const G = MAP_GRID_SIZE;

// TSS Min/Max/Clamp are float functions (fmin/fmax/std::clamp on floats).
const Min = (a, b) => Math.min(f32(a), f32(b));
const Max = (a, b) => Math.max(f32(a), f32(b));
const Clamp = (v, lo, hi) => Math.min(Math.max(f32(v), f32(lo)), f32(hi));
const Floor = (v) => Math.floor(f32(v));

// Math_Core.bb: GetZone%(y%) = Min(Floor(Float(MapGridSize - y) / MapGridSize * ZONEAMOUNT), ZONEAMOUNT - 1)
export function getZone(y) {
  return Min(Floor(f32(f32(f32(G - y) / G) * ZONEAMOUNT)), ZONEAMOUNT - 1);
}

// The Zone argument CreateMap() passes to CreateRoom() (1 = LCZ, 2 = HCZ, 3 = EZ).
// It uses its own thresholds, so grid row 14 is counted as HCZ by GetZone() for
// SetRoom() but its rooms are created with Zone 1 (LCZ).
export function createRoomZone(y) {
  if (y < idiv(G, 3) + 1) return 3;
  if (y < f32(G * f32(2.0 / 3.0))) return 2;
  return 1;
}

// Hand-placed rooms, in the order CreateMap() calls SetRoom(). "LCZ_ROOM3" is the
// Select Rand(3) block.
const FORCED_LCZ_1 = [
  [0, ROOM1, 'cont1_173', 0.0],
  [0, ROOM1, 'cont1_005', 0.15],
  [0, ROOM1, 'room1_storage', 0.35],
  [0, ROOM1, 'cont1_914', 0.5],
  [0, ROOM1, 'cont1_205', 0.65],
  [0, ROOM2, 'room2_closets', 0.0],
  [0, ROOM2, 'room2_test_lcz', 0.1],
  [0, ROOM2, 'cont2_427_714_860_1025', 0.2],
  [0, ROOM2, 'room2_storage', 0.3],
  [0, ROOM2, 'room2_gw_2', 0.4],
  [0, ROOM2, 'cont2_012', 0.5],
  [0, ROOM2, 'room2_sl', 0.55],
  [0, ROOM2, 'cont2_500_1499', 0.6],
  [0, ROOM2, 'room2_closets_2', 0.675],
  [0, ROOM2, 'cont2_1123', 0.75],
  [0, ROOM2, 'room2_js', 0.85],
  [0, ROOM2, 'room2_elevator', 0.9],
  [0, ROOM2C, 'cont2c_066_1162_arc', 0.0],
  [0, ROOM2C, 'room2c_gw_lcz', 0.5],
];
const LCZ_ROOM3_ORDERS = {
  1: [['room3_storage', 0.2], ['cont3_513', 0.5], ['cont3_372', 0.8]],
  2: [['cont3_372', 0.2], ['cont3_513', 0.5], ['room3_storage', 0.8]],
  3: [['cont3_372', 0.2], ['room3_storage', 0.5], ['cont3_513', 0.8]],
};
const FORCED_REST = [
  [0, ROOM4, 'room4_ic', 0.3],
  [1, ROOM1, 'cont1_079', 0.15],
  [1, ROOM1, 'cont1_106', 0.3],
  [1, ROOM1, 'cont1_035', 0.45],
  [1, ROOM1, 'cont1_895', 0.7],
  [1, ROOM2, 'room2_nuke', 0.1],
  [1, ROOM2, 'cont2_409', 0.15],
  [1, ROOM2, 'room2_mt', 0.25],
  [1, ROOM2, 'cont2_008', 0.35],
  [1, ROOM2, 'room2_tesla_2_hcz', 0.45],
  [1, ROOM2, 'room2_shaft', 0.5],
  [1, ROOM2, 'cont2_049', 0.6],
  [1, ROOM2, 'room2_test_hcz', 0.7],
  [1, ROOM2, 'room2_servers_hcz', 0.9],
  [1, ROOM2C, 'cont2c_096', 0.5],
  [1, ROOM3, 'cont3_009', 0.2],
  [1, ROOM3, 'cont3_966', 0.8],
  [1, ROOM4, 'room4_gw', 0.3],
  [2, ROOM1, 'gate_b_entrance', 1.0],
  [2, ROOM1, 'gate_a_entrance', 1.0],
  [2, ROOM1, 'room1_cmr', 1.0],
  [2, ROOM1, 'room1_lifts', 0.0],
  [2, ROOM2, 'room2_scientists', 0.1],
  [2, ROOM2, 'room2_cafeteria', 0.2],
  [2, ROOM2, 'room2_6_ez', 0.25],
  [2, ROOM2, 'room2_office_3', 0.3],
  [2, ROOM2, 'room2_servers_ez', 0.4],
  [2, ROOM2, 'room2_office', 0.5],
  [2, ROOM2, 'room2_office_2', 0.55],
  [2, ROOM2, 'cont2_860_1', 0.6],
  [2, ROOM2, 'room2_medibay', 0.7],
  [2, ROOM2, 'room2_scientists_2', 0.8],
  [2, ROOM2, 'room2_ic', 0.9],
  [2, ROOM2C, 'room2c_ec', 0.0],
  [2, ROOM2C, 'room2c_research', 0.0],
  [2, ROOM3, 'room3_2_ez', 0.3],
  [2, ROOM3, 'room3_office', 0.5],
  [2, ROOM3, 'room3_3_ez', 0.7],
];

// KEY2_SPAWNRATE -> room that gets the White Key (Map_Rooms_Core.bb FillRoom cases,
// and UpdateEvent_Room2_Storage in Event_Scripts_Core.bb for 5).
export const WHITE_KEY_ROOMS = {
  1: 'cont1_173',
  2: 'room2_gw_2',
  3: 'room2_closets',
  4: 'cont2c_066_1162_arc',
  5: 'room2_storage',
  6: 'cont2_1123',
};

const CODE_DR_HARP = 7816;
const CODE_DR_L = 2411;
const CODE_CONT1_035 = 5731;

// InitNewGame(): SeedRnd(GenerateSeedNumber(RandomSeed)), then these rolls.
export function initNewGameRolls(seed) {
  const rng = new BlitzRandom(generateSeedNumber(seed));
  const chance005 = rng.rand(3);
  const key2SpawnRate = rng.rand(6);
  let maynard = 0;
  for (let i = 0; i <= 3; i++) {
    // Rand(9) * (10 ^ i): float power, exact here
    maynard = maynard + rng.rand(9) * 10 ** i;
  }
  if (maynard === CODE_DR_HARP || maynard === CODE_CONT1_035 || maynard === CODE_DR_L) maynard += 1;
  const fix = (c) => (c < 1000 ? c + 1000 : c);
  return {
    chance005,
    key2SpawnRate,
    codes: {
      drMaynard: maynard,
      cmr: fix((maynard * 2) % 10000),
      maintenanceTunnels: fix((maynard * 3) % 10000),
      drGears: fix((maynard * 4) % 10000),
    },
    fixedCodes: { drHarp: CODE_DR_HARP, drL: CODE_DR_L, cont1_035: CODE_CONT1_035 },
  };
}

// Options (for tests only):
//   checkBounds    throw if the generator reads or writes outside Grid%[]
//   exactSetRoom   compute SetRoom()'s RoomPosWeight * (MaxPos - MinPos) without float32
//                  rounding, to find seeds where the two differ
export function generateLayout(seed, { checkBounds = false, exactSetRoom = false } = {}) {
  const transition = [Floor(G * f32(2.0 / 3.0)) + 1, Floor(G * f32(1.0 / 3.0)) + 1];
  const rng = new BlitzRandom(generateSeedNumber(seed));

  // Field Grid%[PowTwo(MapGridSize + 1)]
  const SIZE = (G + 1) * (G + 1);
  const grid = new Int32Array(SIZE);
  const gi = (i) => {
    if (checkBounds && (i < 0 || i >= SIZE)) throw new Error(`grid index ${i} out of range`);
    return grid[i];
  };
  const at = (x, y) => gi(x + y * G);
  const set = (x, y, v) => {
    const i = x + y * G;
    if (checkBounds && (i < 0 || i >= SIZE)) throw new Error(`grid index ${i} out of range`);
    grid[i] = v;
  };
  const m1 = (x, y) => Min(at(x, y), 1);

  let x = idiv(G, 2);
  let y = G - 2;
  let i;
  let x2;
  let y2;
  let width;
  let height;
  let tempHeight;
  let yHallways;
  let temp = 0;

  for (i = y; i <= G - 1; i++) set(x, i, MapGrid_Tile);

  do {
    x2 = Floor(G * f32(0.6));
    width = rng.rand(x2, Floor(G * f32(0.85)));

    if (x > x2) {
      width = -width;
    } else if (x > Floor(G * f32(0.4))) {
      x = x - idiv(width, 2);
    }

    // Make sure the hallway doesn't go outside the array
    if (x + width > G - 3) {
      width = G - 3 - x;
    } else if (x + width < 2) {
      width = -x + 2;
    }

    x = Min(x, x + width);
    width = Math.abs(width);
    for (i = x; i <= x + width; i++) {
      const ix = Min(i, G);
      set(ix, y, MapGrid_Tile);
    }

    height = rng.rand(3, 4);
    if (y - height < 1) height = y - 1;

    yHallways = rng.rand(4, 5);

    if (getZone(y - height) !== getZone(y - height + 1)) height = height - 1;

    for (i = 1; i <= yHallways; i++) {
      x2 = Clamp(rng.rand(x, x + width - 1), 2, G - 2);
      while (at(x2, y - 1) || at(x2 - 1, y - 1) || at(x2 + 1, y - 1)) x2 = x2 + 1;

      if (x2 < x + width) {
        if (i === 1) {
          tempHeight = height;
          if (rng.rand(2) === 1) x2 = x;
          else x2 = x + width;
        } else {
          tempHeight = rng.rand(height);
        }

        for (y2 = y - tempHeight; y2 <= y; y2++) {
          if (getZone(y2) !== getZone(y2 + 1)) set(x2, y2, MapGrid_CheckpointTile);
          else set(x2, y2, MapGrid_Tile);
        }
        if (tempHeight === height) temp = x2;
      }
    }
    x = temp;
    y = y - height;
  } while (!(y < 2));

  // RoomAmount%(ROOM4 + 1, ZONEAMOUNT)
  const RoomAmount = Array.from({ length: ROOM4 + 2 }, () => new Array(ZONEAMOUNT + 1).fill(0));

  // Count the amount of rooms
  for (y = 1; y <= G - 1; y++) {
    const zone = getZone(y);
    for (x = 1; x <= G - 1; x++) {
      if (at(x, y) > MapGrid_NoTile) {
        temp = m1(x + 1, y) + m1(x - 1, y) + m1(x, y + 1) + m1(x, y - 1);
        if (at(x, y) !== MapGrid_CheckpointTile) set(x, y, temp);
        switch (at(x, y)) {
          case 1:
            RoomAmount[ROOM1][zone]++;
            break;
          case 2:
            if (m1(x + 1, y) + m1(x - 1, y) === 2) RoomAmount[ROOM2][zone]++;
            else if (m1(x, y + 1) + m1(x, y - 1) === 2) RoomAmount[ROOM2][zone]++;
            else RoomAmount[ROOM2C][zone]++;
            break;
          case 3:
            RoomAmount[ROOM3][zone]++;
            break;
          case 4:
            RoomAmount[ROOM4][zone]++;
            break;
        }
      }
    }
  }

  let placed;
  let yMin;
  let yMax;
  let xMin;
  let xMax;

  // Force more ROOM1 (if needed)
  for (i = 0; i <= 2; i++) {
    temp = -RoomAmount[ROOM1][i] + 5;
    if (temp > 0) {
      yMin = i === 2 ? 1 : transition[i];
      yMax = i === 0 ? G - 2 : transition[i - 1] - 1;
      xMin = 1;
      xMax = G - 2;
      outer1: for (y = yMin; y <= yMax; y++) {
        for (x = xMin; x <= xMax; x++) {
          if (at(x, y) === MapGrid_NoTile) {
            if (m1(x + 1, y) + m1(x - 1, y) + m1(x, y + 1) + m1(x, y - 1) === 1) {
              if (at(x + 1, y)) {
                x2 = x + 1;
                y2 = y;
              } else if (at(x - 1, y)) {
                x2 = x - 1;
                y2 = y;
              } else if (at(x, y + 1)) {
                x2 = x;
                y2 = y + 1;
              } else if (at(x, y - 1)) {
                x2 = x;
                y2 = y - 1;
              }

              placed = false;
              const v = at(x2, y2);
              if (v > 1 && v < 4 && (y < yMax || y2 < y || i === 0)) {
                switch (v) {
                  case 2:
                    if (m1(x2 + 1, y2) + m1(x2 - 1, y2) === 2) {
                      RoomAmount[ROOM2][i]--;
                      RoomAmount[ROOM3][i]++;
                      placed = true;
                    } else if (m1(x2, y2 + 1) + m1(x2, y2 - 1) === 2) {
                      RoomAmount[ROOM2][i]--;
                      RoomAmount[ROOM3][i]++;
                      placed = true;
                    }
                    break;
                  case 3:
                    RoomAmount[ROOM3][i]--;
                    RoomAmount[ROOM4][i]++;
                    placed = true;
                    break;
                }

                if (placed) {
                  set(x2, y2, at(x2, y2) + 1);
                  set(x, y, MapGrid_Tile);
                  RoomAmount[ROOM1][i]++;
                  temp = temp - 1;
                }
              }
            }
          }
          if (temp === 0) break outer1;
        }
      }
    }
  }

  // Force more ROOM4 and ROOM2C
  for (i = 0; i <= 2; i++) {
    yMin = i === 2 ? 2 : transition[i];
    yMax = i === 0 ? G - 2 : transition[i - 1] - 2;
    xMin = 1;
    xMax = G - 2;

    if (RoomAmount[ROOM4][i] < 2) {
      // We want at least two ROOM4
      temp = 0;
      outer4: for (y = yMin; y <= yMax; y++) {
        for (x = xMin; x <= xMax; x++) {
          if (at(x, y) === 3) {
            // Select False: first case whose expression is false
            if (!(at(x + 1, y) || at(x + 1, y + 1) || at(x + 1, y - 1) || at(x + 2, y) || x === xMax)) {
              set(x + 1, y, 1);
              temp = 1;
            } else if (!(at(x - 1, y) || at(x - 1, y + 1) || at(x - 1, y - 1) || at(x - 2, y) || x === xMin)) {
              set(x - 1, y, 1);
              temp = 1;
            } else if (!(at(x, y + 1) || at(x + 1, y + 1) || at(x - 1, y + 1) || at(x, y + 2) || (i === 0 && y === yMax))) {
              set(x, y + 1, 1);
              temp = 1;
            } else if (!(at(x, y - 1) || at(x + 1, y - 1) || at(x - 1, y - 1) || at(x, y - 2) || (i < 2 && y === yMin))) {
              set(x, y - 1, 1);
              temp = 1;
            }
            if (temp === 1) {
              set(x, y, 4); // Turn this room into a ROOM4
              RoomAmount[ROOM4][i]++;
              RoomAmount[ROOM3][i]--;
              RoomAmount[ROOM1][i]++;
            }
          }
          if (temp === 1) break outer4;
        }
      }
    }

    if (RoomAmount[ROOM2C][i] < 2) {
      // We want at least two ROOM2C
      temp = 0;
      outer2c: for (y = yMax; y >= yMin; y--) {
        for (x = xMin; x <= xMax; x++) {
          if (at(x, y) === MapGrid_Tile) {
            // Select True: first case whose expression is true
            if (at(x - 1, y) > MapGrid_NoTile) {
              if (at(x + 1, y - 1) + at(x + 1, y + 1) + at(x + 2, y) === 0 && x < xMax) {
                if (at(x + 1, y - 2) + at(x + 2, y - 1) === 0 && (y > yMin || i === 2)) {
                  set(x, y, 2);
                  set(x + 1, y, 2);
                  set(x + 1, y - 1, 1);
                  temp = 1;
                } else if (at(x + 1, y + 2) + at(x + 2, y + 1) === 0 && (y < yMax || i > 0)) {
                  set(x, y, 2);
                  set(x + 1, y, 2);
                  set(x + 1, y + 1, 1);
                  temp = 1;
                }
              }
            } else if (at(x + 1, y) > MapGrid_NoTile) {
              if (at(x - 1, y - 1) + at(x - 1, y + 1) + at(x - 2, y) === 0 && x > xMin) {
                if (at(x - 1, y - 2) + at(x - 2, y - 1) === 0 && (y > yMin || i === 2)) {
                  set(x, y, 2);
                  set(x - 1, y, 2);
                  set(x - 1, y - 1, 1);
                  temp = 1;
                } else if (at(x - 1, y + 2) + at(x - 2, y + 1) === 0 && (y < yMax || i > 0)) {
                  set(x, y, 2);
                  set(x - 1, y, 2);
                  set(x - 1, y + 1, 1);
                  temp = 1;
                }
              }
            } else if (at(x, y - 1) > MapGrid_NoTile) {
              if (at(x - 1, y + 1) + at(x + 1, y + 1) + at(x, y + 2) === 0 && (y < yMax || i > 0)) {
                if (at(x - 2, y + 1) + at(x - 1, y + 2) === 0 && x > xMin) {
                  set(x, y, 2);
                  set(x, y + 1, 2);
                  set(x - 1, y + 1, 1);
                  temp = 1;
                } else if (at(x + 2, y + 1) + at(x + 1, y + 2) === 0 && x < xMax) {
                  set(x, y, 2);
                  set(x, y + 1, 2);
                  set(x + 1, y + 1, 1);
                  temp = 1;
                }
              }
            } else if (at(x, y + 1) > MapGrid_NoTile) {
              if (at(x - 1, y - 1) + at(x + 1, y - 1) + at(x, y - 2) === 0 && (y > yMin || i === 2)) {
                if (at(x - 2, y - 1) + at(x - 1, y - 2) === 0 && x > xMin) {
                  set(x, y, 2);
                  set(x, y - 1, 2);
                  set(x - 1, y - 1, 1);
                  temp = 1;
                } else if (at(x + 2, y - 1) + at(x + 1, y - 2) === 0 && x < xMax) {
                  set(x, y, 2);
                  set(x, y - 1, 2);
                  set(x + 1, y - 1, 1);
                  temp = 1;
                }
              }
            }
            if (temp === 1) {
              RoomAmount[ROOM2C][i]++;
              RoomAmount[ROOM2][i]++;
            }
          }
          if (temp === 1) break outer2c;
        }
      }
    }
  }

  let MaxRooms = RoomAmount[ROOM1][0] + RoomAmount[ROOM1][1] + RoomAmount[ROOM1][2];
  for (const shape of [ROOM2, ROOM2C, ROOM3, ROOM4]) {
    MaxRooms = Max(MaxRooms, RoomAmount[shape][0] + RoomAmount[shape][1] + RoomAmount[shape][2]);
  }

  // Dim MapRoom$(ROOM4 + 1, MaxRooms)
  const MapRoom = Array.from({ length: ROOM4 + 2 }, () => new Array(MaxRooms + 1).fill(''));
  const setRoomLog = [];

  function SetRoom(RoomZone, RoomType, RoomName, RoomPosWeight) {
    let MinPos = 0;
    for (let zone = 0; zone <= RoomZone - 1; zone++) MinPos = MinPos + RoomAmount[RoomType][zone];
    const MaxPos = MinPos + RoomAmount[RoomType][RoomZone] - 1;
    if (MaxPos < MinPos) {
      setRoomLog.push({ name: RoomName, zone: RoomZone, shape: RoomType, placed: false });
      return false;
    }
    RoomPosWeight = Clamp(f32(RoomPosWeight), 0.0, 1.0);
    const product = RoomPosWeight * (MaxPos - MinPos);
    const RoomPos = MinPos + (exactSetRoom ? Math.floor(product) : Floor(f32(product)));
    if (MapRoom[RoomType][RoomPos] === '') {
      MapRoom[RoomType][RoomPos] = RoomName;
      setRoomLog.push({ name: RoomName, zone: RoomZone, shape: RoomType, placed: true, pos: RoomPos });
      return true;
    }
    const Temp = Max(MaxPos - RoomPos, RoomPos - MinPos);
    for (let Offset = 1; Offset <= Temp; Offset++) {
      if (RoomPos + Offset <= MaxPos && MapRoom[RoomType][RoomPos + Offset] === '') {
        MapRoom[RoomType][RoomPos + Offset] = RoomName;
        setRoomLog.push({ name: RoomName, zone: RoomZone, shape: RoomType, placed: true, pos: RoomPos + Offset });
        return true;
      }
      if (RoomPos - Offset >= MinPos && MapRoom[RoomType][RoomPos - Offset] === '') {
        MapRoom[RoomType][RoomPos - Offset] = RoomName;
        setRoomLog.push({ name: RoomName, zone: RoomZone, shape: RoomType, placed: true, pos: RoomPos - Offset });
        return true;
      }
    }
    setRoomLog.push({ name: RoomName, zone: RoomZone, shape: RoomType, placed: false });
    return false;
  }

  for (const e of FORCED_LCZ_1) SetRoom(...e);
  const lczRoom3Order = rng.rand(3);
  for (const [name, w] of LCZ_ROOM3_ORDERS[lczRoom3Order]) SetRoom(0, ROOM3, name, w);
  for (const e of FORCED_REST) SetRoom(...e);

  // Snapshot the grid before CreateRoom() calls (the room loop reads it unchanged).
  const finalGrid = Array.from(grid);
  const rngStateBeforeRooms = rng.getState();
  const rngCallsBeforeRooms = rng.calls;

  // Walk the grid in creation order (y from MapGridSize - 1 down to 1, x from 1 to
  // MapGridSize - 2) and work out what CreateMap() hands to each CreateRoom() call.
  const tiles = [];
  const counter = [0, 0, 0, 0, 0];
  for (y = G - 1; y >= 1; y--) {
    const zone = createRoomZone(y);
    for (x = 1; x <= G - 2; x++) {
      const v = at(x, y);
      if (v === MapGrid_CheckpointTile) {
        tiles.push({
          x,
          y,
          shape: ROOM2,
          createZone: zone,
          gridZone: getZone(y),
          checkpoint: true,
          name: y > idiv(G, 2) ? 'room2_checkpoint_lcz_hcz' : 'room2_checkpoint_hcz_ez',
          forced: true,
          angle: 0, // CreateRoom() default Angle# = 0.0
          angleRoll: null,
        });
      } else if (v > MapGrid_NoTile) {
        const t = m1(x + 1, y) + m1(x - 1, y) + m1(x, y + 1) + m1(x, y - 1);
        let shape;
        let angle = null;
        let angleRoll = null; // which Rand() CreateMap() rolls for the angle
        switch (t) {
          case 1:
            shape = ROOM1;
            if (at(x, y + 1)) angle = 2;
            else if (at(x - 1, y)) angle = 3;
            else if (at(x + 1, y)) angle = 1;
            else angle = 0;
            break;
          case 2:
            if (at(x - 1, y) > MapGrid_NoTile && at(x + 1, y) > MapGrid_NoTile) {
              shape = ROOM2;
              angleRoll = { roll: 'Rand(2)', ifOne: 1, otherwise: 3 };
            } else if (at(x, y - 1) > MapGrid_NoTile && at(x, y + 1) > MapGrid_NoTile) {
              shape = ROOM2;
              angleRoll = { roll: 'Rand(2)', ifOne: 2, otherwise: 0 };
            } else {
              shape = ROOM2C;
              if (at(x - 1, y) > MapGrid_NoTile && at(x, y + 1) > MapGrid_NoTile) angle = 2;
              else if (at(x + 1, y) > MapGrid_NoTile && at(x, y + 1) > MapGrid_NoTile) angle = 1;
              else if (at(x - 1, y) > MapGrid_NoTile && at(x, y - 1) > MapGrid_NoTile) angle = 3;
              else angle = 0;
            }
            break;
          case 3:
            shape = ROOM3;
            if (!at(x, y - 1)) angle = 2;
            else if (!at(x - 1, y)) angle = 1;
            else if (!at(x + 1, y)) angle = 3;
            else angle = 0;
            break;
          case 4:
            shape = ROOM4;
            angleRoll = { roll: 'Rand(4)' };
            break;
          default:
            continue; // Select Temp has no case for 0
        }
        let name = '';
        if (counter[shape] < MaxRooms) name = MapRoom[shape][counter[shape]];
        counter[shape]++;
        tiles.push({
          x,
          y,
          shape,
          createZone: zone,
          gridZone: getZone(y),
          checkpoint: false,
          name: name || null,
          forced: !!name,
          angle: angle === null ? null : angle * 90,
          angleRoll,
        });
      }
    }
  }

  const unplaced = setRoomLog.filter((e) => !e.placed).map((e) => e.name);

  return {
    seed,
    seedNumber: generateSeedNumber(seed),
    transition,
    grid: finalGrid,
    roomAmount: RoomAmount.slice(0, ROOM4 + 1).map((r) => r.slice(0, ZONEAMOUNT)),
    maxRooms: MaxRooms,
    lczRoom3Order,
    tiles,
    unplaced,
    rngStateBeforeRooms,
    rngCallsBeforeRooms,
  };
}
