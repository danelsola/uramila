/** La huella del agua de hoy en 2100, sin navegador: cuándo se guarda, cuándo se borra y por dónde pasa la línea. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';
import { Today } from '../src/game/today.ts';
import { outlineOf, REACH } from '../src/water/outline.ts';

const GAUR = { epoch: 'gaur', rain: 'zaparrada' };
const FUTURE = { ...GAUR, epoch: 'e2100' };
const forest = { type: 'basoa', x: 0.3, y: 0.4, turn: 0 };
const wall = { type: 'horma', x: 0.6, y: 0.5, turn: 0 };
const PIECES = [forest, wall];
const PEAK = new Uint16Array(4).fill(500);
const played = () => {
  const today = new Today();
  today.keep(GAUR, PIECES, PEAK);
  return today;
};

describe('la huella de hoy', () => {
  test('la partida de Gaur con piezas la deja, y solo se ve en 2100', () => {
    const today = played();
    assert.equal(today.seenFrom(GAUR), null);
    assert.equal(today.seenFrom({ ...GAUR, epoch: 'e2050' }), null);
    today.followScenario(GAUR, FUTURE);
    today.followPieces(PIECES.map((piece) => ({ ...piece })));
    assert.equal(today.seenFrom(FUTURE), PEAK);
    // Jugar en 2100 no la cambia: sigue siendo la de hoy.
    today.keep(FUTURE, PIECES, new Uint16Array(4));
    assert.equal(today.seenFrom(FUTURE), PEAK);
    // Sin piezas no hay partida propia que comparar.
    today.keep(GAUR, [], PEAK);
    assert.equal(today.seenFrom(FUTURE), null);
  });

  test('pasar por 2050 con las mismas piezas la conserva', () => {
    const today = played();
    const middle = { ...GAUR, epoch: 'e2050' };
    today.followScenario(GAUR, middle);
    today.followScenario(middle, FUTURE);
    assert.equal(today.seenFrom(FUTURE), PEAK);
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

  test('se explica una sola vez por huella', () => {
    const today = played();
    assert.deepEqual([today.tell(), today.tell()], [true, false]);
    today.keep(GAUR, PIECES, PEAK);
    assert.equal(today.tell(), true);
    today.forget();
    assert.equal(today.tell(), false);
  });

  test('dice exactamente lo acordado', () => {
    const { eu, es } = JSON.parse(readFileSync(new URL('../src/i18n/UI-TEXTOS-EU-ES.json', import.meta.url), 'utf8'));
    assert.equal(eu.jokoa.kronika.gaurkoArrastoa, 'Gaur, honaino iritsi zen ura');
    assert.equal(es.jokoa.kronika.gaurkoArrastoa, 'Hoy el agua llegó hasta aquí');
  });
});

const N = 64;
/** Agua de `mm` milímetros donde diga `where`, con la celda en columnas y filas. */
const water = (where, mm = 1000) => Uint16Array.from({ length: N * N }, (_, k) => (where(k % N, Math.floor(k / N)) ? mm : 0));
/** Lee la distancia a la línea y la crecida de al lado en un punto, en celdas. */
const reader = ({ size, field }) => (col, row, channel = 0) => field[(Math.floor((row * size) / N) * size + Math.floor((col * size) / N)) * 2 + channel];
const disc = (col, row) => Math.hypot(col + 0.5 - 32, row + 0.5 - 32) < 15;

describe('la línea de la huella', () => {
  test('pasa por la orilla, redonda y sin los escalones de la rejilla', () => {
    const outline = outlineOf(water(disc), N);
    const { size, field } = outline;
    const at = reader(outline);
    assert.ok(at(32, 32) === REACH && at(2, 2) === -REACH, 'lejos de la orilla no hay línea');
    const radii = [];
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const signed = field[(y * size + x) * 2];
        if (Math.abs(signed) < 1) radii.push(Math.hypot(((x + 0.5) * N) / size - 32, ((y + 0.5) * N) / size - 32) + signed);
      }
    }
    assert.ok(radii.length > 200);
    const [least, most] = [Math.min(...radii), Math.max(...radii)];
    assert.ok(least > 14.4 && most < 15.4 && most - least < 0.7, `radio de ${least} a ${most}`);
  });

  test('cuenta desde 15 cm', () => {
    assert.equal(outlineOf(water(disc, 140), N), null);
    assert.ok(outlineOf(water(disc, 160), N));
    assert.equal(outlineOf(new Uint16Array(N * N), N), null);
  });

  test('es solo el contorno exterior: ni huecos secos por dentro ni charcos sueltos', () => {
    const at = reader(outlineOf(water((col, row) => (disc(col, row) && Math.hypot(col - 32, row - 32) > 5) || (col === 3 && row === 3)), N));
    assert.equal(at(27, 32), REACH, 'el hueco se rellena');
    assert.equal(at(3, 3), -REACH, 'el charco no cuenta');
  });

  test('un charco pequeño solo lleva contorno si está en el casco', () => {
    // Una celda de esta rejilla ocupa lo que 16 de la de PC: aquí, una rejilla de verdad.
    const n = 192;
    const pond = Uint16Array.from({ length: n * n }, (_, k) => (Math.hypot((k % n) - 90, Math.floor(k / n) - 90) < 2.1 ? 900 : 0));
    assert.equal(outlineOf(pond, n), null);
    assert.ok(outlineOf(pond, n, null, new Uint8Array(n * n).fill(1)));
  });

  test('en el borde de la maqueta queda abierta', () => {
    const at = reader(outlineOf(water((_, row) => row > 25 && row < 40), N));
    assert.equal(at(0, 32), REACH);
    assert.ok(Math.abs(at(0, 26)) < 1);
  });

  test('en la costa no recorre la orilla del mar en calma', () => {
    const sea = Uint8Array.from({ length: N * N }, (_, k) => (k % N < 20 ? 1 : 0));
    const outline = outlineOf(water((col, row) => col >= 20 && col < 40 && row > 25 && row < 40), N, sea);
    const at = reader(outline);
    assert.ok(Math.abs(at(20, 5)) < 1 && at(20, 5, 1) < 0.05, 'costa sin crecida: apagada');
    assert.equal(at(20, 32), REACH, 'entre la crecida y el mar no hay línea');
    assert.ok(Math.abs(at(40, 32)) < 1 && at(40, 32, 1) > 0.4, 'tierra adentro, encendida');
    assert.equal(outlineOf(new Uint16Array(N * N), N, sea), null);
  });
});
