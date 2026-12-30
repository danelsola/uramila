import assert from 'node:assert/strict';
import { test } from 'node:test';
import { goalFor, isDry, isWon, verdictOf } from '../src/game/challenge.ts';

test('todos los municipios menos Ondarroa piden un 15 % en las tres épocas', () => {
  for (const epoch of ['gaur', 'e2050', 'e2100']) assert.equal(goalFor(40, epoch), 34);
});

test('Ondarroa conserva los suyos: -15, -22 y -30 %', () => {
  assert.equal(goalFor(40, 'gaur', true), 34);
  assert.equal(goalFor(40, 'e2050', true), 31.2);
  assert.equal(goalFor(40, 'e2100', true), 28);
});

test('Asparrena en 2100: de 12,2 a 10,4 %, y no a 8,5 %', () => {
  assert.equal(goalFor(12.2, 'e2100'), 10.4);
});

test('con poca inundación nunca se pide más del 20 %, ni basta con dejarlo igual', () => {
  assert.equal(goalFor(4, 'e2100'), 3.4);
  assert.equal(goalFor(4, 'e2100', true), 3.2);
  assert.equal(goalFor(0.2, 'gaur'), 0.1);
});

test('ganar y el veredicto usan el objetivo que toca', () => {
  assert.equal(isWon(32.6, 38.4, 6, 'e2100', false), true);
  assert.equal(isWon(32.7, 38.4, 6, 'e2100', false), false);
  assert.equal(isWon(32.6, 38.4, 6, 'e2100', true), false);
  assert.equal(isWon(32.6, 38.4, 0, 'e2100', false), false);
  assert.equal(verdictOf(32.6, 38.4, 'e2100', false), 'irabazi');
  assert.equal(verdictOf(32.6, 38.4, 'e2100', true), 'gertu');
  assert.equal(verdictOf(38.4, 38.4, 'e2100', false), 'urrun');
});

test('pueblo seco: solo con un 0 exacto, con piezas y sin ellas', () => {
  assert.equal(isDry(0, 0), true);
  assert.equal(isDry(0, 0.04), false); // Se lee 0,0, pero algo de agua hay: «casi seco».
  assert.equal(isDry(0.3, 0), false); // Un muro ha mojado un pueblo que quedaba seco.
  assert.equal(isDry(0, undefined), false);
  assert.equal(isDry(null, null), false);
});
