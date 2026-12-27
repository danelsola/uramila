import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { hintFor } from '../src/game/hint.ts';

const report = { dams: 0, damsOver: 0, walls: 0, wallsDiverting: 0, held: 0.1, soft: 6, softDry: 0 };
const facts = { epoch: 'e2100', pieces: 6, forests: 3, soils: 3, close: true, wallsHurt: false, byRiver: true };
const hint = (changes = {}, inReport = {}) => hintFor({ ...facts, ...changes, report: { ...report, ...inReport } });

test('un muro que daña y una presa desbordada son lo primero', () => {
  assert.equal(hint({ wallsHurt: true, forests: 0 }, { dams: 1, damsOver: 1 }), 'horma');
  assert.equal(hint({ forests: 0, pieces: 3 }, { dams: 2, damsOver: 2, softDry: 4 }), 'gainezka');
  assert.equal(hint({ byRiver: false }, { dams: 1, damsOver: 1 }), 'gainezka');
});

test('sin bosque de ribera se pide bosque', () => {
  assert.equal(hint({ forests: 0, soils: 6 }), 'basoa');
  assert.equal(hint({ forests: 0, soils: 6, byRiver: false }), 'basoa');
  assert.equal(hint({ forests: 0, soils: 5, pieces: 5 }, { soft: 5 }), 'gehiago');
  assert.equal(hint({ forests: 0, soils: 0, pieces: 1 }, { dams: 1, soft: 0 }), 'gehiago');
});

test('con bosque, van antes la hondonada, el lugar y el clima', () => {
  assert.equal(hint({ byRiver: false }), 'hondonada');
  assert.equal(hint({}, { softDry: 3 }), 'lekua');
  assert.equal(hint({ forests: 6, soils: 0 }), 'klima');
  assert.equal(hint({ forests: 6, soils: 0, epoch: 'gaur' }), 'lekua');
  assert.equal(hint({ forests: 2, soils: 0, pieces: 2 }, { soft: 2 }), 'klima');
});

test('con bosque y suelo, primero las piezas que quedan y la presa solo si faltó poco', () => {
  assert.equal(hint({ pieces: 5, soils: 2 }, { soft: 5 }), 'gehiago');
  assert.equal(hint(), 'presa');
  assert.equal(hint({ epoch: 'gaur' }), 'presa');
  assert.equal(hint({ close: false }), 'klima');
  assert.equal(hint({ close: false, epoch: 'gaur' }), 'lekua');
  assert.equal(hint({ soils: 2 }, { dams: 1, soft: 5 }), 'klima');
});

test('la presa nunca sale sin bosque, sin suelo, con piezas libres o lejos del objetivo', () => {
  for (const epoch of ['gaur', 'e2050', 'e2100'])
    for (const close of [true, false])
      for (const byRiver of [true, false])
        for (let forests = 0; forests <= 6; forests++)
          for (let soils = 0; forests + soils <= 6; soils++)
            for (let dams = 0; forests + soils + dams <= 6; dams++)
              for (let walls = 0; forests + soils + dams + walls <= 6; walls++) {
                const pieces = forests + soils + dams + walls;
                const soft = forests + soils;
                for (let softDry = 0; softDry <= soft; softDry++) {
                  const got = hint({ epoch, close, byRiver, forests, soils, pieces }, { dams, walls, soft, softDry });
                  if (got === 'presa') assert.ok(forests > 0 && soils > 0 && pieces === 6 && close && dams === 0);
                  if (forests === 0) assert.equal(got, pieces < 6 ? 'gehiago' : 'basoa');
                }
              }
});

test('cada pista tiene su frase en los dos idiomas', () => {
  const texts = JSON.parse(readFileSync(new URL('../src/i18n/UI-TEXTOS-EU-ES.json', import.meta.url), 'utf8'));
  for (const lang of ['eu', 'es']) {
    const { pista, onurak } = texts[lang].jokoa.emaitza;
    for (const name of ['horma', 'basoa', 'presa', 'gainezka', 'hondonada', 'lekua', 'gehiago', 'klima']) assert.match(pista[name], /^Pista: /);
    assert.ok(onurak);
    assert.doesNotMatch(Object.values(pista).join() + onurak, /[—–]/);
  }
});
