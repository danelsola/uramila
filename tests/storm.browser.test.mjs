/** La cámara narrativa y el cielo mientras llueve, en el Chrome instalado (véase `browser.mjs`). */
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

/** Apunta en cada fotograma el fondo, la luz ambiental, la etiqueta que se ve y lo que esta tapa. */
const watch = () => {
  const box = (element) => element.getBoundingClientRect();
  window.seen = { labels: [], covered: [], flashes: 0, light: [] };
  const look = () => {
    requestAnimationFrame(look);
    const scene = window.ibaiari?.scene;
    if (!scene || document.querySelector('#app').dataset.phase !== 'rain') return;
    const sky = scene.children.find(({ isHemisphereLight }) => isHemisphereLight).intensity;
    const { light, labels, covered } = window.seen;
    // Un destello sube la luz; el cambio de cielo solo la baja.
    const rising = light.length > 1 && sky > light.at(-1) + 1e-4;
    if (rising && !window.rising) window.seen.flashes++;
    window.rising = rising;
    light.push(sky);
    const label = document.querySelector('#micro');
    if (!label.classList.contains('show')) return;
    if (labels.at(-1) !== label.textContent) labels.push(label.textContent);
    const mine = box(label);
    if (mine.left < 0 || mine.right > innerWidth) covered.push('fuera');
    for (const which of ['.toast.show', '#compass', '#sound', '.storm', '#last']) {
      const other = document.querySelector(which);
      if (!other?.checkVisibility()) continue;
      const { left, right, top, bottom } = box(other);
      if (mine.left < right && mine.right > left && mine.top < bottom && mine.bottom > top) covered.push(which);
    }
  };
  look();
};

/** Entra en un pueblo y hace llover, con las piezas en las zonas de la colocación asistida. */
async function rain(options, pieces, kind = 'euriJasa', { fast = true, lang = 'eu' } = {}) {
  const visit = await chrome.visit(options, '?herria=ondarroa', true, watch);
  const { page } = visit;
  await page.waitForFunction(() => !document.querySelector('#start').disabled && !window.ibaiari.rig.isFlying());
  await page.evaluate(([lang, kind]) => {
    document.querySelector(`[data-lang="${lang}"]`).click();
    document.querySelector(`[data-rain="${kind}"]`).click();
    document.querySelector('#straight').click();
  }, [lang, kind]);
  await page.waitForTimeout(700); // Recién cambiado de paso, el botón de la lluvia aún no responde.
  const count = await page.evaluate((pieces) => {
    for (const [type, zone] of pieces) {
      const button = document.querySelector(`.bar [data-piece="${type}"]`);
      button.click();
      document.querySelector(`[data-zone="${zone}"]`).click();
      if (button.getAttribute('aria-pressed') === 'true') button.click();
    }
    return document.querySelector('#counter').textContent;
  }, pieces);
  assert.equal(count, `${pieces.length}/6`);
  const base = await camera(page);
  await page.evaluate((fast) => {
    document.querySelector('#start').click();
    document.querySelector('#rain-sheet[open] #rain-go')?.click(); // En el móvil, la cápsula.
    if (fast !== (document.querySelector('#fast').getAttribute('aria-pressed') === 'true')) document.querySelector('#fast').click();
  }, fast);
  await page.waitForSelector('#app[data-phase="rain"]', { state: 'attached' });
  return { ...visit, base };
}
const camera = (page) =>
  page.evaluate(() => {
    const { camera, rig } = window.ibaiari;
    return { at: camera.position.toArray(), far: camera.position.length(), turn: (rig.bearing() * 180) / Math.PI };
  });
const apart = (a, b) => Math.hypot(...a.at.map((v, k) => v - b.at[k]));
const labelled = (page) => page.waitForSelector('#micro.show', { state: 'attached' });
const result = (page) => page.waitForSelector('#app[data-phase="result"]', { state: 'attached', timeout: 60000 });
const seen = (page) => page.evaluate(() => window.seen);
const narrating = (page) => page.evaluate(() => window.ibaiari.game.isNarrating());
/** El fondo de la escena, en hexadecimal. */
const studio = (page) => page.evaluate(() => window.ibaiari.scene.background.getHexString());

const FOREST = ['basoa', 'lautada'];
const SOIL = ['lurzorua', 'hirigunea'];

describe('cámara y cielo de la lluvia', { concurrency: 4 }, () => {
  for (const [held, options, lang, town] of [['PC', PC, 'eu', 'Ura herrigunean'], ['móvil', PHONE, 'es', 'El agua en el casco']]) {
    test(`en ${held}: visita las piezas y el casco, con su etiqueta, y al acabar abre el plano`, async (t) => {
      if (missing) return t.skip(missing);
      const { context, page, errors, base } = await rain(options, [FOREST, SOIL], 'euriJasa', { lang });
      await labelled(page);
      const close = await camera(page);
      assert.ok(close.far < base.far, 'se acerca');
      assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('#micro')).pointerEvents), 'none');
      await result(page);
      const { labels, covered, flashes } = await seen(page);
      assert.equal(labels.length, 3);
      assert.equal(labels.at(-1).trim(), town);
      assert.equal(new Set(labels).size, 3);
      assert.deepEqual(covered, []);
      assert.ok(flashes >= 1 && flashes <= 2, `${flashes} destellos`);
      await page.waitForTimeout(3200);
      const open = await camera(page);
      assert.ok(open.far > close.far + 2, `abre: de ${close.far} a ${open.far}`);
      assert.ok(Math.abs(open.turn - base.turn) < 0.5, 'sin girar');
      assert.equal(await page.locator('#micro').isVisible(), false);
      assert.equal(await studio(page), 'f4ede0');
      assert.deepEqual(errors, []);
      await context.close();
    });
  }

  test('sin piezas solo se acerca al cauce y al casco', async (t) => {
    if (missing) return t.skip(missing);
    const { context, page, base } = await rain(PC, [], 'zirimiriLuzea');
    await labelled(page);
    assert.ok((await camera(page)).far < base.far);
    await result(page);
    const { labels, flashes } = await seen(page);
    assert.deepEqual(labels.map((label) => label.trim()), ['Ura herrigunean']);
    assert.equal(flashes, 0);
    await context.close();
  });

  for (const [name, go] of [
    ['arrastrar', async (page) => {
      await page.mouse.move(700, 420);
      await page.mouse.down();
      await page.mouse.up();
    }],
    ['la rueda', async (page) => {
      await page.mouse.move(700, 420);
      await page.mouse.wheel(0, 40);
    }],
    ['una tecla de cámara', (page) => page.keyboard.press('ArrowLeft')],
    ['la última pieza', (page) => page.click('#last [data-piece="basoa"]')],
  ]) {
    test(`${name}: corta la cámara narrativa en el acto y sin saltos`, async (t) => {
      if (missing) return t.skip(missing);
      const { context, page, errors } = await rain(PC, [FOREST, SOIL], 'zaparrada', { fast: false });
      await labelled(page);
      const before = await camera(page);
      await go(page);
      assert.equal(await narrating(page), false);
      assert.equal(await page.evaluate(() => document.querySelector('#micro').classList.contains('show')), false);
      await page.waitForTimeout(400);
      const after = await camera(page);
      assert.ok(apart(before, after) < 2, `salta ${apart(before, after)}`);
      // Ni sigue el recorrido ni abre el plano al acabar: la cámara ya es del jugador.
      await page.waitForTimeout(600);
      const rest = await camera(page);
      await page.click('#skip');
      await result(page);
      await page.waitForTimeout(1500);
      assert.ok(apart(rest, await camera(page)) < 0.1, 'la cámara se queda con el jugador');
      assert.equal((await seen(page)).labels.length, 1);
      assert.deepEqual(errors, []);
      await context.close();
    });
  }

  test('en móvil, un toque en la maqueta también la corta', async (t) => {
    if (missing) return t.skip(missing);
    const { context, page } = await rain(PHONE, [FOREST], 'zaparrada', { fast: false });
    await labelled(page);
    await page.touchscreen.tap(195, 420);
    assert.equal(await narrating(page), false);
    await context.close();
  });

  test('cada lluvia tiene su cielo y al volver a empezar es el claro', async (t) => {
    if (missing) return t.skip(missing);
    const tones = [];
    const { context, page } = await rain(PC, [], 'zirimiriLuzea', { fast: false });
    for (const kind of ['zirimiriLuzea', 'zaparrada', 'euriJasa']) {
      if (tones.length > 0) {
        await page.click(`[data-rain="${kind}"]`);
        await page.waitForTimeout(700);
        await page.click('#start');
      }
      await page.waitForTimeout(3000);
      tones.push(await studio(page));
      await page.click('#skip');
      await result(page);
      await page.click('#replay');
      await page.waitForFunction(() => window.ibaiari.scene.background.getHexString() === 'f4ede0');
    }
    await context.close();
    assert.deepEqual(tones, ['dde4e8', 'c6cfd5', '9dabb6']);
  });

  for (const [held, options] of [['PC', PC], ['móvil', PHONE]]) {
    test(`con movimiento reducido no hay cámara narrativa ni relámpagos en ${held}`, async (t) => {
      if (missing) return t.skip(missing);
      const { context, page } = await rain({ ...options, reducedMotion: 'reduce' }, [FOREST]);
      assert.equal(await narrating(page), false);
      await page.waitForTimeout(400);
      const start = await camera(page);
      await result(page);
      const { labels, flashes } = await seen(page);
      assert.deepEqual([labels.length, flashes], [0, 0]);
      assert.ok(apart(start, await camera(page)) < 0.01, 'la cámara no se mueve');
      await context.close();
    });
  }
});
