/** Las reglas de las piezas y el encaje de las tarjetas en el Chrome instalado (véase `browser.mjs`). */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, describe, test } from 'node:test';
import { launch, PC, PHONE, SMALL } from './browser.mjs';

const TEXTS = JSON.parse(readFileSync(new URL('../src/i18n/UI-TEXTOS-EU-ES.json', import.meta.url), 'utf8'));
const DAM = '.bar [data-piece="presa"]';

let chrome;
let missing = false;
before(async () => {
  chrome = await launch();
  if (!chrome) missing = 'No hay Chrome instalado';
});
after(() => chrome?.close());

/** Abre Tolosa en el paso de las piezas. */
async function placing(options, lang = 'eu') {
  const visit = await chrome.visit(options, '?herria=tolosa');
  const { page } = visit;
  await page.waitForFunction(() => !document.querySelector('#start').disabled);
  await page.evaluate((lang) => {
    document.querySelector(`[data-lang="${lang}"]`).click();
    document.querySelector('#straight').click();
  }, lang);
  await page.waitForTimeout(700);
  return visit;
}
/** Pone piezas por su zona, como desde el teclado. */
const put = (page, plan) =>
  page.evaluate((plan) => {
    for (const [type, zone] of plan) {
      const button = document.querySelector(`.bar [data-piece="${type}"]`);
      if (button.getAttribute('aria-pressed') !== 'true') button.click();
      document.querySelector(`[data-zone="${zone}"]`).click();
      if (button.getAttribute('aria-pressed') === 'true') button.click();
    }
  }, plan);
const isOff = (page) => page.getAttribute(DAM, 'aria-disabled');
/** Edificios dibujados. */
const houses = (page) =>
  page.evaluate(() => {
    let count = 0;
    window.ibaiari.scene.traverse((mesh) => mesh.isInstancedMesh && mesh.geometry.getAttribute('aState') && (count += mesh.count));
    return count;
  });
/** Dónde cae en pantalla un punto del mapa. */
const onScreen = (page, x, y) =>
  page.evaluate(([x, y]) => {
    const { camera, world } = window.ibaiari;
    const spot = world().ground.place({ x, y }).project(camera);
    const { left, top, width, height } = document.querySelector('canvas').getBoundingClientRect();
    return [left + ((spot.x + 1) / 2) * width, top + ((1 - spot.y) / 2) * height];
  }, [x, y]);

describe('reglas de las piezas', { concurrency: 2 }, () => {
  for (const [name, options] of [['PC', PC], ['móvil', PHONE]]) {
    test(`en ${name}, con una presa puesta su botón se apaga, dice por qué y vuelve al quitarla`, async (t) => {
      if (missing) return t.skip(missing);
      const { context, page, errors } = await placing(options);
      assert.notEqual(await isOff(page), 'true');
      await put(page, [['presa', 'goikoIbilgua']]);
      assert.equal(await page.textContent('#counter'), '1/6');
      assert.equal(await isOff(page), 'true');
      const [off, on] = await page.evaluate(
        ([dam]) => [dam, '.bar [data-piece="basoa"]'].map((which) => parseFloat(getComputedStyle(document.querySelector(`${which} svg`)).opacity)),
        [DAM],
      );
      assert.ok(off < 0.5 && on === 1, `opacidad ${off} y ${on}`);
      // Sin cifras de cupo en la barra.
      assert.doesNotMatch(await page.textContent(DAM), /\d/);
      await page.evaluate((dam) => document.querySelector(dam).click(), DAM);
      assert.equal(await page.textContent('#notice'), TEXTS.eu.jokoa.oharra.presaBakarra);
      assert.equal(await page.getAttribute(DAM, 'aria-pressed'), 'false');
      // Las demás siguen libres hasta seis.
      await put(page, [['basoa', 'goikoIbilgua'], ['basoa', 'lautada'], ['lurzorua', 'hirigunea'], ['lurzorua', 'hirigunea'], ['horma', 'lautada']]);
      assert.equal(await page.textContent('#counter'), '6/6');
      await page.evaluate(() => document.querySelector('#clear').click());
      assert.equal(await page.textContent('#counter'), '0/6');
      assert.notEqual(await isOff(page), 'true');
      assert.deepEqual(errors, []);
      await context.close();
    });
  }

  test('el bosque no se planta sobre las casas ni hace desaparecer ninguna; el suelo permeable sí cabe', async (t) => {
    if (missing) return t.skip(missing);
    const { context, page, errors } = await placing(PC, 'es');
    await page.waitForFunction(() => {
      let ready = false;
      window.ibaiari.scene.traverse((mesh) => (ready ||= Boolean(mesh.isInstancedMesh && mesh.geometry.getAttribute('aState') && mesh.count > 10)));
      return ready;
    });
    const all = await houses(page);
    const town = await onScreen(page, 0.5, 0.5);
    await page.click('.bar [data-piece="basoa"]');
    await page.mouse.move(...town);
    await page.mouse.click(...town);
    assert.equal(await page.textContent('#counter'), '0/6');
    assert.equal(await page.textContent('#notice'), TEXTS.es.jokoa.oharra.etxeak);
    assert.equal(await houses(page), all);
    // En la orilla, al lado del casco, sí; y las casas siguen todas.
    await put(page, [['basoa', 'goikoIbilgua'], ['basoa', 'lautada']]);
    assert.equal(await page.textContent('#counter'), '2/6');
    assert.equal(await houses(page), all);
    await page.click('.bar [data-piece="lurzorua"]');
    await page.mouse.click(...town);
    assert.equal(await page.textContent('#counter'), '3/6');
    assert.deepEqual(errors, []);
    await context.close();
  });
});

describe('encaje', { concurrency: 3 }, () => {
  for (const lang of ['eu', 'es']) {
    test(`en 1024 × 768 (${lang}), la tarjeta del pueblo no tapa el objetivo ni la barra`, async (t) => {
      if (missing) return t.skip(missing);
      const { context, page } = await placing({ viewport: { width: 1024, height: 768 } }, lang);
      for (const epoch of ['gaur', 'e2100']) {
        await page.evaluate((epoch) => document.querySelector(`[data-epoch="${epoch}"]`).click(), epoch);
        await page.waitForTimeout(700); // Lo que tarda la tarjeta en asentarse.
        const { card, others } = await page.evaluate(() => {
          const box = (element) => {
            const { left, right, top, bottom } = element.getBoundingClientRect();
            return { name: element.id || element.className, left, right, top, bottom };
          };
          return {
            card: box(document.querySelector('#town-card')),
            others: ['.scenario', '#marks', '#climate', '.marks', '.bar', '#town-pill'].flatMap((which) => [...document.querySelectorAll(which)])
              .filter((element) => element.checkVisibility() && element.offsetHeight > 0).map(box),
          };
        });
        assert.ok(card.bottom > card.top, 'la tarjeta se ve');
        assert.ok(others.length >= 3);
        for (const other of others) {
          const hits = card.left < other.right && other.left < card.right && card.top < other.bottom - 0.5 && other.top < card.bottom - 0.5;
          assert.equal(hits, false, `${JSON.stringify(other)} con la tarjeta ${JSON.stringify(card)}`);
        }
      }
      await context.close();
    });
  }

  for (const [name, options, most] of [['390 × 844', PHONE, 0.6], ['360 × 800', SMALL, 0.66]]) {
    test(`en el móvil de ${name}, la tarjeta final deja ver la maqueta, con «Gehiago jakin» a la vista`, async (t) => {
      if (missing) return t.skip(missing);
      const { context, page, errors } = await placing(options);
      await put(page, [['basoa', 'goikoIbilgua'], ['lurzorua', 'hirigunea']]);
      await page.evaluate(() => {
        document.querySelector('#start').click();
        document.querySelector('#rain-sheet[open] #rain-go')?.click();
      });
      await page.waitForSelector('#app[data-phase="rain"]', { state: 'attached' });
      await page.evaluate(() => document.querySelector('#skip').click());
      await page.waitForSelector('#views [data-view="without"]:not(:disabled)', { timeout: 60000 });
      const { share, scrolls, seen, small } = await page.evaluate(() => {
        const card = document.querySelector('#result');
        const { top, bottom, height } = card.getBoundingClientRect();
        const parts = ['#hook', '#replay', '#views'].map((which) => document.querySelector(which));
        return {
          share: height / innerHeight,
          scrolls: card.scrollHeight > card.clientHeight + 1,
          seen: parts.every((part) => part.checkVisibility({ visibilityProperty: true }) && part.getBoundingClientRect().top >= top && part.getBoundingClientRect().bottom <= bottom && !part.closest('details')),
          small: [...card.querySelectorAll('button, a')].filter((one) => one.id !== 'grip' && one.checkVisibility() && one.offsetHeight < 44).map((one) => `${one.id} ${one.offsetHeight}`),
        };
      });
      assert.ok(share <= most, `ocupa ${share}`);
      assert.equal(scrolls, false);
      assert.ok(seen, 'resultado, comparador, repetir y enlace a la vista');
      assert.deepEqual(small, []);
      assert.deepEqual(errors, []);
      await context.close();
    });
  }
});
