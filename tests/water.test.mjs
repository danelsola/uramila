/** La corriente que se dibuja, los edificios salvados y el sol de después. Sin navegador. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { CLEAR_SECONDS, sunbreakAt } from '../src/scene/weather.ts';
import { EngineMemory, WaterEngine } from '../src/sim/engine.ts';
import { footprint, storeCells } from '../src/sim/pieces.ts';
import { currentIn, depthsIn, FASTEST, frameBytes, noWater, speedOf, STILL, waterIn } from '../src/sim/wire.ts';
import { glowAt, savedBuildings, WAVE, WAVE_SECONDS, waveStarts } from '../src/terrain/saved.ts';
import { Currents, POINTS } from '../src/water/currents.ts';
import { waterMood } from '../src/water/mood.ts';
import { WATER } from '../src/water/palette.ts';

const N = 192;
/** Un valle que baja hacia el este, con el río por el centro. */
const valley = () => {
  const bytes = () => new Uint8Array(N * N);
  const zBase = new Float32Array(N * N);
  const channel = bytes();
  for (let row = 0; row < N; row++) {
    for (let col = 0; col < N; col++) zBase[row * N + col] = 20 + Math.abs(row - 96) * 0.8 - col * 0.05;
  }
  for (let col = 0; col < N; col++) for (const row of [95, 96, 97]) channel[row * N + col] = 1;
  return {
    n: N, sideM: 3000, dtSim: 0.5, wide: true, zBase, channel, urban: bytes(), paved: bytes(), rough: bytes(), sea: bytes(), closed: bytes(),
    sources: [{ cell: 96 * N + 1, weight: 1 }], flowScale: 1, manual: false,
  };
};
const storm = () => new WaterEngine(valley(), { epoch: 'gaur', rain: 'euriJasa' }, [], new EngineMemory(N));

test('mirar la corriente no cambia ni un milímetro del cálculo', () => {
  const [watched, alone] = [storm(), storm()];
  const current = new Uint8Array(N * N * 2);
  const strongest = new Float32Array(N * N);
  for (let k = 0; k < 600; k++) {
    watched.step();
    watched.writeCurrent(current);
    watched.writeCurrent(current, strongest);
    alone.step();
  }
  const [a, b] = [watched, alone].map((engine) => {
    const depths = new Uint16Array(N * N);
    engine.writeMillimetres(depths, true);
    return depths;
  });
  assert.ok(Math.max(...a) > 100, 'hay crecida');
  assert.deepEqual(a, b);
  assert.equal(watched.affectedPercent(), alone.affectedPercent());
});

test('un suelo permeable puesto en plena tormenta no renueva el bosque que pisa', () => {
  const place = valley();
  for (let row = 100; row < 110; row++) for (let col = 100; col < 110; col++) place.paved[row * N + col] = place.urban[row * N + col] = 1;
  const at = (type, col) => ({ type, x: (col + 0.5) / N, y: 102.5 / N, angle: 0, side: 1 });
  const [wood, soil] = [at('basoa', 92), at('lurzorua', 105)];
  const engine = new WaterEngine(place, { epoch: 'gaur', rain: 'euriJasa' }, [wood], new EngineMemory(N));
  for (let k = 0; k < 900; k++) engine.step();
  const laid = new Set(storeCells(soil, place, place));
  const shared = storeCells(wood, place, place).filter((cell) => !laid.has(cell) && footprint(soil, place).includes(cell));
  const before = shared.map((cell) => engine.soaked(cell));
  assert.ok(shared.length > 20 && Math.max(...before) > 0.01, 'el bosque ya ha absorbido agua bajo el círculo del suelo');
  engine.addPiece(soil);
  assert.deepEqual(shared.map((cell) => engine.soaked(cell)), before);
  assert.ok([...laid].every((cell) => engine.soaked(cell) === 0), 'lo pavimentado empieza seco');
});

test('la corriente va río abajo, y donde no hay agua está quieta', () => {
  const engine = storm();
  for (let k = 0; k < 900; k++) engine.step();
  const buffer = new ArrayBuffer(frameBytes(N));
  engine.writeMillimetres(depthsIn(buffer), false);
  engine.writeCurrent(currentIn(buffer));
  const { depths, current } = waterIn(buffer);
  let east = 0;
  for (let col = 10; col < 50; col++) east += speedOf(current[(96 * N + col) * 2]);
  assert.ok(east / 40 > 0.2, `media de ${east / 40} m/s`);
  const dry = depths.findIndex((depth) => depth === 0);
  assert.ok(dry >= 0);
  assert.deepEqual([current[dry * 2], current[dry * 2 + 1]], [STILL, STILL]);
  assert.ok(Math.abs(speedOf(255) - FASTEST) < 0.05);
});

/** Agua de un metro que corre hacia el este a `speed` m/s por toda la maqueta. */
const river = (speed) => {
  const water = noWater(N);
  water.depths.fill(1000);
  for (let k = 0; k < N * N; k++) water.current[k * 2] = STILL + Math.round((speed * 127) / FASTEST);
  return water;
};
/** Lo que avanza un trazo recién nacido en medio segundo, de media. */
const travelled = (water, mood) => {
  const currents = new Currents(N, 40, () => 0.5);
  currents.feed(water, mood, true);
  currents.step(1 / 60);
  const from = currents.trail[0];
  assert.ok(currents.trail.length === 40 * POINTS * 2);
  for (let k = 0; k < 30; k++) currents.step(1 / 60);
  return currents.trail[0] - from;
};

test('los trazos siguen la corriente: más deprisa con más velocidad y junto a un muro, más despacio en un bosque', () => {
  const mood = (channel) => {
    const all = new Uint8Array(N * N * 2);
    for (let k = channel; k < all.length; k += 2) all[k] = 255;
    return all;
  };
  const open = travelled(river(1), null);
  assert.ok(open > 0);
  assert.ok(travelled(river(1.8), null) > open * 1.3);
  assert.ok(travelled(river(1), mood(1)) > open * 1.2, 'muro');
  assert.ok(travelled(river(1), mood(0)) < open * 0.8, 'bosque');
  assert.equal(travelled(noWater(N), null), 0);
});

test('sin agua no hay trazos, y con mucha nunca se amontonan', () => {
  const currents = new Currents(N, 170);
  currents.feed(noWater(N), null, true);
  for (let k = 0; k < 60; k++) currents.step(1 / 60);
  assert.ok(currents.alpha.every((alpha) => alpha === 0));
  currents.feed(river(1), null, true);
  for (let k = 0; k < 120; k++) currents.step(1 / 60);
  assert.ok(currents.alpha.some((alpha) => alpha > 0.5));
  assert.ok(currents.alpha.every((alpha) => alpha >= 0 && alpha <= 1));
});

test('el bosque y el suelo permeable aclaran el agua; el muro y la presa la hacen romper', () => {
  const grid = { n: N, sideM: 3000, wide: true };
  const at = 96 * N + 96;
  const mood = (type) => waterMood([{ type, x: 0.5026, y: 0.5026, angle: 0, side: 1 }], grid);
  for (const type of ['basoa', 'lurzorua']) assert.deepEqual([...mood(type).slice(at * 2, at * 2 + 2)], [255, 0]);
  for (const type of ['horma', 'presa']) {
    const all = mood(type);
    assert.ok(all.some((value, k) => k % 2 === 1 && value > 0));
    assert.ok(all.every((value, k) => k % 2 === 1 || value === 0));
  }
  assert.ok(waterMood([], grid).every((value) => value === 0));
});

test('el agua es siempre azul: ningún color ni mezcla tira a verde, ocre o marrón, y con prisa es más profunda', () => {
  const rgb = (hex) => [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16));
  // Con rojo < verde < azul en todos, cualquier mezcla lo cumple también.
  for (const [name, hex] of Object.entries(WATER)) {
    const [r, g, b] = rgb(hex);
    assert.ok(r < g && g < b, `${name}: ${hex}`);
  }
  const light = (hex) => rgb(hex).reduce((sum, value, k) => sum + value * [0.21, 0.72, 0.07][k], 0);
  assert.ok(light(WATER.clear) > light(WATER.calm) && light(WATER.calm) > light(WATER.river) && light(WATER.river) > light(WATER.swift));
  // El dibujo del agua no usa más colores que esos y la espuma.
  const flood = readFileSync(new URL('../src/water/flood.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(flood, /#[0-9a-f]{6}|COLORS|ineral/i);
});

test('salvados: los que se inundan sin piezas y con ellas quedan secos, y nadie más', () => {
  //                          salvado, inundado igual, siempre seco, peor con piezas
  assert.deepEqual(savedBuildings([true, true, false, false], [false, true, false, true]), [true, false, false, false]);
});

test('la ola dorada va de aguas arriba a aguas abajo, breve y una sola vez', () => {
  const saved = [true, false, true, true];
  const starts = waveStarts(saved, [30, 0, 10, 20]);
  assert.equal(starts[1], null);
  assert.ok(starts[2] < starts[3] && starts[3] < starts[0]);
  assert.equal(starts[2], WAVE.wait);
  assert.equal(starts[0], WAVE.wait + WAVE.travel);
  assert.ok(WAVE_SECONDS < 3);
  for (const start of starts) {
    const glow = Array.from({ length: 301 }, (_, k) => glowAt(start, k / 100));
    assert.equal(glow[0], 0);
    assert.equal(glow.at(-1), 0);
    assert.ok(Math.max(...glow) <= 1);
    const peaks = glow.filter((g, k) => g > 0 && g > (glow[k - 1] ?? 0) && g >= (glow[k + 1] ?? 0)).length;
    assert.equal(peaks, start === null ? 0 : 1);
  }
  // Uno solo, o todos a la misma altura del río: brillan juntos.
  assert.deepEqual(waveStarts([true, true], [5, 5]), [WAVE.wait, WAVE.wait]);
  assert.deepEqual(waveStarts([false], [5]), [null]);
});

test('el sol vuelve en unos 2 s: sale cálido y acaba en la luz de siempre', () => {
  assert.equal(CLEAR_SECONDS, 2);
  assert.equal(sunbreakAt(0), 0);
  assert.equal(sunbreakAt(1), 0);
  assert.ok(sunbreakAt(0.6) > 0.9);
});
