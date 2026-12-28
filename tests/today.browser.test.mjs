/** La huella del agua de hoy en 2100, en el Chrome instalado (véase `browser.mjs`): cuándo se ve, qué dice y qué la borra. */
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { launch, PC, PHONE } from './browser.mjs';

const EU = 'Gaur, honaino iritsi zen ura';
const ES = 'Hoy el agua llegó hasta aquí';

let chrome;
let missing = false;
before(async () => {
  chrome = await launch();
  if (!chrome) missing = 'No hay Chrome instalado';
});
after(() => chrome?.close());

/** Apunta con qué empieza cada tormenta y qué avisos salen. */
const listen = () => {
  window.starts = [];
  window.toasts = [];
  window.Worker = class extends Worker {
    constructor(...from) {
      super(...from);
      // El casco simulado nunca se inunda: aquí, sin piezas, la mitad. Así la partida se gana y se ofrece 2100.
      this.addEventListener('message', ({ data }) => {
        if (data.type === 'baseline') data.percent = 50;
        // En ese llano el agua no pasa de 15 cm: hoy se le pone una crecida redonda en el centro.
        if (data.type !== 'done' || window.starts.at(-1).epoch !== 'gaur') return;
        const depths = new Uint16Array(data.peak, 0, data.peak.byteLength / 4);
        const n = Math.sqrt(depths.length);
        depths.forEach((_, k) => (depths[k] = Math.hypot((k % n) - n / 2, Math.floor(k / n) - n / 2) < n / 8 ? 800 : 0));
      });
    }
    postMessage(message, transfer) {
      if (message.type === 'start') window.starts.push({ ...message.scenario, pieces: JSON.stringify(message.pieces) });
      super.postMessage(message, transfer);
    }
  };
  addEventListener('DOMContentLoaded', () => {
    const toast = document.querySelector('#toast');
    new MutationObserver(() => {
      const text = document.querySelector('#toast-text').textContent;
      if (toast.classList.contains('show') && window.toasts.at(-1) !== text) window.toasts.push(text);
    }).observe(toast, { attributes: true, childList: true, subtree: true });
  });
};
const click = (page, selector) => page.evaluate((selector) => document.querySelector(selector).click(), selector);
const phase = (page, name) => page.waitForSelector(`#app[data-phase="${name}"]`, { state: 'attached', timeout: 60000 });
/** ¿Se dibuja la línea de hoy? */
const traced = (page) =>
  page.evaluate(() => {
    let shown = false;
    window.ibaiari.scene.traverse((mesh) => {
      if (mesh.name === 'gaurko-arrastoa') shown = mesh.visible && mesh.parent.visible;
    });
    return shown;
  });
const told = (page, text = EU) => page.evaluate((text) => window.toasts.filter((toast) => toast === text).length, text);

async function begin(page) {
  await page.waitForTimeout(550); // Recién cambiado de paso, el botón de la lluvia aún no responde.
  await click(page, '#start');
  await page.evaluate(() => document.querySelector('#rain-sheet[open] #rain-go')?.click()); // En el móvil, la cápsula.
  await phase(page, 'rain');
}
async function finish(page) {
  await click(page, '#skip');
  await phase(page, 'result');
  await page.waitForSelector('#views [data-view="without"]:not(:disabled)', { state: 'attached', timeout: 60000 });
}
/** Una partida en Gaur con dos piezas, ya acabada. */
async function playToday(options, lang = 'eu') {
  const visit = await chrome.visit(options, '?herria=tolosa', true, listen);
  const { page } = visit;
  await page.waitForFunction(() => !document.querySelector('#start').disabled && !window.ibaiari.rig.isFlying());
  await page.evaluate((lang) => {
    document.querySelector(`[data-lang="${lang}"]`).click();
    document.querySelector('[data-rain="zaparrada"]').click();
    document.querySelector('#straight').click();
    for (const [type, zone] of [['basoa', 'goikoIbilgua'], ['lurzorua', 'hirigunea']]) {
      const button = document.querySelector(`.bar [data-piece="${type}"]`);
      button.click();
      document.querySelector(`[data-zone="${zone}"]`).click();
      if (button.getAttribute('aria-pressed') === 'true') button.click();
    }
  }, lang);
  await begin(page);
  assert.equal(await traced(page), false, 'en Gaur no hay línea');
  await finish(page);
  assert.equal(await traced(page), false);
  return visit;
}

describe('la huella de hoy en 2100', { concurrency: 4 }, () => {
  test('«Probatu 2100ean» conserva lluvia y piezas, enseña la línea y la explica una sola vez', async (t) => {
    if (missing) return t.skip(missing);
    const { context, page, errors } = await playToday(PC);
    assert.equal(await page.isVisible('#to-2100'), true);
    await click(page, '#to-2100');
    await phase(page, 'rain');
    const [today, future] = await page.evaluate(() => window.starts);
    assert.deepEqual([today.epoch, future.epoch], ['gaur', 'e2100']);
    assert.deepEqual([today.rain, future.rain], ['zaparrada', 'zaparrada']);
    assert.equal(future.pieces, today.pieces);
    assert.equal(await traced(page), true);
    assert.equal(await page.textContent('#toast-text'), EU);
    // Los avisos de la tormenta le dejan tiempo para leerse.
    await page.waitForTimeout(3000);
    assert.equal(await page.textContent('#toast-text'), EU);
    await finish(page);
    assert.equal(await traced(page), true);

    // Con «Piezarik gabe», mantenido o fijo, no se mezcla; al volver, vuelve.
    const { x, y, width, height } = await page.locator('#views [data-view="without"]').boundingBox();
    await page.mouse.move(x + width / 2, y + height / 2);
    await page.mouse.down();
    assert.equal(await traced(page), false);
    await page.waitForTimeout(400);
    await page.mouse.up();
    assert.equal(await traced(page), true);
    await page.evaluate(() => document.querySelector('#views [data-view="without"]').focus());
    await page.keyboard.press('Enter');
    assert.equal(await traced(page), false);
    await click(page, '#views [data-view="with"]');
    assert.equal(await traced(page), true);

    // Repetir 2100 tal cual la conserva, pero ya no la explica.
    await click(page, '#replay');
    await begin(page);
    assert.equal(await traced(page), true);
    assert.equal(await told(page), 1);
    assert.deepEqual(errors, []);
    await context.close();
  });

  test('en móvil y en castellano, también eligiendo 2100 en la cápsula', async (t) => {
    if (missing) return t.skip(missing);
    const { context, page, errors } = await playToday(PHONE, 'es');
    await click(page, '#replay');
    await page.waitForTimeout(550);
    await click(page, '#start');
    await click(page, '#rain-sheet [data-epoch="e2100"]');
    await click(page, '#rain-go');
    await phase(page, 'rain');
    assert.equal((await page.evaluate(() => window.starts.at(-1))).rain, 'zaparrada');
    assert.equal(await traced(page), true);
    assert.equal(await told(page, ES), 1);
    assert.deepEqual(errors, []);
    await context.close();
  });

  for (const [name, spoil] of [
    ['cambiar de lluvia', ['[data-rain="euriJasa"]', '[data-rain="zaparrada"]']],
    ['volver a Gaur', ['[data-epoch="gaur"]', '[data-epoch="e2100"]']],
    ['quitar una pieza', ['#undo']],
  ]) {
    test(`${name} la borra, aunque se deshaga`, async (t) => {
      if (missing) return t.skip(missing);
      const { context, page, errors } = await playToday(PC);
      await click(page, '#replay');
      await click(page, '[data-epoch="e2100"]');
      for (const selector of spoil) await click(page, selector);
      await begin(page);
      const { epoch, rain } = await page.evaluate(() => window.starts.at(-1));
      assert.deepEqual([epoch, rain], ['e2100', 'zaparrada']);
      assert.equal(await traced(page), false);
      assert.equal(await told(page), 0);
      assert.deepEqual(errors, []);
      await context.close();
    });
  }

  for (const [name, spoil] of [
    ['las zonas de URA', async (page) => {
      await finish(page);
      await click(page, '#ura-top');
      assert.equal(await traced(page), false, 'en el acto');
      await page.waitForSelector('#ura-top[aria-busy="false"]');
      await click(page, '#ura-top');
    }],
    ['la portada', async (page) => {
      await finish(page);
      await click(page, '#home');
      assert.equal(await traced(page), false, 'en el acto');
      await click(page, '#play');
    }],
    ['una pieza puesta mientras llueve', async (page) => {
      await click(page, '#last [data-piece="basoa"]');
      await click(page, '[data-zone="lautada"]');
      assert.equal(await page.textContent('#counter'), '3/6');
      assert.equal(await traced(page), false, 'en el acto');
      await finish(page);
    }],
  ]) {
    test(`en 2100, ${name} la borra y ya no vuelve`, async (t) => {
      if (missing) return t.skip(missing);
      const { context, page, errors } = await playToday(PC);
      await click(page, '#to-2100');
      await phase(page, 'rain');
      assert.equal(await traced(page), true);
      await spoil(page);
      await click(page, '#views [data-view="without"]');
      await click(page, '#views [data-view="with"]');
      assert.equal(await traced(page), false);
      assert.deepEqual(errors, []);
      await context.close();
    });
  }

  test('en otro municipio no queda nada de la huella', async (t) => {
    if (missing) return t.skip(missing);
    const { context, page, errors, loaded } = await playToday(PC);
    await click(page, '#to-2100');
    await phase(page, 'rain');
    assert.equal(await traced(page), true);
    await finish(page);
    await click(page, '#town-pill');
    await page.click('#town-random');
    await page.waitForFunction(() => window.ibaiari.world().town.id !== 'tolosa');
    await loaded();
    assert.equal(await traced(page), false);
    await page.waitForFunction(() => !document.querySelector('#start').disabled);
    await page.evaluate(() => {
      document.querySelector('#straight').click();
      document.querySelector('[data-rain="zaparrada"]').click();
      document.querySelector('[data-epoch="e2100"]').click();
    });
    await begin(page);
    assert.equal(await traced(page), false);
    assert.equal(await told(page), 1);
    assert.deepEqual(errors, []);
    await context.close();
  });
});
