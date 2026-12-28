import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';
import { aftereffectOf, flowPath, pushingWall, wayOut, worth2100 } from '../src/game/downstream.ts';
import { GRID, RAINS } from '../src/sim/config.ts';
import { wallSides } from '../src/sim/pieces.ts';
import { noWater, speedOf } from '../src/sim/wire.ts';

const N = GRID.mobile.size;
const PLACE = { n: N, sideM: 3800, wide: true };
/** Byte que se lee como la velocidad más próxima a la pedida, en m/s. */
const byteFor = (speed) => {
  let best = 0;
  for (let byte = 0; byte < 256; byte++) if (Math.abs(speedOf(byte) - speed) < Math.abs(speedOf(best) - speed)) best = byte;
  return best;
};
/** Río recto hacia el este: 1 m de calado por el centro, a la velocidad que se pida. */
const river = (speed, row = N / 2) => {
  const water = noWater(N);
  for (let r = row - 2; r <= row + 2; r++) {
    for (let col = 0; col < N; col++) {
      water.depths[r * N + col] = 1000;
      water.current[(r * N + col) * 2] = byteFor(speed);
      water.current[(r * N + col) * 2 + 1] = byteFor(0);
    }
  }
  return water;
};
const at = (type, y = 0.505) => ({ type, x: 0.3, y, angle: 0, side: 1 });
const wall = at('horma');

describe('el muro que empuja el agua', () => {
  test('solo cuenta si a su lado corre bastante más caudal que sin piezas', () => {
    assert.ok(wallSides(wall, PLACE).wet.length > 0);
    assert.equal(pushingWall([wall], river(3), river(2), PLACE), wall);
    assert.equal(pushingWall([wall], river(2), river(2), PLACE), null);
    assert.equal(pushingWall([wall], river(2), river(3), PLACE), null);
    // Lejos del río no empuja nada, y las demás piezas no son muros.
    assert.equal(pushingWall([at('horma', 0.1)], river(3), river(2), PLACE), null);
    assert.equal(pushingWall([at('presa'), at('basoa')], river(3), river(2), PLACE), null);
  });

  test('el recorrido baja con la corriente hasta la salida, por el río principal si llega a él', () => {
    const path = flowPath(river(2), { x: 0.3, y: 0.505 }, N);
    assert.ok(path.at(-1).x > 0.95 && Math.abs(path.at(-1).y - 0.5) < 0.05);
    const course = [[0, 0.5], [0.6, 0.5], [0.6, 1]];
    const out = wayOut(river(2), { x: 0.3, y: 0.5 }, course, N);
    assert.deepEqual(out.at(-1), { x: 0.6, y: 1 });
    assert.ok(out.every(({ x }) => x >= 0.29), 'nunca vuelve aguas arriba');
    // En seco no hay a dónde ir.
    assert.equal(flowPath(noWater(N), { x: 0.3, y: 0.5 }, N).length, 1);
  });
});

describe('la línea del cierre', () => {
  const facts = { pieces: [wall], pushed: true, coastal: false, won: false };
  test('«beheko herrira», solo en el interior y solo si un muro empuja', () => {
    assert.equal(aftereffectOf(facts), 'behera');
    assert.equal(aftereffectOf({ ...facts, won: true }), 'behera');
    assert.equal(aftereffectOf({ ...facts, coastal: true }), null);
    assert.equal(aftereffectOf({ ...facts, pushed: false }), null);
    // En la costa, el empuje tampoco se disfraza de esponja.
    assert.equal(aftereffectOf({ pieces: [wall, at('basoa'), at('lurzorua')], pushed: true, coastal: true, won: true }), null);
  });

  test('el efecto esponja pide bosque, suelo permeable, llegar al objetivo y como mucho un muro', () => {
    const soft = [at('basoa'), at('lurzorua')];
    const calm = { pushed: false, coastal: false, won: true };
    assert.equal(aftereffectOf({ ...calm, pieces: soft }), 'belakia');
    assert.equal(aftereffectOf({ ...calm, pieces: soft, coastal: true }), 'belakia');
    assert.equal(aftereffectOf({ ...calm, pieces: [...soft, wall] }), 'belakia');
    assert.equal(aftereffectOf({ ...calm, pieces: [...soft, wall, wall] }), null);
    assert.equal(aftereffectOf({ ...calm, pieces: soft, won: false }), null);
    assert.equal(aftereffectOf({ ...calm, pieces: [at('basoa')] }), null);
  });

  test('dice exactamente lo acordado', () => {
    const { eu, es } = JSON.parse(readFileSync(new URL('../src/i18n/UI-TEXTOS-EU-ES.json', import.meta.url), 'utf8'));
    assert.equal(eu.jokoa.emaitza.ondorioa.behera, 'Hormigoizko hormak ura azkarrago bultzatu du beheko herrira.');
    assert.equal(es.jokoa.emaitza.ondorioa.behera, 'El muro de hormigón ha empujado el agua más rápido hacia el pueblo aguas abajo.');
    assert.match(eu.jokoa.emaitza.ondorioa.belakia, /^Belaki-efektua: /);
    assert.match(es.jokoa.emaitza.ondorioa.belakia, /^Efecto esponja: /);
  });
});

test('2100 se ofrece tras una reducción que se note, hoy o en 2050', () => {
  const today = { epoch: 'gaur', rain: 'zaparrada' };
  assert.equal(worth2100(today, 'irabazi', 15, 20), true);
  assert.equal(worth2100({ ...today, epoch: 'e2050' }, 'irabazi', 15, 20), true);
  assert.equal(worth2100(today, 'gertu', 17.9, 20), true);
  assert.equal(worth2100(today, 'gertu', 19.7, 20), false);
  assert.equal(worth2100(today, 'urrun', 20, 20), false);
  assert.equal(worth2100(today, null, 0, 0), false);
  assert.equal(worth2100({ ...today, epoch: 'e2100' }, 'irabazi', 15, 20), false);
  // La lluvia no cuenta: 2100 se prueba con la misma que hoy.
  for (const rain of RAINS) assert.equal(worth2100({ ...today, rain }, 'irabazi', 15, 20), true);
});
