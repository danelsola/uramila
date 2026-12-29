/** Arranque en el Chrome instalado (véase `browser.mjs`): Ondarroa se pide sin esperar al índice, y los enlaces `?herria=` siguen igual. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, describe, test } from 'node:test';
import { launch, PC, PHONE } from './browser.mjs';

const TEXTS = JSON.parse(readFileSync(new URL('../src/i18n/UI-TEXTOS-EU-ES.json', import.meta.url), 'utf8'));

let chrome;
let missing = false;
before(async () => {
  chrome = await launch();
  if (!chrome) missing = 'No hay Chrome instalado';
});
after(() => chrome?.close());

/** Apunta las teselas de relieve que se piden, y retrasa el índice de municipios. */
const slowCatalog = () => {
  window.asked = [];
  const real = window.fetch;
  window.fetch = async (url, options) => {
    if (String(url).includes('municipios-euskadi')) {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      const response = await real(url, options);
      window.asked.push('índice');
      return response;
    }
    if (String(url).includes('mapterhorn')) window.asked.push(String(url));
    return real(url, options);
  };
};

describe('arranque', { concurrency: 2 }, () => {
  for (const [name, query, ahead, town] of [
    ['la portada', '', true, 'Ondarroa'],
    ['?herria=ondarroa', '?herria=ondarroa', true, 'Ondarroa'],
    ['?herria=tolosa', '?herria=tolosa', false, 'Tolosa'],
    ['un pueblo que no existe', '?herria=atlantis', false, 'Ondarroa'],
  ]) test(`con ${name}, el relieve ${ahead ? 'no espera' : 'espera'} al índice`, async (t) => {
    if (missing) return t.skip(missing);
    const { context, page, errors } = await chrome.visit(PC, query, true, slowCatalog);
    const asked = await page.evaluate(() => window.asked);
    const at = asked.indexOf('índice');
    const tiles = asked.filter((url) => url !== 'índice');
    assert.ok(at >= 0 && tiles.length > 0);
    assert.equal(at, ahead ? tiles.length : 0);
    // La descarga adelantada se aprovecha: nada se pide dos veces.
    assert.equal(new Set(tiles).size, tiles.length);
    assert.ok((await page.textContent('#town-pill')).includes(town));
    assert.equal(await page.isVisible('#title-screen'), query === '');
    assert.deepEqual(errors, []);
    await context.close();
  });

  test('desde Ondarroa se puede elegir cualquier otro pueblo', async (t) => {
    if (missing) return t.skip(missing);
    const { context, page, errors, loaded } = await chrome.visit(PC, '?herria=ondarroa', true, slowCatalog);
    await page.click('#town-pill');
    await page.fill('#town-search', 'zumaia');
    await page.press('#town-search', 'Enter');
    await page.waitForFunction(() => location.search === '?herria=zumaia');
    await loaded();
    assert.ok((await page.textContent('#town-pill')).includes('Zumaia'));
    assert.deepEqual(errors, []);
    await context.close();
  });

  for (const [name, device] of [['PC', PC], ['móvil', PHONE]]) test(`en ${name}, «i» explica cómo reutilizar el proyecto, en los dos idiomas`, async (t) => {
    if (missing) return t.skip(missing);
    const { context, page, errors } = await chrome.visit(device, '?herria=ondarroa');
    for (const lang of ['eu', 'es']) {
      await page.evaluate((lang) => document.querySelector(`[data-lang="${lang}"]`).click(), lang);
      await page.click('#info');
      const { testua, berrerabili, kodea } = TEXTS[lang].iturriak.kredituak[1];
      const card = page.locator('.credits section').nth(1);
      // Un solo texto y, debajo, los dos enlaces: el código y la guía.
      const lines = await card.locator('p').allTextContents();
      assert.equal(lines.length, 2);
      assert.equal(lines[0], testua);
      const links = card.locator('a');
      assert.equal(await links.count(), 2);
      for (const [k, text, url] of [
        [0, kodea, 'https://github.com/danelsola/uramila'],
        [1, berrerabili.esteka, `https://github.com/danelsola/uramila#${berrerabili.atala}`],
      ]) {
        const link = links.nth(k);
        assert.ok((await link.textContent()).startsWith(text));
        assert.equal(await link.getAttribute('href'), url);
        assert.equal(await link.getAttribute('rel'), 'noopener noreferrer');
      }
      assert.ok(await card.evaluate((element) => element.scrollWidth <= element.clientWidth));
      await page.click('#sources-close');
    }
    assert.deepEqual(errors, []);
    await context.close();
  });
});
