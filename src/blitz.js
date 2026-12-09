// Blitz3D runtime semantics needed by the map generator.
//
// Sources:
//  - bbruntime/bbmath.cpp (Blitz3D and the Blitz3D TSS fork): Park-Miller RNG,
//    Rnd / Rand / SeedRnd / RndSeed.
//  - bbruntime_dll.cpp (TSS): the runtime sets the x87 FPU to 24-bit precision with
//    round-to-nearest, so every float operation rounds to float32, and the compiled
//    float -> int cast (fistp) rounds half to even.
//  - Math_Core.bb: GenerateSeedNumber.

export const f32 = Math.fround;

const RND_A = 48271;
const RND_M = 2147483647;
const RND_Q = 44488;
const RND_R = 3399;

export class BlitzRandom {
  constructor(seed = 0x1234) {
    this.seed(seed);
    this.calls = 0;
  }

  // SeedRnd
  seed(seed) {
    seed &= 0x7fffffff;
    this.state = seed ? seed : 1;
  }

  // RndSeed
  getState() {
    return this.state;
  }

  // static inline float rnd()
  next() {
    let s = this.state;
    s = RND_A * (s % RND_Q) - RND_R * Math.trunc(s / RND_Q);
    if (s < 0) s += RND_M;
    if (s === 0) s = RND_R; // TSS guard; unreachable for Park-Miller with a non-zero state
    this.state = s;
    this.calls++;
    this.last = (s & 65535) / 65536 + 0.5 / 65536;
    // (state & 65535) / 65536.0f + (.5f / 65536.0f) is exact in float32
    return (s & 65535) / 65536 + 0.5 / 65536;
  }

  // Rnd(from#, to# = 0)
  rnd(from, to = 0) {
    from = f32(from);
    to = f32(to);
    return f32(f32(this.next() * f32(to - from)) + from);
  }

  // Rand(from%, to% = 1)
  rand(from, to = 1) {
    from |= 0;
    to |= 0;
    if (to < from) {
      const t = from;
      from = to;
      to = t;
    }
    const span = f32((to - from + 1) | 0);
    return (Math.trunc(f32(this.next() * span)) + from) | 0;
  }
}

// Blitz3D TSS strings are UTF-8: Len() counts code points, Mid() slices code points,
// and Asc() returns the first byte & 255. So GenerateSeedNumber sees one value per
// character: the character itself for ASCII, the UTF-8 lead byte otherwise.
// Only ASCII seeds have been checked against the real game (BlitzPRO may differ).
export function seedAscValues(seed) {
  const out = [];
  for (const ch of seed) {
    const cp = ch.codePointAt(0);
    if (cp < 0x80) out.push(cp);
    else if (cp < 0x800) out.push(0xc0 | (cp >> 6));
    else if (cp < 0x10000) out.push(0xe0 | (cp >> 12));
    else out.push(0xf0 | (cp >> 18));
  }
  return out;
}

export function isAsciiSeed(seed) {
  return /^[\x00-\x7f]*$/.test(seed);
}

// Math_Core.bb: GenerateSeedNumber%(Seed$)
export function generateSeedNumber(seed) {
  let temp = 0;
  let shift = 0;
  for (const b of seedAscValues(seed)) {
    temp = (temp ^ (b << shift)) | 0;
    shift = (shift + 1) % 24;
  }
  return temp;
}

// Blitz float -> int conversion (fistp, round half to even).
export function toInt(x) {
  const r = Math.round(x);
  if (Math.abs(x % 1) === 0.5 && r % 2 !== 0) return r - 1;
  return r;
}

// Integer division truncates toward zero.
export function idiv(a, b) {
  return Math.trunc(a / b) | 0;
}

// TSS bbTrim: strips ASCII characters that are not isgraph() (<= 32 and 127) from both
// ends; bytes above 127 are kept.
export function blitzTrim(s) {
  const graph = (c) => c > 127 || (c > 32 && c !== 127);
  let a = 0;
  let b = s.length;
  while (a < b && !graph(s.charCodeAt(a))) a++;
  while (b > a && !graph(s.charCodeAt(b - 1))) b--;
  return s.slice(a, b);
}
