import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BUILDINGS_WAIT_MS, readyOrLate } from '../src/town/ready.ts';

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
/** Cuánto tarda, en milisegundos. */
const timed = async (promise) => {
  const start = performance.now();
  assert.equal(await promise, undefined);
  return performance.now() - start;
};

test('el vuelo no espera más de 2,5 a 3 segundos a las casas', () => {
  assert.ok(BUILDINGS_WAIT_MS >= 2500 && BUILDINGS_WAIT_MS <= 3000);
});

test('se cumple en cuanto acaba el trabajo, también si falla, y si no acaba, al llegar al tope', async () => {
  assert.ok((await timed(readyOrLate(Promise.resolve('casas'), 5000))) < 1000);
  assert.ok((await timed(readyOrLate(Promise.reject(new Error('sin servicio')), 5000))) < 1000);
  const never = await timed(readyOrLate(new Promise(() => {}), 120));
  assert.ok(never >= 110 && never < 1500, `${never} ms`);
  // Lo que llega tarde ya no cambia nada.
  await readyOrLate(wait(60).then(() => Promise.reject(new Error('tarde'))), 10);
  await wait(80);
});
