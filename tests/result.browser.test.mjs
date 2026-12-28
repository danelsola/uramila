/** Lo que pasa al acabar la tormenta, en el Chrome instalado (véase `browser.mjs`): antes y después, luz y ola dorada. */
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { launch, PC, PHONE } from './browser.mjs';

let chrome;
let missing = false;
before(async () => {
  chrome = await launch();
  if (!chrome) missing = 'No hay Chrome instalado';
});
after(() => chrome?.close());

/** Apunta la vibración y, desde que se acaba la tormenta, el edificio más dorado y el fondo de cada fotograma. */
const watch = () => {
  window.buzzes = [];
  navigator.vibrate = (ms) => window.buzzes.push(ms) > 0;
  window.after = { gold: 0, tones: [] };
  // El pueblo simulado nunca se inunda: aquí, sin piezas, el agua lo cubre entero, y con ellas no llega.
  window.Worker = class extends Worker {
    constructor(...from) {
      super(...from);
      this.addEventListener('message', ({ data }) => {
        if (data.type === 'baseline') new Uint16Array(data.peak, 0, data.peak.byteLength / 4).fill(2000);
      });
    }
  };
  const look = () => {
    requestAnimationFrame(look);
    const scene = window.ibaiari?.scene;
    if (!scene || document.querySelector('#app').dataset.phase !== 'result') return;
    window.after.tones.push(scene.background.getHexString());
    scene.traverse(({ geometry, count }) => {
      // Dos valores por casa: lo inundada que está y lo que brilla.
      const state = geometry?.attributes.aState;
      if (state) for (let k = 0; k < count; k++) window.after.gold = Math.max(window.after.gold, state.getY(k));
    });
  };
  look();
};

/** Juega una tormenta entera con dos bosques y un suelo, y espera a la comparación. */
async function played(options) {
  const visit = await chrome.visit(options, '?herria=tolosa', true, watch);
  const { page } = visit;
  await page.waitForFunction(() => !document.querySelector('#start').disabled && !window.ibaiari.rig.isFlying());
  await page.evaluate(() => {
    document.querySelector('[data-rain="euriJasa"]').click();
    document.querySelector('#straight').click();
  });
  await page.waitForTimeout(700); // Recién cambiado de paso, el botón de la lluvia aún no responde.
  await page.evaluate(() => {
    for (const [type, zone] of [['basoa', 'goikoIbilgua'], ['basoa', 'lautada'], ['lurzorua', 'hirigunea']]) {
      const button = document.querySelector(`.bar [data-piece="${type}"]`);
      button.click();
      document.querySelector(`[data-zone="${zone}"]`).click();
      if (button.getAttribute('aria-pressed') === 'true') button.click();
    }
    document.querySelector('#start').click();
    document.querySelector('#rain-sheet[open] #rain-go')?.click(); // En el móvil, la cápsula.
  });
  await page.waitForSelector('#app[data-phase="rain"]', { state: 'attached' });
  await page.click('#skip');
  await page.waitForSelector('#app[data-phase="result"]', { state: 'attached', timeout: 60000 });
  await page.waitForSelector('#views [data-view="without"]:not(:disabled)', { timeout: 60000 });
  return visit;
}
/** Qué se ve: botón marcado, piezas en la maqueta y tarjeta desplegada o no. */
const shown = (page) =>
  page.evaluate(() => {
    const { scene } = window.ibaiari;
    let trees = null;
    // Las copas llevan `push`; las del fantasma son una sola pieza.
    scene.traverse((mesh) => {
      if (mesh.isInstancedMesh && mesh.geometry.attributes.push && mesh.instanceMatrix.count > 15) trees = mesh.parent.visible;
    });
    const pressed = document.querySelector('#views [aria-pressed="true"]').dataset.view;
    return { pressed, trees, folded: !document.querySelector('#views').checkVisibility() };
  });
const WITH = { pressed: 'with', trees: true, folded: false };
const WITHOUT = { pressed: 'without', trees: false, folded: false };
const centre = async (page) => {
  const { x, y, width, height } = await page.locator('#views [data-view="without"]').boundingBox();
  return [x + width / 2, y + height / 2];
};

describe('después de la tormenta', { concurrency: 2 }, () => {
  test('en PC: mantener enseña el antes al instante; al soltar o salirse, vuelve; clic y teclado lo dejan fijo', async (t) => {
    if (missing) return t.skip(missing);
    const { context, page, errors } = await played(PC);
    await page.waitForTimeout(600);
    assert.deepEqual(await shown(page), WITH);
    const words = await page.evaluate(() => document.querySelector('.result').innerText.length);
    const [x, y] = await centre(page);
    await page.mouse.move(x, y);
    await page.mouse.down();
    assert.deepEqual(await shown(page), WITHOUT);
    await page.waitForTimeout(400);
    // Mientras, la maqueta se puede girar.
    const turn = await page.evaluate(() => window.ibaiari.rig.bearing());
    await page.evaluate(() => document.querySelector('#maketa').focus());
    await page.keyboard.down('ArrowLeft');
    await page.waitForTimeout(250);
    await page.keyboard.up('ArrowLeft');
    assert.notEqual(await page.evaluate(() => window.ibaiari.rig.bearing()), turn);
    assert.deepEqual(await shown(page), WITHOUT);
    await page.mouse.up();
    assert.deepEqual(await shown(page), WITH);

    await page.mouse.down();
    await page.mouse.move(x, y - 300);
    assert.deepEqual(await shown(page), WITH, 'al salirse vuelve');
    await page.mouse.up();
    assert.deepEqual(await shown(page), WITH);
    assert.equal(await page.evaluate(() => document.querySelector('.result').innerText.length), words, 'ni una letra de más');

    // Con el teclado se queda fijo, y la tarjeta se aparta como siempre.
    for (const key of ['Enter', 'Space']) {
      await page.evaluate(() => document.querySelector('#views [data-view="without"]').focus());
      await page.keyboard.press(key);
      const { pressed, trees } = await shown(page);
      assert.deepEqual([pressed, trees], ['without', false], key);
      await page.evaluate(() => document.querySelector('#views [data-view="with"]').click());
      assert.equal((await shown(page)).trees, true);
      await page.evaluate(() => document.querySelector('#fold').click());
      await page.waitForTimeout(400);
    }
    await page.mouse.click(...(await centre(page)));
    await page.waitForTimeout(900);
    const { pressed, trees } = await shown(page);
    assert.deepEqual([pressed, trees], ['without', false], 'el clic corto se queda');
    assert.deepEqual(errors, []);
    await context.close();
  });

  test('en móvil: el dedo mantenido enseña el antes, y las piezas se notan en la mano', async (t) => {
    if (missing) return t.skip(missing);
    const { context, page, errors } = await played(PHONE);
    assert.deepEqual(await page.evaluate(() => window.buzzes), [14, 14, 14]);
    await page.waitForTimeout(600);
    const [x, y] = await centre(page);
    const finger = await context.newCDPSession(page);
    const touch = (type, touchPoints) => finger.send('Input.dispatchTouchEvent', { type, touchPoints });
    await touch('touchStart', [{ x, y }]);
    await page.waitForTimeout(400);
    assert.deepEqual(await shown(page), WITHOUT);
    await touch('touchEnd', []);
    await page.waitForTimeout(100);
    assert.deepEqual(await shown(page), WITH);
    await touch('touchStart', [{ x, y }]);
    await touch('touchMove', [{ x, y: y - 200 }]);
    await page.waitForTimeout(100);
    assert.deepEqual(await shown(page), WITH, 'el dedo se sale');
    await touch('touchEnd', []);
    await page.touchscreen.tap(x, y);
    await page.waitForTimeout(900);
    const { pressed, trees } = await shown(page);
    assert.deepEqual([pressed, trees], ['without', false], 'el toque corto se queda');
    assert.deepEqual(errors, []);
    await context.close();
  });

  for (const [name, options] of [['normal', PC], ['reducido', { ...PC, reducedMotion: 'reduce' }]]) {
    test(`con movimiento ${name}, la luz ${name === 'normal' ? 'vuelve en unos 2 s y los edificios salvados brillan en dorado' : 'final llega de golpe y sin ola'}`, async (t) => {
      if (missing) return t.skip(missing);
      const { context, page, errors } = await played(options);
      await page.waitForTimeout(3500);
      const { gold, tones } = await page.evaluate(() => window.after);
      assert.equal(tones.at(-1), 'f4ede0');
      if (name === 'normal') {
        assert.ok(new Set(tones).size > 10, 'poco a poco');
        assert.ok(gold > 0.4, `dorado ${gold}`);
      } else {
        assert.ok(new Set(tones.slice(1)).size <= 2, `de golpe: ${[...new Set(tones)]}`);
        assert.equal(gold, 0);
      }
      assert.deepEqual(errors, []);
      await context.close();
    });
  }
});
