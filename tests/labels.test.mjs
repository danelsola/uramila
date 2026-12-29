/** Rótulos de los municipios vecinos y flechas de entrada donde no hay río con nombre: la parte que no necesita navegador. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fitting } from '../src/scene/declutter.ts';
import { inletCrossings } from '../src/sim/course.ts';
import { frameOf } from '../src/town/frame.ts';
import { neighboursIn } from '../src/town/neighbours.ts';

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const { items } = read('../public/data/municipios-euskadi.json');
const find = (id) => items.find((town) => town.id === id);
const around = (id) => {
  const frame = frameOf(find(id));
  return neighboursIn(items, find(id), frame, frame.core);
};
const names = (id) => around(id).map(({ town }) => town.name);

// --- Vecinos en la maqueta ---
test('se rotulan los pueblos que caen dentro, del más próximo al más lejano', () => {
  assert.deepEqual(names('abaltzisketa'), ['Amezketa']);
  assert.deepEqual(names('beasain'), ['Lazkao']); // Ordizia queda 35 m fuera del encuadre.
  assert.deepEqual(names('pasaia'), ['Lezo', 'Errenteria']);
  assert.deepEqual(names('ordizia'), ['Arama', 'Itsasondo']);
  assert.deepEqual(names('ondarroa'), []);
});

test('Amezketa va al este de Abaltzisketa, y Abaltzisketa al oeste de Amezketa', () => {
  const [east] = around('abaltzisketa');
  const [west] = around('amezketa');
  assert.ok(east.x > 0.8 && east.x < 0.95 && Math.abs(east.y - 0.5) < 0.1);
  assert.ok(west.x < 0.2 && Math.abs(west.y - 0.5) < 0.1);
});

test('en los 252, ninguno es el propio pueblo, ni toca el borde, ni se junta con otro', () => {
  let total = 0;
  for (const town of items) {
    const { core } = frameOf(town);
    const found = around(town.id);
    total += found.length;
    found.forEach((spot, k) => {
      assert.notEqual(spot.town.id, town.id);
      assert.ok(Math.min(spot.x, spot.y, 1 - spot.x, 1 - spot.y) >= 0.03, `${town.id}: ${spot.town.id}`);
      for (const other of [core, ...found.slice(0, k)]) {
        assert.ok(Math.hypot(spot.x - other.x, spot.y - other.y) >= 0.08, `${town.id}: ${spot.town.id}`);
      }
    });
  }
  assert.ok(total > 100, `${total} rótulos`);
});

test('de dos vecinos casi en el mismo sitio queda el más próximo, y ninguno se pega al principal', () => {
  const town = { id: 'a', name: 'A', lat: 43.1, lon: -2.2 };
  const near = (id, east) => ({ id, name: id, lat: 43.1, lon: -2.2 + east });
  const frame = frameOf(town);
  const found = neighboursIn([near('lejos', 0.0125), near('cerca', 0.011), town, near('encima', 0.002)], town, frame, frame.core);
  assert.deepEqual(found.map((spot) => spot.town.id), ['cerca']);
});

// --- Sitio en la pantalla ---
const view = { width: 400, height: 800 };
const box = (x, y, w = 80) => ({ x, y, w, h: 26 });

test('manda el rótulo principal, y entre vecinos el que va antes', () => {
  const fixed = [box(200, 400)];
  assert.deepEqual(fitting(fixed, [box(230, 410), box(200, 500), box(220, 510), box(100, 300)], [], view), [false, true, false, true]);
  // Uno que no se ve no le quita el sitio a nadie.
  assert.deepEqual(fitting(fixed, [null, box(220, 510)], [], view), [false, true]);
});

test('no se enseña ninguno cortado por el borde de la pantalla', () => {
  assert.deepEqual(fitting([], [box(30, 400), box(380, 400), box(200, 8), box(200, 795), box(60, 400)], [], view), [false, false, false, false, true]);
});

test('para volver hace falta algo más de sitio que para quedarse: no parpadea', () => {
  const beside = [box(200, 428)];
  assert.deepEqual(fitting([box(200, 400)], beside, [true], view), [true]);
  assert.deepEqual(fitting([box(200, 400)], beside, [false], view), [false]);
});

// --- Flechas de entrada ---
const n = 64;
const cell = (x, y) => y * n + x;
const line = (length, at) => Array.from({ length }, (_, k) => at(k));

test('cada río que entra lleva su flecha hacia dentro, y la confluencia no cuenta como entrada', () => {
  const west = line(40, (k) => cell(k, 20));
  const south = line(30, (k) => cell(30, n - 1 - k));
  const joined = line(20, (k) => cell(30 + k, 33)); // Tras juntarse: empieza dentro.
  const marks = inletCrossings([west, south, joined, west, []], n, 3800);
  assert.deepEqual(marks.map(({ kind }) => kind), ['in', 'in']);
  const [fromWest, fromSouth] = marks;
  assert.ok(fromWest.x < 0.02 && fromWest.dx > 0.99);
  assert.ok(fromSouth.y > 0.98 && fromSouth.dy < -0.99);
});

test('sin ríos que entren no hay flechas', () => assert.deepEqual(inletCrossings([], n, 3800), []));

test('los municipios sin río con nombre y con entradas son estos cinco', () => {
  const [named, inlets] = [read('../src/data/ibai-bideak.json'), read('../src/data/ibai-sarrerak.json')];
  const only = items.map(({ id }) => id).filter((id) => !named[id] && inlets[id]);
  assert.deepEqual(only.sort(), ['abaltzisketa', 'elantxobe', 'ereno', 'gaintza', 'guardia']);
});
