import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { TOUR_START, tourEnds, tourStep } from '../src/game/tour.ts';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const texts = JSON.parse(read('../src/i18n/UI-TEXTOS-EU-ES.json'));
/** Los espacios duros de los porcentajes no cambian lo que se lee. */
const plain = (text) => text.replaceAll('\u00a0', ' ');

test('los siete pasos salen del estado de la partida, en orden', () => {
  let facts = { ...TOUR_START };
  const after = (change) => tourStep((facts = { ...facts, ...change }));
  assert.equal(after({}), 1); // Se puede elegir pueblo mientras carga el primero.
  assert.equal(after({ phase: 'prep' }), 1);
  assert.equal(after({ chosen: true, phase: 'loading' }), null);
  assert.equal(after({ phase: 'prep' }), 2);
  assert.equal(after({ explored: true }), 3); // Ha movido la maqueta o ha pulsado «Jarraitu».
  assert.equal(after({ step: 'risk' }), 3);
  assert.equal(after({ step: 'place' }), 4);
  assert.equal(after({ holding: true }), 5);
  assert.equal(after({ pieces: 1 }), 6);
  assert.equal(after({ holding: false, pieces: 2 }), 6);
  assert.equal(after({ phase: 'rain' }), null);
  assert.equal(after({ phase: 'result' }), 7);
});

test('con el dedo la guía va del pueblo a las zonas de URA, sin paso 2', () => {
  let facts = { ...TOUR_START, explored: true };
  const after = (change) => tourStep((facts = { ...facts, ...change }));
  const seen = [{ phase: 'prep' }, { chosen: true }, { step: 'risk' }, { step: 'place' }, { holding: true }, { pieces: 1 }, { phase: 'result' }].map(after);
  assert.deepEqual(seen, [1, 3, 3, 4, 5, 6, 7]);
});

test('quien se adelanta o se echa atrás ve el paso que le corresponde', () => {
  const at = (change) => tourStep({ ...TOUR_START, phase: 'prep', ...change });
  assert.equal(at({ step: 'risk' }), 3); // Ha abierto el mapa de URA sin pasar por el selector.
  assert.equal(at({ explored: true }), 1); // Mover la maqueta antes de elegir pueblo no salta el selector.
  assert.equal(at({ chosen: true, step: 'risk' }), 3); // Del paso 2, directo a las zonas de URA…
  assert.equal(at({ chosen: true, step: 'place' }), 4); // … o a las piezas.
  assert.equal(at({ step: 'place', holding: true }), 5);
  assert.equal(at({ step: 'place', holding: false }), 4); // Ha soltado la pieza.
  assert.equal(at({ phase: 'result', step: 'place' }), null); // Sin piezas no hay nada que comparar.
});

test('la guía acaba al dejar el resultado, y solo entonces', () => {
  const facts = (phase) => ({ ...TOUR_START, phase, step: 'place', pieces: 1 });
  assert.equal(tourEnds(7, facts('result')), false);
  for (const phase of ['prep', 'loading']) assert.equal(tourEnds(7, facts(phase)), true);
  for (const shown of [null, 1, 2, 3, 4, 5, 6]) assert.equal(tourEnds(shown, facts('prep')), false);
});

test('textos de la guía: los acordados, sin rayas ni emojis', () => {
  const { eu, es } = texts;
  assert.deepEqual(Object.values(eu.gida.urratsak).map(plain), [
    'Hasteko, sakatu hemen herria aukeratzeko (bilatu zurea, aukeratu bat edo probatu ausazkoa).',
    'Arrastatu maketa biratzeko eta erabili gurpila zooma egiteko.',
    'Begiratu non gainezkatzen duen ibaiak (% 10, % 1, % 0,2); sakatu "Piezak jarri" hasteko.',
    'Aukeratu pieza bat, adibidez ibaiertzeko basoa.',
    'Sakatu ibaiaren ertzean pieza jartzeko (gehienez 6 jar ditzakezu).',
    'Jarri nahi beste pieza eta sakatu "Euria egin" emaitza ikusteko.',
    'Konparatu zure piezekin eta piezarik gabe. Gero probatu 2050 edo euri-jasa!',
  ]);
  assert.deepEqual(Object.values(es.gida.urratsak).map(plain), [
    'Para empezar, pulsa aquí para elegir pueblo (busca el tuyo, elige un ejemplo o prueba uno aleatorio).',
    'Arrastra la maqueta para girarla y usa la rueda para hacer zoom.',
    'Mira dónde desborda el río (10 %, 1 %, 0,2 %); pulsa "Colocar piezas" para empezar.',
    'Elige una pieza, por ejemplo el bosque de ribera.',
    'Toca junto al río para colocarla (puedes poner hasta 6).',
    'Coloca más piezas si quieres y pulsa "Hacer llover" para ver el resultado.',
    'Compara con y sin tus piezas. Luego prueba 2050 o lluvia torrencial.',
  ]);
  // Con el dedo: sin paso 2 y tan cortas que caben en una franja.
  assert.deepEqual(eu.gida.ukimenean, {
    u1: 'Sakatu hemen herria aukeratzeko.',
    u3: 'Begiratu uholde-eremuak eta sakatu "Piezak jarri".',
    u4: 'Aukeratu pieza bat, adibidez ibaiertzeko basoa.',
    u5: 'Ukitu ibaiertza, mugitu pieza eta sakatu "Jarri".',
    u6: 'Jarri beste pieza bat edo sakatu "Euria egin".',
    u7: 'Konparatu zure piezekin eta piezarik gabe.',
  });
  assert.deepEqual(es.gida.ukimenean, {
    u1: 'Pulsa aquí para elegir pueblo.',
    u3: 'Mira las zonas inundables y pulsa "Colocar piezas".',
    u4: 'Elige una pieza, por ejemplo el bosque de ribera.',
    u5: 'Toca la orilla, ajusta la pieza y pulsa "Colocar".',
    u6: 'Coloca otra pieza o pulsa "Hacer llover".',
    u7: 'Compara con y sin tus piezas.',
  });
  assert.deepEqual([eu.gida.jarraitu, es.gida.jarraitu], ['Jarraitu', 'Seguir']);
  assert.deepEqual([eu.gida.saltatu, es.gida.saltatu], ['Saltatu', 'Saltar']);
  assert.deepEqual([eu.gida.berriro, es.gida.berriro], ['Gida berriro ikusi', 'Volver a ver la guía']);
  for (const { gida } of [eu, es]) {
    assert.doesNotMatch(JSON.stringify(gida), /[—–]|\p{Extended_Pictographic}|\bIA\b|\bUPV\b|m³/u);
  }
});

test('la guía llama a cada botón por su nombre', () => {
  for (const { gida, uraGeruza, jokoa } of [texts.eu, texts.es]) {
    for (const steps of [gida.urratsak, gida.ukimenean]) {
      assert.ok(steps.u3.includes(`"${uraGeruza.piezakJarri}"`));
      assert.ok(steps.u6.includes(`"${jokoa.hasi}"`));
    }
    assert.ok(gida.ukimenean.u5.includes(`"${jokoa.jarri}"`));
  }
  // «Euri-jasa» lleva guion en todas partes, como en su botón.
  assert.ok(texts.eu.gida.urratsak.u7.includes(texts.eu.jokoa.euriJasa.toLowerCase()));
  assert.doesNotMatch(JSON.stringify(texts.eu), /euri jasa/i);
});

test('del vídeo de la portada no queda nada', () => {
  const sources = ['../index.html', '../src/style.css', '../src/main.ts', '../src/config.ts', '../vite.config.js', '../src/i18n/UI-TEXTOS-EU-ES.json'];
  for (const path of sources) assert.doesNotMatch(read(path), /trailer|<video|tutorial-/i, path);
  assert.equal(existsSync(new URL('../public/media', import.meta.url)), false);
});
