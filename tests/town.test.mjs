import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { OFF_TOWN, whyInvalid } from '../src/game/rules.ts';
import { townCentre } from '../src/game/zones.ts';
import { asphalted, coversTown } from '../src/overlays/masks.ts';
import { flowCrossings, otherExits, riverCrossings } from '../src/sim/course.ts';
import { Catalog } from '../src/town/catalog.ts';

const n = 64;
const sideM = 64 * 20;
const cell = (x, y) => y * n + x;
const mask = (is) => Uint8Array.from({ length: n * n }, (_, i) => (is(i % n, Math.floor(i / n)) ? 1 : 0));

// --- Suelo permeable ---
const urban = mask((x, y) => x >= 28 && x < 36 && y >= 28 && y < 36);
const river = mask((x) => x === 32);
const board = (soil) => ({
  n, sideM, wide: true, urban, river, soil, streams: river, damMax: 100,
  cells: new Float32Array(n * n).fill(10), relief: new Float32Array(n * n).fill(10), channel: river, paved: urban,
});
const at = (x, y, type = 'lurzorua') => ({ type, x: (x + 0.5) / n, y: (y + 0.5) / n, angle: 0, side: 1 });

test('el suelo permeable va en el casco y a 60 m, no en el monte ni en el cauce', () => {
  const on = board(asphalted(urban, river, n, sideM));
  assert.equal(whyInvalid(on, at(30, 30), []), null);
  assert.equal(whyInvalid(on, at(25, 30), []), null); // A 60 m de las casas.
  assert.equal(whyInvalid(on, at(24, 30), []), OFF_TOWN);
  assert.equal(whyInvalid(on, at(5, 5), []), OFF_TOWN);
  assert.equal(whyInvalid(on, at(32, 30), []), OFF_TOWN); // Cauce.
  assert.equal(whyInvalid(on, at(5, 5, 'basoa'), []), null); // Solo afecta a esta pieza.
});

test('sin máscara urbana no se bloquea', () => {
  assert.equal(asphalted(new Uint8Array(n * n), river, n, sideM), null);
  assert.equal(whyInvalid({ ...board(null), paved: new Uint8Array(n * n) }, at(5, 5), []), null);
});

test('sin máscara urbana, pero con calles, no cabe un suelo que no toque ninguna', () => {
  const streets = { ...board(null), urban: new Uint8Array(n * n), paved: mask((x) => x === 40) };
  assert.equal(whyInvalid(streets, at(45, 30), []), null);
  assert.equal(whyInvalid(streets, at(12, 30), []), OFF_TOWN);
  assert.equal(whyInvalid({ ...streets, wide: false }, at(12, 30), []), null); // Ondarroa no tiene ese límite.
});

// --- Casco propio y casco vecino ---
test('la huella de un núcleo vecino no vale por la del pueblo', () => {
  const alpha = (is) => ({ w: 300, h: 300, alpha: Uint8Array.from({ length: 9e4 }, (_, i) => (is(i % 300, Math.floor(i / 300)) ? 255 : 0)) });
  const core = { x: 0.5, y: 0.5 };
  const next = alpha((x, y) => x < 115 && y > 100 && y < 200);
  assert.equal(coversTown(next, 3800, core), false);
  assert.equal(coversTown(alpha((x, y) => Math.hypot(x - 150, y - 150) < 25), 3800, core), true);
});

test('el rótulo se queda junto al centro real aunque el vecino sea mayor', () => {
  const both = mask((x, y) => (x < 14 && y > 20 && y < 44) || (x > 34 && x < 38 && y > 30 && y < 34));
  const spot = townCentre(both, n, 3800, { x: 0.5, y: 0.5 });
  assert.ok(Math.hypot(spot.x - 0.5, spot.y - 0.5) * 3800 <= 351);
  assert.deepEqual(townCentre(new Uint8Array(n * n), n, 3800, { x: 0.4, y: 0.6 }), { x: 0.4, y: 0.6 });
});

// --- Sentido del río ---
const flow = (height, extra = {}) =>
  riverCrossings({
    n, sideM: 3800, inlets: [], river: mask((x, y) => y === 32 || (x === 40 && y < 32)),
    cells: Float32Array.from({ length: n * n }, (_, i) => height(i % n, Math.floor(i / n))),
    named: [[0.1, 0.51], [0.5, 0.51], [0.9, 0.51]], ...extra,
  });

test('el río entra por el borde alto y sale por el bajo; el afluente no cuenta', () => {
  const east = flow((x) => 100 - x);
  assert.deepEqual(east.map(({ kind, x }) => [kind, x < 0.5]), [['in', true], ['out', false]]);
  assert.ok(east.every(({ dx }) => dx > 0.9));
  const west = flow((x) => x);
  assert.deepEqual(west.map(({ kind, x }) => [kind, x < 0.5]), [['in', false], ['out', true]]);
  assert.ok(west.every(({ dx }) => dx < -0.9));
});

test('en un llano sin datos de la red, o sin río con nombre, no hay flechas', () => {
  assert.deepEqual(flow(() => 5), []);
  assert.deepEqual(flow((x) => x, { named: [] }), []);
});

// Una divisoria: el río con nombre sale por el este y una red parecida, por el sur; hay además una regata corta al oeste.
const divide = (length, extra = {}) => {
  const river = mask((x, y) => (y === 20 && x >= 24) || (x === 20 && y >= n - length) || (y === 50 && x < 8));
  const cells = Float32Array.from({ length: n * n }, (_, i) => 200 - 2 * Math.hypot((i % n) - 22, Math.floor(i / n) - 20));
  const course = { n, sideM: 3800, inlets: [], river, cells, named: [[0.45, 0.32], [0.7, 0.32], [0.95, 0.32]], ...extra };
  return otherExits(course, riverCrossings({ ...course, inlets: [] }));
};

test('en una divisoria llevan flecha de salida los cauces comparables; los cortos, no', () => {
  const [south, ...rest] = divide(36);
  assert.equal(rest.length, 0);
  assert.equal(south.kind, 'out');
  assert.ok(Math.abs(south.x - 20.5 / n) < 0.02 && south.y > 0.98 && south.dy > 0.9);
  assert.deepEqual(divide(14), []); // Menos de la mitad que el principal.
});

test('si entra un río de fuera, o no se sabe cuál es el principal, no hay más flechas', () => {
  assert.deepEqual(divide(36, { inlets: [[0.99, 0.2, 50, 0.5, 0.99]] }), []);
  assert.deepEqual(divide(36, { named: [] }), []);
});

test('nunca hay más de tres salidas', () => {
  const river = mask((x, y) => (y === 32 && x > 36) || (y === 32 && x < 28) || (x === 32 && y > 36) || (x === 32 && y < 28));
  const cells = Float32Array.from({ length: n * n }, (_, i) => 200 - 2 * Math.hypot((i % n) - 32, Math.floor(i / n) - 32));
  const course = { n, sideM: 3800, inlets: [], river, cells, named: [[0.6, 0.51], [0.75, 0.51], [0.95, 0.51]] };
  const main = riverCrossings(course);
  assert.deepEqual(main.map(({ kind }) => kind), ['out']);
  assert.equal(otherExits(course, main).length, 2);
});

// --- Flechas de un municipio, con su respaldo ---
// Una ría llana como la del Oria en Usurbil: entra por el este, sale por el oeste y casi todo está al nivel del mar.
const estuary = ({ inlets = [[0.989, 0.51, 801.8, 0, 0.51]], height = (x) => (x > 50 ? 0.4 : 0), ...extra } = {}) =>
  flowCrossings({
    n, sideM: 3800, coastal: true, inlets, river: mask((x, y) => y === 32),
    cells: Float32Array.from({ length: n * n }, (_, i) => (Math.floor(i / n) === 32 ? height(i % n) : 20)),
    named: [[0.1, 0.51], [0.5, 0.51], [0.9, 0.51]],
    beds: [Array.from({ length: 40 }, (_, k) => cell(n - 1 - k, 32))], // El lecho del motor acaba dentro, en la ría.
    ...extra,
  });
const kinds = (marks) => marks.map(({ kind }) => kind);

test('ría llana, como en Usurbil: se ve por dónde entra el río y por dónde sigue', () => {
  const [into, out, ...rest] = estuary();
  assert.equal(rest.length, 0);
  assert.ok(into.kind === 'in' && into.x > 0.98 && into.dx < -0.9);
  assert.ok(out.kind === 'out' && out.x < 0.02 && out.dx < -0.9);
});

test('si la ría acaba en el mar, como en Orio, solo lleva la flecha de entrada', () => {
  assert.deepEqual(kinds(estuary({ inlets: [[0.989, 0.51, 831.5, null, null]] })), ['in']);
});

test('en la costa no se marca un cruce que la red hidrográfica no confirma', () => {
  // La red dice que la crecida entra por el sur: manda ella, y no el extremo del río del rótulo.
  const south = Array.from({ length: 20 }, (_, k) => cell(20, n - 1 - k));
  const [into, ...rest] = estuary({ inlets: [[0.33, 0.99, 1759.6, null, null]], beds: [south] });
  assert.equal(rest.length, 0);
  assert.ok(into.kind === 'in' && into.y > 0.98 && into.dy < -0.9);
});

test('interior: si no se puede seguir el río del rótulo, van la entrada y la salida de los lechos del motor', () => {
  const through = Array.from({ length: n }, (_, k) => cell(n - 1 - k, 32));
  const lost = { coastal: false, named: [[0.5, 0.51]], beds: [through] };
  assert.deepEqual(kinds(estuary(lost)), ['in', 'out']);
  // Si el lecho acaba junto a otra entrada, su salida es dudosa.
  assert.deepEqual(kinds(estuary({ ...lost, beds: [through, [cell(0, 34), cell(1, 34)]] })), ['in', 'in']);
});

test('interior: si el río del rótulo nace dentro, conserva su salida y se añade lo que entra de fuera', () => {
  const north = Array.from({ length: 30 }, (_, k) => cell(40, k));
  const marks = estuary({
    coastal: false, height: (x) => x, named: [[0.1, 0.51], [0.4, 0.51]], river: mask((x, y) => y === 32 && x < 30),
    inlets: [[0.63, 0.01, 12, 0, 0.51]], beds: [north],
  });
  assert.deepEqual(kinds(marks), ['in', 'out']);
  assert.ok(marks[0].y < 0.02 && marks[0].dy > 0.9);
  assert.ok(marks[1].x < 0.02 && marks[1].dx < -0.9);
});

test('con el río del rótulo entero no se añade ningún afluente, y sin entradas no se inventa ninguna', () => {
  const north = Array.from({ length: 30 }, (_, k) => cell(40, k));
  const whole = { coastal: false, height: (x) => x };
  assert.deepEqual(kinds(estuary({ ...whole, beds: [north] })), ['in', 'out']);
  assert.deepEqual(estuary({ inlets: [], beds: [] }), []);
  assert.deepEqual(kinds(estuary({ named: undefined, beds: [north] })), ['in']);
});

test('un lecho de una sola celda, que entra directo a la ría, lleva la flecha recta hacia dentro', () => {
  for (const [spot, dx, dy] of [[cell(20, n - 1), 0, -1], [cell(20, 0), 0, 1], [cell(0, 20), 1, 0], [cell(n - 1, 20), -1, 0]]) {
    const [mark] = estuary({ named: undefined, beds: [[spot]] });
    assert.ok(Math.hypot(mark.dx - dx, mark.dy - dy) < 1e-9, `${mark.dx}, ${mark.dy}`);
  }
});

test('Usurbil: los datos de la red dan la entrada y la salida del Oria', () => {
  const [inlet] = JSON.parse(readFileSync(new URL('../src/data/ibai-sarrerak.json', import.meta.url), 'utf8')).usurbil;
  const [x, , , outX] = inlet;
  assert.ok(x > 0.95 && outX === 0);
});

// --- Pueblo aleatorio y textos ---
const { items } = JSON.parse(readFileSync(new URL('../public/data/municipios-euskadi.json', import.meta.url), 'utf8'));
test('el sorteo recorre los 252 y nunca repite el actual', () => {
  const catalog = new Catalog(items);
  assert.equal(items.length, 252);
  const seen = new Set(Array.from({ length: 251 }, (_, k) => catalog.random('tolosa', () => (k + 0.5) / 251).id));
  assert.equal(seen.size, 251);
  assert.ok(!seen.has('tolosa'));
  assert.ok(!catalog.featured().some(({ id }) => id === 'donostia'));
  assert.equal(new Catalog([items[0]]).random(items[0].id), undefined);
});

test('textos: sin erratas conocidas ni rayas, y «Zigilatutako zoruak» en segundo lugar', () => {
  const raw = readFileSync(new URL('../src/i18n/UI-TEXTOS-EU-ES.json', import.meta.url), 'utf8');
  assert.doesNotMatch(raw, /en\u00a0?euskera|[—–]/);
  const { eu, es } = JSON.parse(raw);
  // En euskera, siempre «AA»; en castellano, «IA».
  assert.doesNotMatch(JSON.stringify(eu), /\bIA\b/);
  assert.doesNotMatch(JSON.stringify(es), /\bAA\b/);
  assert.equal(eu.fitxak.estekak[1].gaia, eu.jokoa.lurzorua);
  assert.equal(es.fitxak.estekak[1].gaia, es.jokoa.lurzorua);
  for (const { iturria } of es.fitxak.estekak) assert.match(iturria, / · en euskera$/);
});

test('reutilizar: los créditos enlazan al apartado del README de cada idioma', () => {
  const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
  const texts = JSON.parse(read('../src/i18n/UI-TEXTOS-EU-ES.json'));
  // Como lo hace GitHub: en minúsculas y con guiones.
  const readme = read('../README.md');
  const anchors = [...readme.matchAll(/^## (.+)$/gm)].map(([, title]) => title.toLowerCase().replaceAll(' ', '-'));
  for (const [lang, atala] of [['eu', 'nola-berrerabili-edo-egokitu-uramila'], ['es', 'cómo-reutilizar-o-adaptar-uramila']]) {
    const { testua, berrerabili } = texts[lang].iturriak.kredituak.find((entry) => entry.berrerabili);
    // La licencia se dice una sola vez.
    assert.equal(testua.match(/\bMIT\b/g).length, 1);
    assert.equal(berrerabili.testua, undefined);
    assert.equal(decodeURIComponent(berrerabili.atala), atala);
    assert.ok(anchors.includes(atala), atala);
  }
  const [, basque] = readme.match(/^## Nola berrerabili(.+?)^## /ms);
  assert.doesNotMatch(basque, /\bIA\b/);
  // En euskera, «AA-tresna», siempre con guion.
  for (const text of [JSON.stringify(texts.eu), basque, read('../GARAPENA.md')]) {
    assert.match(text, /\bAA-tresna/);
    assert.doesNotMatch(text, /\bAA\s+tresn/);
  }
});

test('publicación: solo se guardan para siempre los archivos con hash', () => {
  const headers = readFileSync(new URL('../public/_headers', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
  assert.equal(headers, '/assets/*\n  Cache-Control: public, max-age=31536000, immutable\n');
});

test('textos: reglas de estilo en la interfaz, mismas claves y atribución oficial', () => {
  const raw = readFileSync(new URL('../src/i18n/UI-TEXTOS-EU-ES.json', import.meta.url), 'utf8');
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  for (const text of [raw, html]) assert.doesNotMatch(text, /—|\p{Extended_Pictographic}\uFE0F|\p{Emoji_Presentation}|\bUPV\b|m³|orbanik|mancha/u);
  const { eu, es } = JSON.parse(raw);
  const keys = (node, path = '') =>
    Object.entries(node).flatMap(([key, value]) =>
      key.startsWith('_') ? [] : value && typeof value === 'object' ? keys(value, `${path}${key}.`) : [path + key],
    );
  assert.deepEqual(keys(eu).sort(), keys(es).sort());
  for (const { iturriak } of [eu, es]) {
    const [ura, base] = iturriak.zerrenda;
    assert.match(ura.nork, /WMS_URA.*Eusko Jaurlaritza \/ Gobierno Vasco/);
    assert.match(base.nork, /WMS_KARTOGRAFIA.*Eusko Jaurlaritza \/ Gobierno Vasco/);
    // El aviso «sin zonas inundables» enlaza a la misma ficha que los créditos.
    assert.equal(html.split(ura.estekak[0].url).length, 3);
  }
});

test('catálogo: sin mar ni ría en el encuadre no hay costa, y Eltziego lleva el Ebro', () => {
  const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
  const { items } = read('../public/data/municipios-euskadi.json');
  const town = (id) => items.find((item) => item.id === id);
  for (const id of ['aia', 'zestoa', 'amoroto', 'gatika', 'berriatua']) assert.equal(town(id).isCoastal, false, id);
  assert.equal(items.filter(({ isCoastal }) => isCoastal).length, 50);
  assert.equal(town('eltziego').river, 'Ebro');
  // El rótulo va sobre el Ebro, en la esquina sureste, y no sobre el Riomayor, que cruza el casco.
  for (const [x, y] of read('../src/data/ibai-bideak.json').eltziego) assert.ok(x > 0.7 && y > 0.8, `${x}, ${y}`);
});

test('textos: capas, clima, límites del modelo y aviso de URA', () => {
  const { eu, es } = JSON.parse(readFileSync(new URL('../src/i18n/UI-TEXTOS-EU-ES.json', import.meta.url), 'utf8'));
  const expected = [
    [eu, 'itsasoaren batez besteko maila', 'Ez ditu simulatzen estolderia, urtegiak, lurperatutako ibaiak, karsta ezta mareak edo olatuak ere.', 'ez tokiko euri-pilaketak).'],
    [es, 'nivel medio del mar', 'No modela alcantarillado, embalses, ríos soterrados, karst ni mareas u oleaje.', 'no encharcamientos por lluvia local).'],
  ];
  for (const [{ iturriak, jokoa, uraGeruza }, sea, limits, blank] of expected) {
    assert.match(iturriak.zerrenda[0].geruzak, /\beema_costeras\b/);
    const owners = iturriak.zerrenda.map(({ nork }) => nork);
    assert.ok(owners.some((nork) => nork.includes('Ihobe / AZTI (Urban Klima 2050)')));
    assert.ok(owners.some((nork) => nork.includes('Ihobe (INPLU')));
    assert.ok(jokoa.klima.kostaldea.e2050.endsWith(`${sea} +26 cm`));
    assert.ok(jokoa.klima.kostaldea.e2100.endsWith(`${sea} +75 cm`));
    assert.equal(iturriak.kredituak.filter(({ testua }) => testua.includes(limits)).length, 1);
    assert.ok(uraGeruza.eremurikEz.endsWith(blank));
  }
});
