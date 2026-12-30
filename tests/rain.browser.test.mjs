/** La cápsula del año y la lluvia en el móvil, en el Chrome instalado (véase `browser.mjs`). En PC no existe. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, describe, test } from 'node:test';
import { launch, NARROW, PC, PHONE, SIDEWAYS, SMALL } from './browser.mjs';

const TEXTS = JSON.parse(readFileSync(new URL('../src/i18n/UI-TEXTOS-EU-ES.json', import.meta.url), 'utf8'));

let chrome;
let missing = false;
before(async () => {
  chrome = await launch();
  if (!chrome) missing = 'No hay Chrome instalado';
});
after(() => chrome?.close());

/** Apunta con qué escenario y cuántas piezas empieza cada tormenta. */
const listen = () => {
  window.starts = [];
  window.Worker = class extends Worker {
    postMessage(message, transfer) {
      if (message.type === 'start') window.starts.push({ ...message.scenario, pieces: message.pieces.length });
      super.postMessage(message, transfer);
    }
  };
};
const starts = (page) => page.evaluate(() => window.starts);
const count = (page) => page.textContent('#counter');
const isOpen = (page) => page.isVisible('#rain-sheet');

/** Entra en la colocación, sin guía. */
async function toPieces(options, lang = 'eu', town = 'tolosa') {
  const visit = await chrome.visit(options, `?herria=${town}`, true, listen);
  const { page } = visit;
  await page.waitForFunction(() => !document.querySelector('#start').disabled);
  await page.evaluate((lang) => document.querySelector(`[data-lang="${lang}"]`).click(), lang);
  await page.click('#straight');
  await page.waitForSelector('.bar', { state: 'visible' });
  await page.waitForTimeout(700); // Recién cambiado de paso, el botón de la lluvia aún no responde.
  return visit;
}

/** Medidas de la cápsula: dentro de la pantalla, centrada, sin textos cortados, con botones de 44 px y contraste suficiente. */
const layout = (page) =>
  page.evaluate(() => {
    const light = (color) => {
      const [r, g, b] = color.match(/[\d.]+/g).slice(0, 3).map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const contrast = (a, b) => (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05);
    const sheet = document.querySelector('#rain-sheet');
    const paper = getComputedStyle(sheet).backgroundColor;
    const { left, right, top, bottom } = sheet.getBoundingClientRect();
    const buttons = [...sheet.querySelectorAll('button')].map((button) => {
      const { width, height } = button.getBoundingClientRect();
      const { color, backgroundColor, boxShadow } = getComputedStyle(button);
      const on = button.getAttribute('aria-pressed') === 'true';
      const clear = backgroundColor === 'rgba(0, 0, 0, 0)';
      const range = document.createRange();
      range.selectNodeContents(button);
      return {
        name: button.id || button.dataset.epoch || button.dataset.rain,
        width,
        height,
        on,
        cut: button.scrollWidth > button.clientWidth || range.getBoundingClientRect().width > width - 4,
        text: contrast(color, clear ? paper : backgroundColor),
        edge: clear || button.id ? null : contrast(boxShadow.match(/rgb\([^)]+\)/)[0], paper),
      };
    });
    return {
      inside: left >= 0 && right <= innerWidth && top >= 0 && bottom <= innerHeight,
      off: [Math.abs((left + right - innerWidth) / 2), Math.abs((top + bottom - innerHeight) / 2)],
      scrolls: sheet.scrollHeight > sheet.clientHeight || sheet.scrollWidth > sheet.clientWidth,
      note: contrast(getComputedStyle(document.querySelector('#rain-note')).color, paper),
      buttons,
    };
  });

describe('la cápsula de la lluvia', { concurrency: 3 }, () => {
  for (const [held, options] of [['390×844', PHONE], ['360×800', SMALL], ['320×568', NARROW], ['844×390', SIDEWAYS]]) for (const lang of ['eu', 'es']) {
    test(`en ${held} (${lang}): centrada, entera, legible y con botones de 44 px`, async (t) => {
      if (missing) return t.skip(missing);
      const { context, page, errors } = await toPieces(options, lang);
      // Con las piezas, arriba no queda rastro del selector.
      assert.equal(await page.isVisible('#scenario'), false);
      await page.tap('#start');
      assert.equal(await isOpen(page), true);
      const { jokoa } = TEXTS[lang];
      const shown = await page.evaluate(() => [...document.querySelectorAll('#rain-sheet button:not(#rain-close)')].map(({ textContent }) => textContent));
      assert.deepEqual(shown, [jokoa.gaur, jokoa.e2050, jokoa.e2100, jokoa.zirimiriLuzea, jokoa.zaparrada, jokoa.euriJasa, lang === 'eu' ? 'Euria hasi' : 'Empezar lluvia']);
      const { inside, off, scrolls, buttons } = await layout(page);
      assert.deepEqual({ inside, scrolls }, { inside: true, scrolls: false });
      assert.ok(off.every((px) => px <= 1), `descentrada ${off}`);
      assert.deepEqual(buttons.filter(({ on }) => on).map(({ name }) => name), ['gaur', 'zirimiriLuzea']);
      for (const { name, width, height, cut, text, edge } of buttons) {
        assert.ok(width >= 44 && height >= 44, `${name}: ${width} × ${height}`);
        assert.equal(cut, false, `${name} no cabe`);
        assert.ok(text >= 4.5 && (edge === null || edge >= 3), `${name}: contraste ${text} y ${edge}`);
      }
      // Hoy no hay aviso ni hueco; con 2050 y 2100 sale, y la cápsula sigue entera. Tolosa no tiene mar.
      const note = page.locator('#rain-note');
      assert.equal(await note.textContent(), '');
      assert.equal((await note.boundingBox())?.height ?? 0, 0);
      for (const epoch of ['e2050', 'e2100']) {
        await page.tap(`#rain-sheet [data-epoch="${epoch}"]`);
        assert.equal(await note.textContent(), lang === 'eu' ? 'Agertoki sinplifikatua: euri biziagoa' : 'Escenario simplificado: lluvia más intensa');
        assert.ok(await note.isVisible());
        const grown = await layout(page);
        assert.deepEqual({ inside: grown.inside, scrolls: grown.scrolls }, { inside: true, scrolls: false });
        assert.ok(grown.note >= 4.5, `aviso: contraste ${grown.note}`);
      }
      await page.tap('#rain-sheet [data-epoch="gaur"]');
      assert.equal(await note.textContent(), '');
      assert.deepEqual(errors, []);
      await context.close();
    });
  }

  test('«Euria egin» deja puesta la pieza y abre; volver atrás no pierde nada; «Euria hasi» cierra y hace llover', async (t) => {
    if (missing) return t.skip(missing);
    const { context, page, errors } = await toPieces(PHONE);
    await page.tap('.bar [data-piece="basoa"]');
    await page.touchscreen.tap(175, 470);
    await page.waitForSelector('#draft', { state: 'visible' });
    await page.tap('#start');
    assert.equal(await isOpen(page), true);
    assert.equal(await page.isVisible('#draft'), false);
    assert.equal(await count(page), '1/6');

    // Las tres formas de volver: la cruz, fuera y Escape. Un toque entre dos botones no es fuera.
    const back = async () => {
      assert.equal(await isOpen(page), false);
      assert.equal(await page.getAttribute('#app', 'data-phase'), 'prep');
      assert.equal(await count(page), '1/6');
    };
    await page.tap('#rain-close');
    await back();
    await page.tap('#start');
    const { x, y, height } = await page.locator('#rain-sheet').boundingBox();
    await page.touchscreen.tap(x + 5, y + height / 2);
    assert.equal(await isOpen(page), true);
    await page.touchscreen.tap(195, y - 40);
    await back();
    await page.tap('#start');
    await page.keyboard.press('Escape');
    await back();
    assert.equal(await page.evaluate(() => document.activeElement.id), 'start');
    assert.deepEqual(await starts(page), []);

    // Lo elegido se marca, se conserva al volver y es lo que llueve.
    await page.tap('#start');
    await page.tap('#rain-sheet [data-epoch="e2050"]');
    await page.tap('#rain-sheet [data-rain="euriJasa"]');
    const pressed = () => page.evaluate(() => [...document.querySelectorAll('#rain-sheet [aria-pressed="true"]')].map(({ dataset }) => dataset.epoch ?? dataset.rain));
    assert.deepEqual(await pressed(), ['e2050', 'euriJasa']);
    await page.tap('#rain-close');
    await page.tap('#start');
    assert.deepEqual(await pressed(), ['e2050', 'euriJasa']);
    // En el mismo instante del toque: ni ventana ni espera.
    const after = await page.evaluate(() => {
      document.querySelector('#rain-go').click();
      return [document.querySelector('#rain-sheet').checkVisibility(), document.querySelector('#app').dataset.phase];
    });
    assert.deepEqual(after, [false, 'rain']);
    await page.waitForFunction(() => window.starts.length === 1);
    assert.deepEqual(await starts(page), [{ epoch: 'e2050', rain: 'euriJasa', pieces: 1 }]);
    assert.deepEqual(errors, []);
    await context.close();
  });

  for (const lang of ['eu', 'es']) test(`en la costa, el aviso de 2050 y 2100 dice también cuánto sube el mar (${lang})`, async (t) => {
    if (missing) return t.skip(missing);
    const { context, page, errors } = await toPieces(NARROW, lang, 'ondarroa');
    await page.tap('#start');
    for (const [epoch, sea] of [['e2050', 26], ['e2100', 75]]) {
      await page.tap(`#rain-sheet [data-epoch="${epoch}"]`);
      assert.equal(await page.textContent('#rain-note'), lang === 'eu' ? `Agertoki sinplifikatua: euri biziagoa eta itsasoaren batez besteko maila +${sea} cm` : `Escenario simplificado: lluvia más intensa y nivel medio del mar +${sea} cm`);
      const { inside, scrolls } = await layout(page);
      assert.deepEqual({ inside, scrolls }, { inside: true, scrolls: false });
    }
    assert.deepEqual(errors, []);
    await context.close();
  });

  test('en PC no cambia nada: el selector sigue en la barra y «Euria egin» hace llover directamente', async (t) => {
    if (missing) return t.skip(missing);
    const { context, page, errors } = await toPieces(PC);
    assert.equal(await page.isVisible('.bar #choices'), true);
    assert.equal(await page.getAttribute('#start', 'aria-haspopup'), null);
    await page.click('.bar [data-epoch="e2050"]');
    await page.click('#start');
    assert.equal(await page.getAttribute('#app', 'data-phase'), 'rain');
    assert.equal(await isOpen(page), false);
    await page.waitForFunction(() => window.starts.length === 1);
    assert.equal((await starts(page))[0].epoch, 'e2050');
    assert.deepEqual(errors, []);
    await context.close();
  });

  test('si la ventana se ensancha con la cápsula abierta, se cierra y el selector vuelve a la barra', async (t) => {
    if (missing) return t.skip(missing);
    const { context, page } = await toPieces({ viewport: { width: 600, height: 800 } });
    await page.click('#start');
    assert.equal(await isOpen(page), true);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.waitForSelector('#rain-sheet', { state: 'hidden' });
    await page.waitForSelector('.bar #choices', { state: 'visible' });
    await context.close();
  });
});
