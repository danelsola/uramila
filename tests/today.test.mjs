/** La comparación de 2100 con hoy, sin navegador: cuándo se guarda y se borra la referencia, qué áreas gana el agua, dónde mira la cámara, dónde cabe la etiqueta y a qué ritmo parpadea. */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { describe, test } from 'node:test';
import { Blink, BLINK_SECONDS, SIDE_SECONDS } from '../src/game/blink.ts';
import { gainedCells, gainFocus, Today } from '../src/game/today.ts';
import { noWater } from '../src/sim/wire.ts';
import { clearSpot } from '../src/ui/freeArea.ts';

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

test('áreas ganadas: las que llegan a 15 cm en 2100 y hoy no, sin contar el mar', () => {
  //                    seca, igual, justo, casi, ya inundada, baja, mar
  const before = Uint16Array.of(0, 900, 149, 0, 150, 400, 0);
  const after = Uint16Array.of(0, 900, 150, 149, 800, 100, 900);
  const sea = Uint8Array.of(0, 0, 0, 0, 0, 0, 1);
  assert.deepEqual([...gainedCells(before, after, sea)], [0, 0, 1, 0, 0, 0, 0]);
});

describe('a dónde mira la cámara al comparar', () => {
  const N = 100;
  /** Un mapa vacío con cuadrados de unos: [columna, fila, lado]. */
  const cells = (...squares) => {
    const all = new Uint8Array(N * N);
    for (const [col, row, side] of squares) {
      for (let y = row; y < row + side; y++) all.fill(1, y * N + col, y * N + col + side);
    }
    return all;
  };
  const near = (spot, x, y) => assert.ok(spot && Math.hypot(spot.x - x, spot.y - y) < 0.03, JSON.stringify(spot));
  const none = cells();

  test('donde se mojan más casas nuevas, aunque el agua gane más campo en otro sitio', () => {
    const houses = [[0.7, 0.3], [0.72, 0.31], [0.71, 0.28], [0.2, 0.8]].map(([x, y]) => ({ x, y }));
    near(gainFocus(cells([10, 10, 18], [69, 28, 4]), none, houses), 0.71, 0.3);
  });

  test('sin casas nuevas, en el casco; y sin casco, donde más agua haya de nuevas', () => {
    const gained = cells([10, 10, 16], [60, 60, 6]);
    near(gainFocus(gained, cells([55, 55, 20]), []), 0.63, 0.63);
    near(gainFocus(gained, none, []), 0.18, 0.18);
  });

  test('un charco suelto no arrastra el plano, y en una esquina no se sale', () => {
    near(gainFocus(cells([40, 40, 8], [90, 5, 1]), none, []), 0.44, 0.44);
    near(gainFocus(cells([97, 97, 3]), none, []), 0.985, 0.985);
    near(gainFocus(none, none, [{ x: 1, y: 1 }]), 0.995, 0.995);
  });

  test('si el agua no gana nada no hay foco', () => {
    assert.equal(gainFocus(none, cells([0, 0, 100]), []), null);
  });
});

describe('el sitio de la etiqueta grande', () => {
  const box = (left, top, width, height) => ({ left, top, right: left + width, bottom: top + height });
  const pc = box(8, 8, 1424, 884);

  test('arriba y en el centro si está libre', () => {
    const taken = [box(16, 16, 240, 84), box(1060, 16, 364, 48), box(16, 440, 400, 440)];
    assert.deepEqual(clearSpot(188, 78, 720, pc, taken), { left: 626, top: 8 });
  });

  test('si no cabe entre los botones, baja lo justo; y nunca los toca', () => {
    const phone = box(8, 8, 374, 828);
    const taken = [box(8, 8, 81, 48), box(226, 8, 156, 48), box(18, 76, 72, 24), box(334, 64, 48, 48), box(8, 400, 374, 436)];
    const { left, top } = clearSpot(118, 50, 195, phone, taken);
    assert.deepEqual([left, top], [136, 64]);
  });

  test('si algo estorba en el centro, se aparta lo mínimo', () => {
    // El pueblo de nombre largo llega hasta el centro de la segunda fila, y debajo ya está la tarjeta.
    const { left, top } = clearSpot(118, 50, 160, box(8, 8, 304, 552), [box(8, 8, 304, 48), box(8, 64, 100, 40), box(264, 64, 48, 48), box(8, 122, 304, 430)]);
    assert.deepEqual([left, top], [116, 64]);
  });

  test('sin ningún hueco lo dice, en vez de tapar algo', () => {
    assert.equal(clearSpot(118, 50, 160, box(8, 8, 304, 552), [box(0, 0, 320, 540)]), null);
  });
});

/** Segundos en los que cambia el parpadeo, con fotogramas que duran lo que diga `frame`. */
const turnsWith = (frame) => {
  const blink = new Blink();
  const turns = [];
  for (let k = 0, now = 0; k < 5000; k++) {
    const dt = k === 0 ? 0.016 : frame(k);
    now += dt;
    const turn = blink.step(dt);
    if (turn) turns.push([turn, now]);
    if (turn === 'end') return turns;
  }
  throw new Error('no acaba');
};

test('tres pulsos completos, de Gaur a 2100, en unos 4,8 s: 0,75 s de Gaur y 0,85 de 2100', () => {
  const turns = turnsWith(() => 1 / 60);
  assert.deepEqual(turns.map(([turn]) => turn), ['gaur', 'e2100', 'gaur', 'e2100', 'gaur', 'e2100', 'end']);
  assert.deepEqual(SIDE_SECONDS, { gaur: 0.75, e2100: 0.85 });
  assert.ok(Math.abs(BLINK_SECONDS - 4.8) < 1e-9);
  const seconds = turns.at(-1)[1] - turns[0][1];
  assert.ok(seconds > 4.79 && seconds < 5, `${seconds} s`);
});

test('siempre por debajo de dos cambios por segundo, también a tirones (WCAG 2.3.1)', () => {
  for (const seconds of Object.values(SIDE_SECONDS)) assert.ok(1 / seconds < 1.5);
  for (const frame of [() => 1 / 144, () => 1 / 60, () => 0.05, (k) => (k % 7 === 0 ? 0.05 : 0.008)]) {
    const turns = turnsWith(frame);
    for (let k = 1; k < turns.length; k++) {
      const [[side, from], [, to]] = [turns[k - 1], turns[k]];
      assert.ok(to - from >= SIDE_SECONDS[side] - 1e-9, `${side}: ${to - from} s`);
    }
  }
});

test('la línea blanca de la huella ya no existe', () => {
  for (const file of ['outline', 'trace']) assert.equal(existsSync(new URL(`../src/water/${file}.ts`, import.meta.url)), false);
  for (const file of ['src/water/flood.ts', 'src/main.ts', 'src/game/game.ts', 'src/ui/hud.ts']) {
    assert.doesNotMatch(source(file), /outlineOf|createTrace|setTrace|showTrace|dropTrace|explainTrace/, file);
  }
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
