import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BlitzRandom, generateSeedNumber, blitzTrim, toInt } from '../src/blitz.js';
import { generateLayout, getZone, createRoomZone, initNewGameRolls } from '../src/layout.js';
import { generate } from '../src/generator.js';

test('GenerateSeedNumber: XOR of character codes shifted 0..23', () => {
  assert.equal(generateSeedNumber(''), 0);
  assert.equal(generateSeedNumber('a'), 97);
  assert.equal(generateSeedNumber('ab'), 97 ^ (98 << 1));
  // the shift wraps after 24 characters
  const s = 'x'.repeat(25);
  let v = 0;
  for (let i = 0; i < 25; i++) v ^= 120 << i % 24;
  assert.equal(generateSeedNumber(s), v);
});

test('Rand(n) means Rand(n, 1); arguments are swapped when reversed', () => {
  const a = new BlitzRandom(5);
  const b = new BlitzRandom(5);
  for (let i = 0; i < 1000; i++) assert.equal(a.rand(6), b.rand(1, 6));
  const c = new BlitzRandom(9);
  for (let i = 0; i < 1000; i++) {
    const v = c.rand(0);
    assert.ok(v === 0 || v === 1);
  }
});

test('SeedRnd(0) behaves like SeedRnd(1); RndSeed restores the stream', () => {
  const a = new BlitzRandom(0);
  const b = new BlitzRandom(1);
  assert.equal(a.next(), b.next());
  const c = new BlitzRandom(1234);
  c.next();
  const st = c.getState();
  const x = c.next();
  c.seed(st);
  assert.equal(c.next(), x);
});

test('float -> int rounds half to even (fistp)', () => {
  assert.equal(toInt(2.5), 2);
  assert.equal(toInt(3.5), 4);
  assert.equal(toInt(-2.5), -2);
  assert.equal(toInt(2.4999), 2);
});

test('Trim strips control characters and spaces, keeps bytes above 127', () => {
  assert.equal(blitzTrim('  abc \t'), 'abc');
  assert.equal(blitzTrim('éa'), 'éa');
});

test('zones: GetZone() vs the Zone CreateMap() passes to CreateRoom()', () => {
  assert.equal(getZone(15), 0);
  assert.equal(getZone(14), 1);
  assert.equal(getZone(8), 1);
  assert.equal(getZone(7), 2);
  assert.equal(createRoomZone(14), 1); // row 14 is HCZ for SetRoom, LCZ for CreateRoom
  assert.equal(createRoomZone(13), 2);
  assert.equal(createRoomZone(8), 2);
  assert.equal(createRoomZone(7), 3);
});

test('layout invariants on 2000 seeds', () => {
  for (let i = 0; i < 2000; i++) {
    const seed = 'inv' + i;
    const lay = generateLayout(seed, { checkBounds: true });
    const start = lay.tiles[0];
    assert.equal(start.name, 'cont1_173', seed);
    assert.deepEqual([start.x, start.y, start.angle], [10, 20, 0], seed);
    for (const t of lay.tiles) {
      assert.ok(t.x >= 1 && t.x <= 19 && t.y >= 1 && t.y <= 20, `${seed} tile out of frame`);
      if (t.checkpoint) assert.ok(t.y === 14 || t.y === 7, `${seed} checkpoint row ${t.y}`);
    }
    const names = lay.tiles.filter((t) => t.name && !t.checkpoint).map((t) => t.name);
    assert.equal(new Set(names).size, names.length, `${seed} duplicate hand-placed room`);
  }
});

test('codes are four digits and avoid the fixed codes', () => {
  for (let i = 0; i < 2000; i++) {
    const { codes } = initNewGameRolls('c' + i);
    for (const v of Object.values(codes)) assert.ok(v >= 1000 && v <= 9999);
    assert.notEqual(codes.drMaynard, 7816);
    assert.notEqual(codes.drMaynard, 5731);
    assert.notEqual(codes.drMaynard, 2411);
  }
});

test('generate() trims the seed like the game and flags empty seeds', () => {
  assert.equal(generate('  abc ').seed, 'abc');
  assert.ok(generate('   ').empty);
});
