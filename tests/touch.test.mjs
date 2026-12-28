import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { damBed } from '../src/game/damBed.ts';
import { MAGNET_M, nearestSpot } from '../src/game/rules.ts';
import { surveyGround } from '../src/sim/orient.ts';
import { chipCorner, grabs, GRAB_PX, isPan, reopened, TOUCH_SLOP_PX } from '../src/game/touch.ts';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('hasta 12 px es un toque; más allá, el dedo mueve la cámara', () => {
  const from = { x: 100, y: 100 };
  assert.equal(TOUCH_SLOP_PX, 12);
  assert.equal(isPan(from, from), false);
  assert.equal(isPan(from, { x: 112, y: 100 }), false);
  assert.equal(isPan(from, { x: 113, y: 100 }), true);
  // Cuenta la distancia, no cada eje por separado.
  assert.equal(isPan(from, { x: 109, y: 109 }), true);
});

test('la pieza cae bajo el dedo y al momento: ni espera ni desvío', () => {
  assert.doesNotMatch(read('../src/game/touch.ts') + read('../src/game/placement.ts'), /AIM_|dropPoint/);
  assert.equal(existsSync(new URL('../src/ui/aim.ts', import.meta.url)), false);
});

test('el dedo agarra la pieza de cerca, o en todo lo que ocupa; de lejos mueve el mapa', () => {
  const piece = { x: 200, y: 300 };
  assert.ok(GRAB_PX * 2 >= 48);
  assert.equal(grabs({ x: 200 + GRAB_PX, y: 300 }, piece, 10), true);
  assert.equal(grabs({ x: 201 + GRAB_PX, y: 300 }, piece, 10), false);
  assert.equal(grabs({ x: 270, y: 300 }, piece, 80), true);
});

test('un toque reabre la pieza puesta más próxima; con otra en la mano hay que acertar más', () => {
  const pieces = [{ x: 100, y: 100 }, { x: 140, y: 100 }];
  assert.equal(reopened({ x: 125, y: 100 }, pieces, false), 1);
  assert.equal(reopened({ x: 100, y: 130 }, pieces, false), 0);
  assert.equal(reopened({ x: 100, y: 130 }, pieces, true), -1);
  assert.equal(reopened({ x: 100, y: 110 }, pieces, true), 0);
  assert.equal(reopened({ x: 100, y: 100 }, [], false), -1);
});

test('los botones van encima de la pieza, debajo si no caben, y nunca se salen', () => {
  const chip = { width: 200, height: 48 };
  const area = { left: 8, right: 352, top: 60, bottom: 600 };
  const above = chipCorner({ x: 180, y: 300 }, 20, chip, area);
  assert.equal(above.x, 80);
  assert.ok(above.y + chip.height <= 300 - GRAB_PX);
  assert.ok(chipCorner({ x: 180, y: 100 }, 20, chip, area).y >= 100 + GRAB_PX);
  for (const piece of [{ x: 0, y: 0 }, { x: 360, y: 640 }, { x: 0, y: 640 }, { x: 360, y: 0 }]) {
    const { x, y } = chipCorner(piece, 90, chip, area);
    assert.ok(x >= area.left && x + chip.width <= area.right && y >= area.top && y + chip.height <= area.bottom);
  }
});

// Un valle liso de 1280 m con un arroyo vertical: celdas de 20 m.
const n = 64;
const sideM = n * 20;
const middle = (k) => (k + 0.5) / n;
const mask = (is) => Uint8Array.from({ length: n * n }, (_, i) => (is(i % n, Math.floor(i / n)) ? 1 : 0));

test('el imán lleva la pieza al sitio bueno más próximo, a 120 m como mucho', () => {
  const streams = mask((x) => x === 32);
  const from = (col) => nearestSpot({ n, sideM }, { x: middle(col), y: middle(20) }, () => true, streams);
  assert.equal(MAGNET_M, 120);
  assert.deepEqual(from(27), { x: middle(32), y: middle(20) });
  assert.deepEqual(from(26), { x: middle(32), y: middle(20) }); // Justo a 120 m.
  assert.equal(from(25), null);
  // Sin máscara, sale de lo que no vale (aquí, el agua) por el lado más corto.
  const dry = nearestSpot({ n, sideM }, { x: middle(31), y: middle(20) }, (x) => x < middle(30));
  assert.deepEqual(dry, { x: middle(29), y: middle(20) });
});

test('el cauce que se ilumina es donde cabe la presa, y se apaga hacia los lados', () => {
  const size = 192; // La huella de la presa va en las mallas del juego.
  const fine = (is) => Uint8Array.from({ length: size * size }, (_, i) => (is(i % size, Math.floor(i / size)) ? 1 : 0));
  const stream = fine((x) => x === 96);
  const cells = Float32Array.from({ length: size * size }, (_, i) => 30 + Math.abs((i % size) - 96) + Math.floor(i / size) * 0.1);
  const ground = surveyGround(cells, stream, { n: size, sideM: size * 20, wide: true });
  const urban = fine((x, y) => y < 48 && x > 80 && x < 112);
  const board = { ...ground, cells, urban, soil: null, streams: stream, damMax: 100 };
  const glow = damBed(board);
  const at = (x, y) => glow[y * size + x];
  assert.equal(at(96, 120), 255);
  assert.ok(at(98, 120) > 0 && at(98, 120) < 255);
  assert.equal(at(104, 120), 0);
  assert.equal(at(96, 20), 0); // Dentro del casco no cabe.
  assert.ok(damBed({ ...board, streams: new Uint8Array(size * size) }).every((value) => value === 0));
});

test('el corte del modo móvil es el mismo en el código y en los estilos', () => {
  const [, query] = read('../src/config/app.ts').match(/compactView = matchMedia\(\s*'([^']+)'/);
  assert.ok(read('../src/style.css').includes(`@media ${query} {`));
});

test('la pista de los dos dedos ya no existe, y los textos van sin etiquetas ni «1 hatz»', () => {
  const { eu, es } = JSON.parse(read('../src/i18n/UI-TEXTOS-EU-ES.json'));
  for (const texts of [eu, es]) {
    assert.equal(texts.maketa?.keinuak, undefined);
    assert.equal(texts.gida.urratsak.u2ukimena, undefined);
    assert.doesNotMatch(JSON.stringify(texts).replaceAll(/<\/?strong>/g, ''), /<\/?[a-z]|\d hatz/i);
  }
  assert.doesNotMatch(read('../index.html'), /two-fingers|id="gestures"|id="aim"/);
  // Los textos se pintan con nodos, nunca como HTML.
  assert.doesNotMatch(read('../src/ui/i18n.ts'), /innerHTML|insertAdjacentHTML/);
});

test('los botones de la pieza dicen lo que hacen en los dos idiomas', () => {
  const { eu, es } = JSON.parse(read('../src/i18n/UI-TEXTOS-EU-ES.json'));
  assert.deepEqual([eu.jokoa.jarri, es.jokoa.jarri], ['Jarri', 'Colocar']);
  for (const texts of [eu, es]) assert.deepEqual(Object.keys(texts.jokoa.erretilua), Object.keys(eu.jokoa.erretilua));
});

test('la brújula táctil tiene su texto en los dos idiomas', () => {
  const { eu, es } = JSON.parse(read('../src/i18n/UI-TEXTOS-EU-ES.json'));
  for (const { iparrorratza } of [eu, es]) assert.match(iparrorratza.biratu, /90°/);
});
