/** La cámara narrativa y el cielo de la lluvia, sin navegador. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { aimAt, clearTilt, downstream, keyPieces, stopsFor, upstreamOf } from '../src/scene/story.ts';
import { CLEAR_SKY, FLASH_GAP, FLASH_SECONDS, flashAt, LIGHTNING, MOODS, strikes } from '../src/scene/weather.ts';
import { RAINS, WATCH_SECONDS } from '../src/sim/config.ts';

const RAD = Math.PI / 180;
const { eu, es } = JSON.parse(readFileSync(new URL('../src/i18n/UI-TEXTOS-EU-ES.json', import.meta.url), 'utf8'));
const course = [[0.1, 0.5], [0.5, 0.5], [0.5, 0.9]];
const near = (a, b, margin = 1e-9) => assert.ok(Math.abs(a - b) <= margin, `${a} no es ${b}`);

test('las paradas: dos o tres, y la última siempre el casco', () => {
  assert.deepEqual([0, 1, 2, 6].map((pieces) => stopsFor(pieces).length), [2, 2, 3, 3]);
  for (const pieces of [0, 1, 2]) {
    const times = stopsFor(pieces);
    assert.deepEqual(times, times.toSorted((a, b) => a - b));
    // A velocidad doble, cada una dura lo bastante para llegar y leer.
    for (const [k, at] of times.entries()) assert.ok((((times[k + 1] ?? 1) - at) * WATCH_SECONDS) / 2 > 3.6);
  }
});

test('una o dos piezas, de aguas arriba a aguas abajo y de tipos distintos', () => {
  const piece = (type, x, y) => ({ type, x, y });
  const pick = (...pieces) => keyPieces(pieces, (one) => downstream(course, one));
  const [low, middle, high, other] = [piece('basoa', 0.5, 0.85), piece('basoa', 0.45, 0.52), piece('basoa', 0.12, 0.48), piece('horma', 0.48, 0.7)];
  assert.deepEqual(pick(), []);
  assert.deepEqual(pick(low), [low]);
  assert.deepEqual(pick(low, middle, high), [high, low]);
  assert.deepEqual(pick(low, other, middle, high), [high, other]);
  assert.deepEqual(pick(low, other), [other, low]);
});

test('sin piezas, la primera parada es el cauce antes de llegar al casco', () => {
  const spot = upstreamOf(course, { x: 0.52, y: 0.6 });
  near(spot.x, 0.44);
  near(spot.y, 0.5);
  assert.deepEqual(upstreamOf(course, { x: 0.1, y: 0.5 }), { x: 0.1, y: 0.5 });
});

test('la cámara sube cuando una ladera taparía lo que se mira, y lo deja centrado', () => {
  const least = 40 * RAD;
  assert.equal(clearTilt(() => 0.5, { x: 0, z: 0 }, 0, least), least);
  const wall = (x, z) => (z > 1 && z < 1.4 ? 1.6 : 0);
  const tilt = clearTilt(wall, { x: 0, z: 0 }, 0, least);
  assert.ok(tilt > Math.atan2(1.5, 1.4) && tilt <= 66 * RAD);
  assert.equal(clearTilt(wall, { x: 0, z: 0 }, Math.PI, least), least); // Por detrás no estorba.
  near(aimAt({ x: 1, z: 2 }, 0.5, 0, 45 * RAD).z, 1.5);
});

test('cada lluvia tiene su cielo, más cerrado cuanto más fuerte, sin apagar la maqueta', () => {
  const light = (hex) => {
    const [r, g, b] = [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const skies = [CLEAR_SKY, ...RAINS.map((rain) => MOODS[rain])];
  for (const [k, mood] of skies.entries()) {
    if (k === 0) continue;
    assert.ok(light(mood.studio) < light(skies[k - 1].studio));
    assert.ok(mood.sunPower < skies[k - 1].sunPower);
    // La luz ambiental casi no baja: de ella dependen los colores del agua y de las casas.
    assert.ok(mood.skyPower >= 0.9 * CLEAR_SKY.skyPower);
    const [r, , b] = [1, 3, 5].map((at) => parseInt(mood.studio.slice(at, at + 2), 16));
    assert.ok(b > r, 'tira a azul');
  }
  // El texto oscuro que va directamente sobre el fondo se sigue leyendo (4,5:1).
  assert.ok((light(MOODS.euriJasa.studio) + 0.05) / (light('#3b2d20') + 0.05) > 4.5);
});

test('relámpagos: dos como mucho, solo con Euri-jasa, suaves y muy lejos de tres por segundo', () => {
  assert.deepEqual([LIGHTNING.zirimiriLuzea, LIGHTNING.zaparrada], [[], []]);
  const at = LIGHTNING.euriJasa;
  assert.ok(at.length >= 1 && at.length <= 2);
  for (let k = 1; k < at.length; k++) assert.ok(((at[k] - at[k - 1]) * WATCH_SECONDS) / 2 > 3);
  assert.ok(FLASH_GAP > 1 && FLASH_SECONDS < 1);
  // Una sola subida y una sola bajada, sin escalones.
  let [last, turns, rising] = [0, 0, true];
  for (let age = 0; age <= 1.2; age += 1 / 60) {
    const now = flashAt(age);
    assert.ok(now >= 0 && now <= 1 && Math.abs(now - last) < 0.25);
    if (now !== last && now > last !== rising) [rising, turns] = [now > last, turns + 1];
    last = now;
  }
  assert.equal(turns, 1);
  assert.equal(last, 0);
  let seen = 0;
  for (let k = 1; k <= 1000; k++) seen += strikes('euriJasa', (k - 1) / 1000, k / 1000);
  assert.equal(seen, at.length);
});

test('micro-etiquetas: las acordadas, breves y con las reglas de estilo', () => {
  assert.deepEqual(eu.jokoa.kamera, {
    basoa: 'Basoa urari eusten',
    lurzorua: 'Lurzorua ura xurgatzen',
    presa: 'Presa emaria moteltzen',
    horma: 'Horma ura bideratzen',
    herrigunea: 'Ura herrigunean',
  });
  assert.deepEqual(es.jokoa.kamera, {
    basoa: 'El bosque frena el agua',
    lurzorua: 'El suelo absorbe agua',
    presa: 'La presa frena el caudal',
    horma: 'El muro desvía el agua',
    herrigunea: 'El agua en el casco',
  });
  assert.doesNotMatch(JSON.stringify([eu.jokoa.kamera, es.jokoa.kamera]), /[—–]|\p{Extended_Pictographic}|\bIA\b|\bUPV\b|m³|1 hatz/u);
});
