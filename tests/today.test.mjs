/** La comparación de 2100 con hoy, sin navegador: cuándo se guarda y se borra la referencia, qué dice y qué ya no existe. */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { describe, test } from 'node:test';
import { Today } from '../src/game/today.ts';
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

test('ni la línea de la huella, ni el parpadeo, ni el resalte, ni la etiqueta del año existen ya', () => {
  for (const file of ['water/outline', 'water/trace', 'game/blink', 'ui/yearPill']) {
    assert.equal(existsSync(new URL(`../src/${file}.ts`, import.meta.url)), false, file);
  }
  for (const file of ['src/water/flood.ts', 'src/water/palette.ts', 'src/main.ts', 'src/game/game.ts', 'src/game/today.ts', 'src/ui/hud.ts']) {
    assert.doesNotMatch(source(file), /outlineOf|[a-z]Trace\b|blink|gained|gainFocus|yearPill/i, file);
  }
  assert.doesNotMatch(source('index.html'), /id="year"/);
  assert.doesNotMatch(source('src/style.css'), /\.year\b/);
  assert.doesNotMatch(source('src/i18n/UI-TEXTOS-EU-ES.json'), /gaurkoArrastoa|honaino iritsi/);
});

test('dice exactamente lo acordado', () => {
  const { eu, es } = JSON.parse(source('src/i18n/UI-TEXTOS-EU-ES.json'));
  const line = ({ jokoa }) => jokoa.emaitza.gaurZen.replaceAll('\u00a0', ' ').replace('{n}', '7,4');
  assert.equal(line(eu), '2100 · Gaur % 7,4 zen');
  assert.equal(line(es), '2100 · Hoy era 7,4 %');
  // Con espacio duro: la cifra y su signo no se separan nunca.
  assert.ok(eu.jokoa.emaitza.gaurZen.includes('%\u00a0{n}') && es.jokoa.emaitza.gaurZen.includes('{n}\u00a0%'));
  assert.deepEqual([eu.jokoa.e2100, eu.jokoa.gaur, eu.jokoa.emaitza.piezarikGabe], ['2100', 'Gaur', 'Piezarik gabe']);
  assert.deepEqual([es.jokoa.e2100, es.jokoa.gaur, es.jokoa.emaitza.piezarikGabe], ['2100', 'Hoy', 'Sin piezas']);
});
