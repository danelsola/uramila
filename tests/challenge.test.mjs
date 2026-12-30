import assert from 'node:assert/strict';
import { test } from 'node:test';
import { challengeFor, goalFor, isDry, isWon, verdictOf } from '../src/game/challenge.ts';

test('se pide un 15 %, sin excepciones por municipio ni por época', () => {
  assert.equal(goalFor(40), 34);
  assert.equal(goalFor.length, 1); // Solo mira la inundación sin piezas.
});

test('la ficha de Ondarroa y la de los demás enseñan el mismo 15 %', () => {
  const ondarroa = { big: false, km2: 93, urban: 0.1, sea: true, slope: 0.3 };
  const gasteiz = { big: true, km2: 300, urban: 0.4, sea: false, slope: 0.03 };
  for (const facts of [ondarroa, gasteiz]) assert.equal(challengeFor(facts).cut, 0.15);
});

test('Asparrena en 2100: de 12,2 a 10,4 %, y no a 8,5 %', () => {
  assert.equal(goalFor(12.2), 10.4);
});

test('con poca inundación se pide lo mismo, pero no basta con dejarlo igual', () => {
  assert.equal(goalFor(4), 3.4);
  assert.equal(goalFor(0.2), 0.1);
});

test('ganar y el veredicto usan ese objetivo', () => {
  assert.equal(isWon(32.6, 38.4, 6), true);
  assert.equal(isWon(32.7, 38.4, 6), false);
  assert.equal(isWon(32.6, 38.4, 0), false);
  assert.equal(verdictOf(32.6, 38.4), 'irabazi');
  assert.equal(verdictOf(32.7, 38.4), 'gertu');
  assert.equal(verdictOf(38.4, 38.4), 'urrun');
});

test('pueblo seco: solo con un 0 exacto, con piezas y sin ellas', () => {
  assert.equal(isDry(0, 0), true);
  assert.equal(isDry(0, 0.04), false); // Se lee 0,0, pero algo de agua hay: «casi seco».
  assert.equal(isDry(0.3, 0), false); // Un muro ha mojado un pueblo que quedaba seco.
  assert.equal(isDry(0, undefined), false);
  assert.equal(isDry(null, null), false);
});
