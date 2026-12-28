/** La frase única de la tarjeta final. Sin navegador. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { feedbackFor } from '../src/game/feedback.ts';

const { eu, es } = JSON.parse(readFileSync(new URL('../src/i18n/UI-TEXTOS-EU-ES.json', import.meta.url), 'utf8'));
const report = { dams: 0, damsOver: 0, walls: 0, wallsDiverting: 0, soft: 0, softDry: 0, held: 0 };
const say = (facts, pieces = {}) =>
  feedbackFor({ noFigure: false, worse: false, verdict: 'irabazi', hint: null, effect: null, finding: null, upstream: false, ...facts, report: { ...report, ...pieces } });
const name = (said) => said && said.key.split('.').at(-1);

test('una sola frase, la más útil: muro que daña, río abajo, pista, hallazgo, río grande y balance', () => {
  const all = { verdict: 'gertu', hint: 'horma', effect: 'behera', finding: 'hormarenTranpa', upstream: true };
  assert.equal(name(say(all)), 'horma');
  assert.equal(name(say({ ...all, hint: 'basoa' })), 'behera');
  assert.equal(name(say({ ...all, hint: 'basoa', effect: null })), 'basoa');
  assert.equal(name(say({ ...all, hint: null, effect: null })), 'hormarenTranpa');
  assert.equal(name(say({ upstream: true })), 'ibaiHandia');
  assert.equal(name(say({}, { soft: 2, held: 0.3 })), 'atxikiAsko');
});

test('el balance no contradice al marcador', () => {
  assert.equal(name(say({ verdict: 'gertu' }, { soft: 1, held: 0.5 })), 'atxikiZati');
  assert.equal(name(say({ verdict: 'urrun' }, { soft: 1, held: 0.5 })), 'atxikiBestean');
  assert.equal(name(say({ verdict: 'urrun', worse: true }, { soft: 1, walls: 1, wallsDiverting: 1 })), 'hormaHerrira');
  // Con presas de por medio no se culpa solo a los muros.
  assert.equal(name(say({ verdict: 'urrun', worse: true }, { dams: 1, walls: 2, wallsDiverting: 2 })), 'hormaBeherak');
});

test('sin veredicto ya habla la comparación; sin mapa urbano, solo el balance', () => {
  assert.equal(say({ verdict: null, upstream: true }, { soft: 1 }), null);
  assert.deepEqual(say({ verdict: null, noFigure: true }, { dams: 2, damsOver: 1 }), {
    kind: 'balance', key: 'jokoa.emaitza.balantzea.presakGainezka', values: { n: '1', m: '2' },
  });
});

test('cada frase del balance existe en los dos idiomas', () => {
  const cases = [
    say({}, { soft: 1, held: 0.3 }), say({}, { soft: 1 }), say({ verdict: 'urrun' }, { soft: 1, held: 0.1 }), say({ verdict: 'urrun' }, { soft: 1 }),
    ...[1, 2].flatMap((count) => [
      say({}, { walls: count }), say({}, { walls: count, wallsDiverting: count }), say({ worse: true }, { walls: count, wallsDiverting: count }),
      say({ verdict: null, noFigure: true }, { dams: count }), say({ verdict: null, noFigure: true }, { dams: count, damsOver: 1 }),
    ]),
  ];
  for (const { key } of cases) for (const texts of [eu, es]) {
    const text = key.split('.').reduce((node, part) => node?.[part], texts);
    assert.ok(typeof text === 'string' && text, key);
  }
});
