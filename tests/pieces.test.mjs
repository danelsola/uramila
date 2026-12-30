/** Cómo nacen las piezas y qué les hace el agua, sin navegador. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AT_REST, easeLife, watchPiece } from '../src/game/alive.ts';
import {
  BIRTH_SECONDS,
  buzz,
  DUST_SECONDS,
  dropHeight,
  easeOutBack,
  isGrowing,
  LANDING,
  shrubSize,
  spread,
  treeSize,
} from '../src/game/birth.ts';
import { noWater, STILL } from '../src/sim/wire.ts';

const TREES = 15;
const AGES = Array.from({ length: 61 }, (_, k) => k / 120);
const near = (a, b, margin = 1e-9) => assert.ok(Math.abs(a - b) <= margin, `${a} no es ${b}`);

test('el bosque sale árbol a árbol, con un rebote ligero, en unos 350 ms', () => {
  near(BIRTH_SECONDS.basoa, 0.35);
  const grown = (age) => Array.from({ length: TREES }, (_, k) => treeSize(k, TREES, age, false));
  assert.ok(grown(0).every((size) => size === 0));
  const half = grown(0.15);
  assert.ok(half[0] > 0.9 && half.at(-1) === 0, 'el primero ya está y el último no ha salido');
  for (let k = 1; k < TREES; k++) assert.ok(treeSize(k, TREES, 0.12, false) <= treeSize(k - 1, TREES, 0.12, false) + 0.12);
  const most = Math.max(...AGES.flatMap(grown));
  assert.ok(most > 1.02 && most < 1.15, `rebota hasta ${most}`);
  grown(BIRTH_SECONDS.basoa + 1e-6).forEach((size) => near(size, 1, 1e-6));
  near(easeOutBack(0), 0);
  near(easeOutBack(1), 1);
});

test('presa y muro caen de 3 unidades y se asientan en 220 ms; el polvo se va 300 ms después de tocar suelo', () => {
  for (const type of ['presa', 'horma']) near(BIRTH_SECONDS[type], 0.22);
  assert.ok(dropHeight(0, false) >= 3 && dropHeight(0, false) <= 5);
  near(dropHeight(LANDING, false), 0);
  assert.ok(Math.max(...AGES.filter((age) => age > LANDING).map((age) => dropHeight(age, false))) < 0.05, 'asiento seco');
  assert.equal(dropHeight(0.22, false), 0);
  near(DUST_SECONDS, 0.3);
  near(shrubSize(0.22, false), 1);
});

test('el suelo permeable se abre del centro al borde en 300 ms, con una onda que se apaga', () => {
  near(BIRTH_SECONDS.lurzorua, 0.3);
  assert.equal(spread(0, false).radius, 0);
  for (let k = 1; k < AGES.length; k++) {
    const [before, now] = [spread(AGES[k - 1], false), spread(AGES[k], false)];
    assert.ok(now.radius >= before.radius && now.wave <= before.wave);
  }
  assert.deepEqual(spread(0.3, false), { radius: 1, wave: 0 });
});

test('con movimiento reducido cada pieza está acabada desde el primer instante, sin rebote ni polvo', () => {
  for (const type of Object.keys(BIRTH_SECONDS)) {
    assert.equal(isGrowing(type, 0, false), true);
    assert.equal(isGrowing(type, 0, true), false);
  }
  for (const age of AGES) {
    for (let k = 0; k < TREES; k++) assert.equal(treeSize(k, TREES, age, true), 1);
    assert.equal(dropHeight(age, true), 0);
    assert.equal(shrubSize(age, true), 1);
    assert.deepEqual(spread(age, true), { radius: 1, wave: 0 });
  }
});

test('la vibración es de 14 ms y nunca rompe el juego', () => {
  const felt = [];
  buzz({ vibrate: (ms) => felt.push(ms) });
  assert.deepEqual(felt, [14]);
  buzz({});
  buzz({
    vibrate: () => {
      throw new Error('bloqueada');
    },
  });
});

const grid = { n: 192, sideM: 3000, wide: true };
const land = { channel: new Uint8Array(192 * 192), urban: new Uint8Array(192 * 192), paved: new Uint8Array(192 * 192) };
const piece = (type, side = 1) => ({ type, x: 96.5 / 192, y: 96.5 / 192, angle: 0, side });
/** Agua igual en toda la maqueta: calado en metros y corriente hacia el este. */
const flood = (metres, east = 40) => {
  const water = noWater(192);
  water.depths.fill(metres * 1000);
  for (let k = 0; k < water.current.length; k += 2) water.current[k] = STILL + east;
  return water;
};

test('en seco ninguna pieza se mueve; con agua, el bosque se inclina hacia donde va', () => {
  for (const type of ['basoa', 'presa', 'horma']) assert.deepEqual(watchPiece(piece(type), land, grid)(noWater(192), 0), AT_REST);
  const life = watchPiece(piece('basoa'), land, grid);
  const pushed = life(flood(1), 0);
  assert.equal(pushed.force, 1);
  assert.ok(pushed.east > 0.9 && Math.abs(pushed.south) < 0.05);
  assert.ok(life(flood(1, -40), 0).east < -0.9);
});

test('la espuma de la presa y del muro va a más con el calado', () => {
  for (const type of ['presa', 'horma']) {
    const life = watchPiece(piece(type), land, grid);
    const forces = [0.05, 0.3, 0.6, 2].map((metres) => life(flood(metres), 0).force);
    assert.equal(forces[0], 0);
    assert.equal(forces[3], 1);
    for (let k = 1; k < forces.length; k++) assert.ok(forces[k] >= forces[k - 1]);
  }
});

test('el suelo permeable se oscurece poco a poco según lo que ha absorbido, y no con el agua que le pasa por encima', () => {
  const life = watchPiece(piece('lurzorua'), land, grid);
  assert.equal(life(flood(2), 0).force, 0);
  const forces = [0.05, 0.2, 0.5, 2].map((soak) => life(noWater(192), soak).force);
  for (let k = 1; k < forces.length; k++) assert.ok(forces[k] > forces[k - 1]);
  assert.ok(forces[0] < 0.2 && forces[3] <= 1);
});

test('las piezas cambian sin golpes', () => {
  let now = AT_REST;
  const goal = { force: 1, east: 1, south: -1 };
  for (let k = 0; k < 300; k++) {
    const next = easeLife(now, goal, 1 / 60);
    assert.ok(next.force >= now.force && next.force - now.force < 0.12);
    now = next;
  }
  near(now.force, 1, 0.02);
});
