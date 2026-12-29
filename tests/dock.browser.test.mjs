/** El selector de año y lluvia en su sitio, en el Chrome instalado (véase `browser.mjs`): en PC, en la barra de abajo. */
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { launch, PHONE } from './browser.mjs';

let chrome;
let missing = false;
before(async () => {
  chrome = await launch();
  if (!chrome) missing = 'No hay Chrome instalado';
});
after(() => chrome?.close());

/** Dónde queda cada cosa en el paso de las piezas y qué se pisa. */
const layout = (page) =>
  page.evaluate(() => {
    const box = (element) => element.getBoundingClientRect();
    const seen = (element) => element.checkVisibility({ visibilityProperty: true });
    const hits = (a, b) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
    const bar = document.querySelector('.bar');
    const parts = [...bar.children].filter((element) => seen(element) && box(element).width > 1);
    const around = [...document.querySelectorAll('button, .town-card, .marks, .climate')].filter((element) => seen(element) && !bar.contains(element));
    const { left, right, top, bottom } = box(bar);
    const choices = box(document.querySelector('#choices'));
    const start = box(document.querySelector('#start'));
    const pieces = box(document.querySelector('.bar .pieces'));
    /** Contraste entre dos colores rgb(), según WCAG. */
    const light = (color) => {
      const [r, g, b] = color.match(/[\d.]+/g).slice(0, 3).map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const contrast = (a, b) => (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05);
    const styles = [...document.querySelectorAll('#choices button')].map((button) => {
      const { color, backgroundColor, boxShadow } = getComputedStyle(button);
      const on = button.getAttribute('aria-pressed') === 'true';
      return { on, text: contrast(color, backgroundColor), edge: contrast(boxShadow.match(/rgb\([^)]+\)/)[0], 'rgb(255, 252, 245)'), solid: contrast(backgroundColor, 'rgb(255, 252, 245)') >= 3 };
    });
    return {
      inBar: bar.contains(document.querySelector('#choices')),
      next: document.querySelector('#choices').nextElementSibling.id,
      order: pieces.right <= choices.left && choices.right <= start.left,
      gap: start.left - choices.right,
      inside: left >= 0 && right <= innerWidth && top >= 0 && bottom <= innerHeight && document.documentElement.scrollWidth <= innerWidth,
      clash: parts.flatMap((a, k) => parts.slice(k + 1).filter((b) => hits(box(a), box(b))).map((b) => `${a.id || a.className} / ${b.id || b.className}`)),
      covered: around.filter((element) => hits(box(element), box(bar))).map((element) => element.id || element.className),
      cut: [...bar.querySelectorAll('button')].filter((button) => seen(button) && !button.closest('#assist') && button.scrollWidth > button.clientWidth + 1).map((button) => button.textContent.trim()),
      styles,
    };
  });

describe('año y lluvia', { concurrency: 3 }, () => {
  for (const [width, height] of [[1280, 800], [1440, 900]]) for (const lang of ['eu', 'es']) {
    test(`en PC a ${width} × ${height} (${lang}): en la barra, entre las piezas y el botón de la lluvia, sin pisar nada`, async (t) => {
      if (missing) return t.skip(missing);
      const { context, page, errors } = await chrome.visit({ viewport: { width, height } }, '?herria=tolosa');
      await page.click(`.hud-top [data-lang="${lang}"]`);
      await page.click('#straight');
      for (const epoch of ['gaur', 'e2100']) {
        await page.click(`[data-epoch="${epoch}"]`);
        const seen = await layout(page);
        assert.ok(seen.inBar && seen.inside && seen.order, JSON.stringify(seen));
        assert.equal(seen.next, 'start');
        assert.ok(seen.gap >= 0 && seen.gap < 24, `a ${seen.gap} px del botón`);
        assert.deepEqual([seen.clash, seen.covered, seen.cut], [[], [], []]);
        assert.equal(seen.styles.filter(({ on }) => on).length, 2);
        // Lo elegido va en claro con borde: el azul macizo es solo del botón principal.
        for (const { text, edge, solid } of seen.styles) assert.ok(text >= 4.5 && edge >= 3 && !solid, `contraste ${text} y ${edge}`);
      }
      // Lo que dice de 2100 queda a la vista, y la elección se nota.
      assert.ok(await page.isVisible('#climate'));
      await page.click('[data-rain="euriJasa"]');
      assert.equal(await page.getAttribute('[data-rain="euriJasa"]', 'aria-pressed'), 'true');
      assert.equal(await page.getAttribute('[data-epoch="e2100"]', 'aria-pressed'), 'true');
      assert.deepEqual(errors, []);
      await context.close();
    });
  }

  test('en móvil no sale ni en el encuadre ni con las piezas, solo en la cápsula; al ensanchar la ventana cambia de sitio sin perder el foco', async (t) => {
    if (missing) return t.skip(missing);
    const { context, page } = await chrome.visit(PHONE, '?herria=tolosa');
    const where = () => page.evaluate(() => [document.querySelector('#choices').parentElement.id || 'bar', document.querySelector('#app').classList.contains('docked')]);
    assert.deepEqual(await where(), ['scenario-panel', false]);
    assert.equal(await page.locator('#scenario-pill').count(), 0);
    for (const which of ['#scenario', '#choices .choice']) assert.equal(await page.isVisible(which), false, which);
    await page.waitForFunction(() => !document.querySelector('#start').disabled);
    await page.tap('#straight');
    await page.waitForSelector('.bar', { state: 'visible' });
    assert.equal(await page.isVisible('#scenario'), false);
    await page.waitForTimeout(700); // Recién cambiado de paso, el botón de la lluvia aún no responde.
    await page.tap('#start');
    assert.deepEqual(await where(), ['rain-choices', false]);
    assert.ok(await page.isVisible('#choices .choice'));
    await page.tap('#rain-close');
    assert.ok((await page.locator('.bar').boundingBox()).height <= 120);
    await context.close();

    const wide = await chrome.visit({ viewport: { width: 1280, height: 800 } }, '?herria=tolosa');
    await wide.page.click('#straight');
    await wide.page.focus('[data-epoch="e2050"]');
    await wide.page.setViewportSize({ width: 600, height: 800 });
    await wide.page.waitForSelector('#scenario-panel #choices', { state: 'attached' });
    await wide.page.setViewportSize({ width: 1280, height: 800 });
    await wide.page.waitForSelector('.bar #choices');
    await wide.page.click('[data-epoch="e2050"]');
    assert.equal(await wide.page.evaluate(() => document.activeElement.dataset.epoch), 'e2050');
    await wide.context.close();
  });
});
