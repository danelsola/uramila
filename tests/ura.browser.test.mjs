/** Los tres mapas de URA como control segmentado, en el Chrome instalado (véase `browser.mjs`). */
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { launch, NARROW, PC, PHONE, SIDEWAYS, SMALL } from './browser.mjs';

let chrome;
let missing = false;
before(async () => {
  chrome = await launch();
  if (!chrome) missing = 'No hay Chrome instalado';
});
after(() => chrome?.close());

const LEVELS = {
  eu: [['% 10', '10 urte'], ['% 1', '100 urte'], ['% 0,2', '500 urte']],
  es: [['10 %', '10 años'], ['1 %', '100 años'], ['0,2 %', '500 años']],
};
const NEXT = { eu: 'Piezak jarri', es: 'Colocar piezas' };

/** Lo que dice y cómo se ve cada opción de un grupo de niveles, y su contraste según WCAG. */
const look = (page, group) =>
  page.evaluate((group) => {
    const light = (color) => {
      const [r, g, b] = color.match(/[\d.]+/g).slice(0, 3).map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const contrast = (a, b) => (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05);
    const track = document.querySelector(`${group} .steps`);
    const rail = getComputedStyle(track).backgroundColor;
    return [...track.querySelectorAll('[data-ura]')].map((button) => {
      const { color, backgroundColor, boxShadow } = getComputedStyle(button);
      const [strong, term] = ['strong', '.term'].map((which) => button.querySelector(which));
      const [chip, above, below] = [button, strong, term].map((element) => element.getBoundingClientRect());
      return {
        level: [strong.textContent.replace('\u00a0', ' '), term.textContent],
        line: button.innerText.replaceAll('\u00a0', ' ').trim(),
        stacked: below.top >= above.bottom - 2,
        fits: below.right <= chip.right - 4 && button.scrollWidth <= button.clientWidth,
        width: chip.width,
        height: chip.height,
        on: button.getAttribute('aria-pressed') === 'true',
        white: backgroundColor === 'rgb(255, 255, 255)',
        raised: boxShadow.split('rgb').length > 2, // Borde y, además, sombra.
        text: contrast(color, backgroundColor),
        edge: contrast(boxShadow.match(/rgb\([^)]+\)/)[0], rail),
      };
    });
  }, group);

const check = (levels, lang, shown) => {
  assert.deepEqual(levels.map(({ level }) => level), LEVELS[lang]);
  assert.deepEqual(levels.map(({ on }) => on), LEVELS[lang].map((_, k) => k === shown));
  for (const { level, fits, width, height, on, white, raised, text, edge } of levels) {
    assert.ok(fits && width >= 44 && height >= 44, `${level}: ${width} × ${height}`);
    assert.ok(white === on && raised === on, `${level}: solo resalta la activa`);
    assert.ok(text >= 4.5 && edge >= 3, `${level}: contraste ${text} y ${edge}`);
  }
};

describe('selector de URA', { concurrency: 3 }, () => {
  for (const [name, options] of [['PC', PC], ['390×844', PHONE], ['360×800', SMALL], ['320×568', NARROW], ['844×390', SIDEWAYS]]) {
    test(`en ${name}: tres botones con su horizonte y «Piezak jarri» siempre fijo`, async (t) => {
      if (missing) return t.skip(missing);
      const { context, page, errors } = await chrome.visit(options, '?herria=tolosa');
      await page.click('#see-risk');
      await page.waitForSelector('#guided', { state: 'visible' });
      for (const lang of ['eu', 'es']) {
        await page.evaluate((lang) => document.querySelector(`.hud-top [data-lang="${lang}"]`).click(), lang);
        for (const [k, years] of ['10', '100', '500'].entries()) {
          await page.click(`#guided [data-ura="${years}"]`);
          await page.waitForSelector(`#guided [data-ura="${years}"][aria-pressed="true"]`);
          const levels = await look(page, '#guided');
          check(levels, lang, k);
          assert.ok(levels.every(({ stacked }) => stacked === (options !== PC)));
          if (options === PC) assert.deepEqual(levels.map(({ line }) => line), LEVELS[lang].map((level) => level.join(' · ')));
          assert.match(await page.textContent('#guided-line'), new RegExp(`T=${years}\\)`));
          // El botón principal ni cambia de texto ni tiene al lado otro que haga lo mismo.
          assert.equal(await page.textContent('#guided-next'), NEXT[lang]);
          assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('#guided button:not([data-ura])')].map(({ id }) => id)), ['guided-next']);
        }
        assert.equal(await page.isVisible('#guided .map-note'), true);
      }
      await page.click('#guided-next');
      await page.waitForSelector('#app[data-step="place"]', { state: 'attached' });
      assert.deepEqual(errors, []);
      await context.close();
    });
  }

  test('con el teclado: Tab recorre los tres y el botón; Intro cambia de mapa', async (t) => {
    if (missing) return t.skip(missing);
    const { context, page } = await chrome.visit(PC, '?herria=tolosa');
    await page.click('#see-risk');
    await page.waitForSelector('#guided', { state: 'visible' });
    await page.focus('#guided [data-ura="10"]');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await page.waitForSelector('#guided [data-ura="100"][aria-pressed="true"]');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'guided-next');
    await context.close();
  });

  test('el mapa que se abre arriba lleva el mismo selector', async (t) => {
    if (missing) return t.skip(missing);
    const { context, page } = await chrome.visit(PC, '?herria=tolosa');
    await page.click('#straight');
    await page.click('#ura-top');
    await page.waitForSelector('#explorer [data-ura="10"][aria-pressed="true"]');
    check(await look(page, '#explorer'), 'eu', 0);
    await context.close();
  });

  // Tarjeta final abierta: en pantallas estrechas el botón de arriba no está, y el foco se perdía.
  for (const [name, options] of [['PC', PC], ['360×740', { ...PHONE, viewport: { width: 360, height: 740 } }], ['ventana estrecha', { viewport: { width: 360, height: 740 } }]]) {
    test(`en ${name}, al cerrar el mapa de la tarjeta final el foco vuelve al botón que lo abrió`, async (t) => {
      if (missing) return t.skip(missing);
      const { context, page, errors } = await chrome.visit(options, '?herria=tolosa');
      const focused = () => page.evaluate(() => document.activeElement.id);
      const explorer = (state) => page.waitForSelector('#explorer', { state });
      await page.waitForFunction(() => !document.querySelector('#start').disabled);
      await page.evaluate(() => document.querySelector('#straight').click());
      await page.waitForTimeout(700); // Recién cambiado de paso, el botón de la lluvia aún no responde.
      await page.evaluate(() => {
        document.querySelector('#start').click();
        document.querySelector('#rain-sheet[open] #rain-go')?.click(); // En el móvil, la cápsula.
      });
      await page.waitForSelector('#app[data-phase="rain"]', { state: 'attached' });
      await page.evaluate(() => document.querySelector('#skip').click());
      await page.waitForSelector('#app[data-phase="result"]', { state: 'attached', timeout: 60000 });
      for (const close of ['Escape', 'botón']) {
        await page.focus('#ura');
        await page.keyboard.press('Enter');
        await explorer('visible');
        await page.focus(close === 'Escape' ? '#explorer [data-ura="10"]' : '#explorer-close');
        await page.keyboard.press(close === 'Escape' ? 'Escape' : 'Enter');
        await explorer('hidden');
        assert.equal(await focused(), 'ura', close);
      }
      // Con la tarjeta plegada se abre desde arriba, y ahí vuelve.
      await page.click('#fold');
      await page.focus('#ura-top');
      await page.keyboard.press('Enter');
      await explorer('visible');
      await page.focus('#explorer-close');
      await page.keyboard.press('Enter');
      await explorer('hidden');
      assert.equal(await focused(), 'ura-top');
      assert.deepEqual(errors, []);
      await context.close();
    });
  }
});
