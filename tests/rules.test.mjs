/** Una sola presa, bosques fuera de las casas y lo que se ve de ellos. Sin navegador. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { grove, plantAt, TREES } from '../src/game/grove.ts';
import { AT_ONCE, isSpent, OFF_STREAM, ON_HOUSES, ONE_DAM, settle, whyInvalid, whyNoMore } from '../src/game/rules.ts';
import { wettestTown } from '../src/game/zones.ts';
import { MAX_DAMS, MAX_PIECES } from '../src/sim/config.ts';
import { buildFields, footprint, sealedCells, storeCells } from '../src/sim/pieces.ts';
import { smoothShore } from '../src/terrain/shore.ts';

const TEXTS = JSON.parse(readFileSync(new URL('../src/i18n/UI-TEXTOS-EU-ES.json', import.meta.url), 'utf8'));
const n = 192;
const sideM = 192 * 20;
const mask = (is) => Uint8Array.from({ length: n * n }, (_, i) => (is(i % n, Math.floor(i / n)) ? 1 : 0));
const urban = mask((x, y) => x >= 50 && x < 80 && y >= 50 && y < 80);
const river = mask((x) => x === 46);
const board = {
  n, sideM, wide: true, urban, river, soil: null, streams: river, damMax: 100, channel: river, paved: urban,
  cells: new Float32Array(n * n).fill(10), relief: new Float32Array(n * n).fill(10),
};
const at = (x, y, type) => ({ type, x: (x + 0.5) / n, y: (y + 0.5) / n, angle: 0, side: 1 });

test('cabe una presa de madera por partida; las demás piezas solo tienen el tope de seis', () => {
  assert.deepEqual([MAX_DAMS, MAX_PIECES], [1, 6]);
  const dam = at(46, 20, 'presa');
  assert.equal(whyInvalid(board, dam, []), null);
  assert.equal(whyInvalid(board, at(46, 100, 'presa'), [dam]), ONE_DAM);
  assert.equal(whyNoMore('presa', [dam]), ONE_DAM);
  assert.equal(whyNoMore('presa', []), null);
  for (const type of ['basoa', 'lurzorua', 'horma']) {
    const five = Array.from({ length: 5 }, () => ({ type }));
    assert.equal(isSpent(type, five), false);
    assert.equal(whyNoMore(type, five), null);
    assert.equal(whyNoMore(type, [...five, dam]), 'jokoa.oharra.beteta');
  }
});

test('el bosque no va encima de las casas; el suelo permeable, sí', () => {
  assert.equal(whyInvalid(board, at(65, 65, 'basoa'), []), ON_HOUSES);
  assert.equal(whyInvalid(board, at(51, 65, 'basoa'), []), ON_HOUSES);
  assert.equal(whyInvalid(board, at(65, 65, 'lurzorua'), []), null);
  assert.equal(whyInvalid(board, at(46, 100, 'basoa'), []), null);
  // Rodeado de casas, aunque el centro caiga en un patio.
  const yard = { ...board, urban: mask((x, y) => urban[y * n + x] && !(x === 65 && y === 65)) };
  assert.equal(whyInvalid(yard, at(65, 65, 'basoa'), []), ON_HOUSES);
});

test('la presa de madera solo va en un cauce, y no en el del casco', () => {
  assert.equal(whyInvalid(board, at(46, 100, 'presa'), []), null);
  // A 1 km del río, en llano y a buena altura: ahí no haría nada.
  assert.equal(whyInvalid(board, at(100, 100, 'presa'), []), OFF_STREAM);
  assert.equal(whyInvalid(board, at(65, 65, 'presa'), []), OFF_STREAM);
  assert.equal(whyInvalid({ ...board, damMax: 5 }, at(46, 100, 'presa'), []), OFF_STREAM);
  // El muro no necesita cauce.
  assert.equal(whyInvalid(board, at(100, 100, 'horma'), []), null);
});

test('el imán hacia el cauce no sube el bosque a una casa', () => {
  const town = mask((x, y) => x >= 43 && x <= 49 && y >= 50 && y < 80);
  const spot = settle({ ...board, urban: town }, 'basoa', 41.5 / n, 65.5 / n);
  assert.equal(town[Math.floor(spot.y * n) * n + Math.floor(spot.x * n)], 0);
});

test('donde hay casas el bosque ni crece ni absorbe', () => {
  const wood = at(49, 65, 'basoa');
  const land = { channel: river, urban, paved: urban };
  assert.ok(footprint(wood, board).some((cell) => urban[cell]), 'pisa alguna casa');
  assert.ok(storeCells(wood, land, board).length > 0);
  assert.ok(storeCells(wood, land, board).every((cell) => !urban[cell] && !river[cell]));
  assert.ok(storeCells({ ...wood, type: 'lurzorua' }, land, board).some((cell) => urban[cell]));
  const soil = { channel: river, urban, paved: urban, rough: new Uint8Array(n * n) };
  const [bare, planted] = [[], [wood]].map((pieces) => buildFields(pieces, soil, board, false));
  urban.forEach((is, cell) => is && assert.equal(planted.infilCap[cell], bare.infilCap[cell]));
});

test('el suelo permeable solo absorbe en edificios y calles; en Ondarroa, y si no se sabe qué está sellado, en todo su círculo', () => {
  const streets = mask((x, y) => urban[y * n + x] || y === 60);
  const land = { channel: river, urban, paved: streets };
  const soil = at(49, 60, 'lurzorua');
  const cells = storeCells(soil, land, board);
  const all = footprint(soil, board);
  assert.deepEqual(cells, all.filter((cell) => streets[cell] && !river[cell]));
  assert.ok(cells.some((cell) => !urban[cell]), 'también en una calle sin casas');
  assert.ok(cells.length < all.length / 2, 'en el prado, nada');
  const free = (piece, place, grid) => assert.deepEqual(storeCells(piece, place, grid), footprint(piece, grid).filter((cell) => !river[cell]));
  free(soil, land, { ...board, wide: false });
  free(soil, { ...land, paved: new Uint8Array(n * n) }, board);
  // Lo que se dibuja es lo que absorbe.
  const drawn = sealedCells(land, board);
  assert.deepEqual(cells, all.filter((cell) => drawn[cell]));
  assert.equal(sealedCells(land, { ...board, wide: false }), null);
  assert.equal(sealedCells({ ...land, paved: new Uint8Array(n * n) }, board), null);
  // Fuera de lo sellado, el campo se queda como estaba.
  const [bare, laid] = [[], [soil]].map((pieces) => buildFields(pieces, { ...land, rough: new Uint8Array(n * n) }, board, true));
  for (const cell of all) if (!drawn[cell]) assert.deepEqual([laid.infilRate[cell], laid.infilCap[cell]], [bare.infilRate[cell], bare.infilCap[cell]]);
});

test('un árbol que caería en una casa se aparta un poco o no se planta', () => {
  const radius = 0.05;
  assert.equal(grove(radius).length, TREES);
  const spot = { x: 0.5, y: 0.5 };
  assert.deepEqual(plantAt(spot, radius, () => true), spot);
  assert.equal(plantAt(spot, radius, () => false), null);
  const moved = plantAt(spot, radius, ({ x }) => x > 0.505);
  assert.ok(moved.x > 0.505 && Math.hypot(moved.x - 0.5, moved.y - 0.5) <= 0.25 * radius);
});

test('la cámara enseña el casco por donde se moja; si está seco, el centro', () => {
  const centre = { x: 65 / n, y: 65 / n };
  const dry = new Uint16Array(n * n);
  assert.deepEqual(wettestTown(urban, dry, n, sideM, centre), centre);
  const wet = dry.map((_, i) => (i % n >= 72 && i % n < 80 && Math.floor(i / n) >= 72 ? 600 : 0));
  const spot = wettestTown(urban, wet, n, sideM, centre);
  assert.ok(spot.x > 69 / n && spot.y > 69 / n, JSON.stringify(spot));
  // El agua en el campo no cuenta.
  const field = dry.map((_, i) => (i % n < 40 ? 600 : 0));
  assert.deepEqual(wettestTown(urban, field, n, sideM, centre), centre);
});

test('la orilla se dibuja lisa sin tocar la tierra, el mar abierto ni el borde', () => {
  const size = 60;
  /** Ría en diagonal: de celda en celda sería una escalera. */
  const heights = Float32Array.from({ length: size * size }, (_, i) => (i % size > 0.4 * Math.floor(i / size) + 15 ? 3 : -1));
  const drawn = smoothShore(heights, size);
  /** Dónde cruza el cero cada fila y lo que se aparta de la recta. */
  const wobble = (z) => {
    const off = [];
    for (let row = 5; row < size - 5; row++) {
      for (let col = 1; col < size; col++) {
        const [a, b] = [z[row * size + col - 1], z[row * size + col]];
        if (a <= 0 && b > 0) off.push(col - 1 + a / (a - b) - 0.4 * row);
      }
    }
    return Math.max(...off) - Math.min(...off);
  };
  assert.ok(wobble(drawn) < 0.75 * wobble(heights), `${wobble(drawn)} frente a ${wobble(heights)}`);
  heights.forEach((metres, i) => {
    if (metres > 0 || i < size || i % size === 0) assert.equal(drawn[i], metres);
    else assert.ok(drawn[i] <= metres && drawn[i] >= -9);
  });
});

test('los avisos existen en ambos idiomas, y los de la casa y el cauce son de cuatro palabras como mucho', () => {
  const read = (lang, key) => key.split('.').reduce((node, part) => node[part], TEXTS[lang]);
  for (const lang of ['eu', 'es']) assert.ok(read(lang, ONE_DAM).length > 20 && read(lang, ONE_DAM).length < 80);
  assert.deepEqual(['eu', 'es'].map((lang) => read(lang, ON_HOUSES)), ['Ez etxeen gainean', 'No sobre edificios']);
  assert.deepEqual(['eu', 'es'].map((lang) => read(lang, OFF_STREAM)), ['Erreka txikian jarri', 'Colócala en un arroyo']);
  // Salen al pasar por encima, sin tener que intentar poner la pieza.
  for (const key of [ON_HOUSES, OFF_STREAM]) assert.ok(AT_ONCE.includes(key));
});
