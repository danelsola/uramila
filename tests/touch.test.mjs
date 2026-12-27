import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { AIM_LIFT_PX, dropPoint, isPan, TOUCH_SLOP_PX } from '../src/game/touch.ts';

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

test('un toque corto cae bajo el dedo; al apuntar, por encima y sin desviarse a los lados', () => {
  assert.deepEqual(dropPoint({ x: 40, y: 300 }, false), { x: 40, y: 300 });
  assert.deepEqual(dropPoint({ x: 40, y: 300 }, true), { x: 40, y: 300 - AIM_LIFT_PX });
  assert.ok(AIM_LIFT_PX >= 48 && AIM_LIFT_PX <= 56);
});

test('el corte del modo móvil es el mismo en el código y en los estilos', () => {
  const [, query] = read('../src/config/app.ts').match(/compactView = matchMedia\(\s*'([^']+)'/);
  assert.ok(read('../src/style.css').includes(`@media ${query} {`));
});

test('la pista de los gestos cabe en una línea, sin rayas ni emojis, y no recibe toques', () => {
  const { eu, es } = JSON.parse(read('../src/i18n/UI-TEXTOS-EU-ES.json'));
  assert.equal(eu.maketa.keinuak, '1 hatz: mugitu · 2 hatz: zoom eta biratu');
  assert.equal(es.maketa.keinuak, '1 dedo: mover · 2 dedos: zoom y girar');
  const [, rule] = read('../src/style.css').match(/@media \(pointer: coarse\) \{\s*\.gestures \{([^}]+)\}/);
  assert.match(rule, /pointer-events: none/);
  assert.match(rule, /white-space: nowrap/);
});

test('la brújula táctil tiene su texto en los dos idiomas', () => {
  const { eu, es } = JSON.parse(read('../src/i18n/UI-TEXTOS-EU-ES.json'));
  for (const { iparrorratza } of [eu, es]) assert.match(iparrorratza.biratu, /90°/);
});
