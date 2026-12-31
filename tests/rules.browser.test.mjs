/** Las reglas de las piezas y el encaje de las tarjetas en el Chrome instalado (véase `browser.mjs`). */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, describe, test } from 'node:test';
import { launch, NARROW, PC, PHONE, SIDEWAYS, SMALL } from './browser.mjs';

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
    // Sin llegar a pulsar: silueta en rojo, cursor de prohibido y tres palabras.
    await page.waitForFunction(() => document.querySelector('#notice').textContent !== '');
    assert.equal(await page.textContent('#notice'), 'No sobre edificios');
    assert.equal(await ghostTint(page), 'ff8f80');
    assert.equal(await cursor(page), 'not-allowed');
    await page.waitForSelector('#draft-ring.denied', { state: 'visible' });
    await page.mouse.click(...town);
    assert.equal(await page.textContent('#counter'), '0/6');
    assert.equal(await page.textContent('#notice'), 'No sobre edificios');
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

/** Color de la pieza que se lleva en la mano, en hexadecimal; null si no se ve ninguna. */
const ghostTint = (page) =>
  page.evaluate(() => {
    let tint = null;
    window.ibaiari.scene.traverse((mesh) => {
      const { material } = mesh;
      if (mesh.isMesh && mesh.visible && material.emissive?.getHexString() === '8a1f14' && (mesh.count ?? 1) > 0) tint = material.color.getHexString();
    });
    return tint;
  });
const cursor = (page) => page.evaluate(() => getComputedStyle(document.querySelector('#maketa')).cursor);

describe('presa de madera', { concurrency: 2 }, () => {
  const NOTE = '#dam-note';
  const FIRST = { ...PC, firstDam: true };

  for (const lang of ['eu', 'es']) {
    test(`la primera vez se explica qué es (${lang}), una sola vez, y se sigue con ella en la mano`, async (t) => {
      if (missing) return t.skip(missing);
      const { context, page, errors, loaded } = await placing(FIRST, lang);
      const texts = TEXTS[lang].jokoa.lehenPresa;
      // Las demás piezas no la abren.
      for (const type of ['basoa', 'lurzorua', 'horma']) await page.click(`.bar [data-piece="${type}"]`);
      assert.equal(await page.isVisible(NOTE), false);
      await page.click(DAM);
      assert.equal(await page.isVisible(NOTE), true);
      assert.equal(await page.textContent('#dam-note-title'), texts.titulua);
      assert.equal(await page.textContent('#dam-note-text'), texts.testua);
      assert.equal(await page.textContent('#dam-note-link [data-i18n="jokoa.lehenPresa.esteka"]'), texts.esteka);
      assert.deepEqual(await page.evaluate(() => {
        const { href, target, rel } = document.querySelector('#dam-note-link');
        return { href, target, rel };
      }), { href: 'https://zientzia.eus/artikuluak/egur-hila-erreka-bizia/', target: '_blank', rel: 'noopener noreferrer' });
      const lines = await page.evaluate(() => {
        const text = document.querySelector('#dam-note-text');
        return Math.round(text.offsetHeight / parseFloat(getComputedStyle(text).lineHeight));
      });
      assert.ok(lines <= 3, `${lines} líneas`);
      assert.equal(await page.textContent('#dam-note-done'), texts.ulertuta);
      await page.click('#dam-note-done');
      assert.equal(await page.isVisible(NOTE), false);
      assert.equal(await page.getAttribute(DAM, 'aria-pressed'), 'true');
      // Ni al volver a elegirla ni en otra visita, en otro pueblo.
      await page.click(DAM);
      await page.click(DAM);
      assert.equal(await page.isVisible(NOTE), false);
      await page.goto(page.url().replace('tolosa', 'bergara'));
      await loaded();
      await page.waitForFunction(() => !document.querySelector('#start').disabled);
      await page.evaluate(() => document.querySelector('#straight').click());
      await page.click(DAM);
      assert.equal(await page.getAttribute(DAM, 'aria-pressed'), 'true');
      assert.equal(await page.isVisible(NOTE), false);
      assert.deepEqual(errors, []);
      await context.close();
    });
  }

  for (const [how, leave] of [
    ['Escape', (page) => page.keyboard.press('Escape')],
    ['un clic fuera', (page) => page.mouse.click(720, 60)],
  ]) {
    test(`se cierra también con ${how}, sin soltar la presa, y ya no vuelve`, async (t) => {
      if (missing) return t.skip(missing);
      const { context, page, errors } = await placing(FIRST);
      await page.keyboard.press('2');
      assert.equal(await page.isVisible(NOTE), true);
      await leave(page);
      await page.waitForSelector(NOTE, { state: 'hidden' });
      assert.equal(await page.getAttribute(DAM, 'aria-pressed'), 'true');
      assert.equal(await page.evaluate(() => localStorage.getItem('ibaiari-presa')), '1');
      await page.keyboard.press('Escape');
      assert.equal(await page.getAttribute(DAM, 'aria-pressed'), 'false');
      await page.click(DAM);
      assert.equal(await page.isVisible(NOTE), false);
      assert.deepEqual(errors, []);
      await context.close();
    });
  }

  test('arrastrada desde la barra, sale al soltarla, ya puesta', async (t) => {
    if (missing) return t.skip(missing);
    const { context, page, errors } = await placing(FIRST);
    const spot = await onScreen(page, 0.25, 0.42);
    const { x, y, width, height } = await page.locator(DAM).boundingBox();
    await page.mouse.move(x + width / 2, y + height / 2);
    await page.mouse.down();
    await page.mouse.move(...spot, { steps: 6 });
    assert.equal(await page.isVisible(NOTE), false);
    await page.mouse.up();
    await page.waitForSelector(NOTE, { state: 'visible' });
    assert.equal(await page.textContent('#counter'), '1/6');
    await page.click('#dam-note-done');
    assert.deepEqual(errors, []);
    await context.close();
  });

  for (const [name, options] of [['390 × 844', PHONE], ['320 × 568', NARROW], ['844 × 390', SIDEWAYS]]) {
    test(`en el móvil de ${name} cabe entera, sin desplazarse`, async (t) => {
      if (missing) return t.skip(missing);
      const { context, page, errors } = await placing({ ...options, firstDam: true });
      await page.tap(DAM);
      await page.waitForSelector(NOTE, { state: 'visible' });
      const { scrolls, small } = await page.evaluate(() => {
        const note = document.querySelector('#dam-note');
        return {
          scrolls: note.scrollHeight > note.clientHeight + 1 || note.scrollWidth > note.clientWidth + 1,
          small: [...note.querySelectorAll('a, button')].filter((one) => one.offsetHeight < 44).map(({ id }) => id),
        };
      });
      assert.equal(scrolls, false);
      assert.deepEqual(small, []);
      await page.tap('#dam-note-done');
      await page.waitForSelector(NOTE, { state: 'hidden' });
      assert.equal(await page.getAttribute(DAM, 'aria-pressed'), 'true');
      assert.deepEqual(errors, []);
      await context.close();
    });
  }

  test('lejos de un arroyo no se pone: silueta en rojo y aviso corto', async (t) => {
    if (missing) return t.skip(missing);
    const { context, page, errors } = await placing(PC);
    const far = await onScreen(page, 0.5, 0.8);
    await page.click(DAM);
    await page.mouse.move(...far);
    await page.waitForFunction(() => document.querySelector('#notice').textContent !== '');
    assert.equal(await page.textContent('#notice'), 'Erreka txikian jarri');
    assert.equal(await ghostTint(page), 'ff8f80');
    await page.mouse.click(...far);
    assert.equal(await page.textContent('#counter'), '0/6');
    // De vuelta en el cauce, el aviso se quita y la presa se deja poner.
    const near = await onScreen(page, 0.25, 0.42);
    await page.mouse.move(...near);
    assert.equal(await page.textContent('#notice'), '');
    assert.equal(await ghostTint(page), null);
    await page.waitForSelector('#draft-ring', { state: 'hidden' });
    await page.mouse.click(...near);
    assert.equal(await page.textContent('#counter'), '1/6');
    assert.deepEqual(errors, []);
    await context.close();
  });

  test('en «Gehiago jakin», el artículo de la madera lleva delante el nombre de la pieza', async (t) => {
    if (missing) return t.skip(missing);
    const { context, page, errors } = await placing(PC);
    for (const lang of ['eu', 'es']) {
      await page.evaluate((lang) => document.querySelector(`[data-lang="${lang}"]`).click(), lang);
      await page.evaluate(() => document.querySelector('#more').click());
      const item = page.locator('#learn[open] .articles li', { has: page.locator('a[href$="/egur-hila-erreka-bizia/"]') });
      const { gida, iturria } = TEXTS[lang].fitxak.estekak.find(({ id }) => id === 'egurra');
      const { leihoBerria } = TEXTS[lang].iturriak; // Solo para el lector de pantalla, y en el idioma de la página.
      assert.equal(await item.locator('h3').textContent(), `${lang === 'eu' ? 'Egurrezko presa' : 'Presa de madera'}: Egur hila, erreka bizia (${leihoBerria})`);
      assert.equal(await item.locator('h3 a .sr-only').getAttribute('lang'), lang);
      assert.equal(await item.locator('.guide-line').textContent(), gida);
      assert.equal(await item.locator('.reference').textContent(), iturria);
      assert.equal(await page.locator('#learn[open] .articles a[href$="/ibaietako-oztopoak-eraisten/"]').count(), 1);
      await page.click('#learn-close');
    }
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
