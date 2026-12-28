/** La comparación de 2100 con hoy, sin navegador: cuándo se guarda y se borra la referencia, qué áreas gana el agua y a qué ritmo parpadea. */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { describe, test } from 'node:test';
import { Blink, BLINK_SECONDS, SIDE_SECONDS } from '../src/game/blink.ts';
import { gainedCells, Today } from '../src/game/today.ts';
import { noWater } from '../src/sim/wire.ts';

const GAUR = { epoch: 'gaur', rain: 'zaparrada' };
const FUTURE = { ...GAUR, epoch: 'e2100' };
const forest = { type: 'basoa', x: 0.3, y: 0.4, turn: 0 };
const wall = { type: 'horma', x: 0.6, y: 0.5, turn: 0 };
const PIECES = [forest, wall];
const RESULT = { peak: noWater(2), percent: 7.4 };
const played = () => {
  const today = new Today();
  today.keep(GAUR, PIECES, RESULT);
  return today;
};
const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

describe('la referencia de hoy', () => {
  test('la partida de Gaur con piezas guarda su agua y su porcentaje, y solo se ven en 2100', () => {
    const today = played();
    assert.equal(today.seenFrom(GAUR), null);
    assert.equal(today.seenFrom({ ...GAUR, epoch: 'e2050' }), null);
    today.followScenario(GAUR, FUTURE);
    today.followPieces(PIECES.map((piece) => ({ ...piece })));
    assert.equal(today.seenFrom(FUTURE).peak, RESULT.peak);
    assert.equal(today.seenFrom(FUTURE).percent, 7.4);
    // Jugar en 2100 no la cambia: sigue siendo la de hoy.
    today.keep(FUTURE, PIECES, { peak: noWater(2), percent: 20 });
    assert.equal(today.seenFrom(FUTURE).percent, 7.4);
    // Sin piezas no hay partida propia que comparar.
    today.keep(GAUR, [], RESULT);
    assert.equal(today.seenFrom(FUTURE), null);
  });

  test('pasar por 2050 con las mismas piezas la conserva', () => {
    const today = played();
    const middle = { ...GAUR, epoch: 'e2050' };
    today.followScenario(GAUR, middle);
    today.followScenario(middle, FUTURE);
    assert.equal(today.seenFrom(FUTURE).peak, RESULT.peak);
  });

  for (const [name, pieces] of [
    ['añadir', [...PIECES, { ...forest, x: 0.8 }]],
    ['mover', [{ ...forest, x: 0.31 }, wall]],
    ['girar', [forest, { ...wall, turn: Math.PI / 6 }]],
    ['quitar', [forest]],
  ]) {
    test(`${name} una pieza la borra, aunque luego se deshaga`, () => {
      const today = played();
      today.followPieces(pieces);
      today.followPieces(PIECES);
      assert.equal(today.seenFrom(FUTURE), null);
    });
  }

  test('otra lluvia o la vuelta a Gaur también', () => {
    for (const other of [{ ...FUTURE, rain: 'euriJasa' }, GAUR]) {
      const today = played();
      today.followScenario(GAUR, FUTURE);
      today.followScenario(FUTURE, other);
      today.followScenario(other, FUTURE);
      assert.equal(today.seenFrom(FUTURE), null);
    }
  });
});

test('áreas ganadas: las que llegan a 15 cm en 2100 y hoy no', () => {
  //                    seca, igual, justo, casi, ya inundada, baja
  const before = Uint16Array.of(0, 900, 149, 0, 150, 400);
  const after = Uint16Array.of(0, 900, 150, 149, 800, 100);
  assert.deepEqual([...gainedCells(before, after)], [0, 0, 1, 0, 0, 0]);
});

/** Segundos en los que cambia el parpadeo, con fotogramas que duran lo que diga `frame`. */
const turnsWith = (frame) => {
  const blink = new Blink();
  const turns = [];
  for (let k = 0, now = 0; k < 5000; k++) {
    const dt = k === 0 ? 0.016 : frame(k);
    now += dt;
    const turn = blink.step(dt);
    if (turn) turns.push([turn, now]);
    if (turn === 'end') return turns;
  }
  throw new Error('no acaba');
};

test('tres pulsos completos, de Gaur a 2100, en unos 3 s', () => {
  const turns = turnsWith(() => 1 / 60);
  assert.deepEqual(turns.map(([turn]) => turn), ['gaur', 'e2100', 'gaur', 'e2100', 'gaur', 'e2100', 'end']);
  assert.ok(Math.abs(BLINK_SECONDS - 3) < 0.3);
  const seconds = turns.at(-1)[1] - turns[0][1];
  assert.ok(seconds > 3 && seconds < 3.4, `${seconds} s`);
});

test('siempre por debajo de dos cambios por segundo, también a tirones (WCAG 2.3.1)', () => {
  assert.ok(1 / SIDE_SECONDS < 2);
  for (const frame of [() => 1 / 144, () => 1 / 60, () => 0.05, (k) => (k % 7 === 0 ? 0.05 : 0.008)]) {
    const times = turnsWith(frame).map(([, now]) => now);
    for (let k = 1; k < times.length; k++) assert.ok(times[k] - times[k - 1] > 0.5, `${times[k] - times[k - 1]} s`);
  }
});

test('la línea blanca de la huella ya no existe', () => {
  for (const file of ['outline', 'trace']) assert.equal(existsSync(new URL(`../src/water/${file}.ts`, import.meta.url)), false);
  for (const file of ['src/water/flood.ts', 'src/main.ts', 'src/game/game.ts', 'src/ui/hud.ts']) {
    assert.doesNotMatch(source(file), /outlineOf|createTrace|setTrace|showTrace|dropTrace|explainTrace/, file);
  }
  assert.doesNotMatch(source('src/i18n/UI-TEXTOS-EU-ES.json'), /gaurkoArrastoa|honaino iritsi/);
});

test('dice exactamente lo acordado', () => {
  const { eu, es } = JSON.parse(source('src/i18n/UI-TEXTOS-EU-ES.json'));
  const line = ({ jokoa }) => jokoa.emaitza.gaurZen.replaceAll('\u00a0', ' ').replace('{n}', '7,4');
  assert.equal(line(eu), '2100 · Gaur % 7,4 zen');
  assert.equal(line(es), '2100 · Hoy era % 7,4');
  assert.deepEqual([eu.jokoa.e2100, eu.jokoa.gaur, eu.jokoa.emaitza.piezarikGabe], ['2100', 'Gaur', 'Piezarik gabe']);
  assert.deepEqual([es.jokoa.e2100, es.jokoa.gaur, es.jokoa.emaitza.piezarikGabe], ['2100', 'Hoy', 'Sin piezas']);
});
