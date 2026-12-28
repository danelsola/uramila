/** Gaur y 2100 en la tarjeta final, en el Chrome instalado (véase `browser.mjs`): el parpadeo, su cámara y su etiqueta, la línea de contexto, el selector y qué borra la referencia. */
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { launch, NARROW, PC, PHONE, SIDEWAYS, SMALL } from './browser.mjs';

/** Ventana de PC más pequeña, para lo que no mira el diseño: se dibuja en la mitad de tiempo. */
const DESK = { viewport: { width: 1000, height: 640 } };

let chrome;
let missing = false;
before(async () => {
  chrome = await launch();
  if (!chrome) missing = 'No hay Chrome instalado';
});
after(() => chrome?.close());

/** Apunta con qué empieza cada tormenta, y cada cambio de lo que se ve al acabar. */
const listen = () => {
  window.starts = [];
  window.looks = [];
  window.Worker = class extends Worker {
    constructor(...from) {
      super(...from);
      // El casco simulado nunca se inunda: aquí, una crecida redonda en el centro que en 2100 es mayor, y mayor aún sin piezas.
      this.addEventListener('message', ({ data }) => {
        if (data.type !== 'done' && data.type !== 'baseline') return;
        const future = window.starts.at(-1)?.epoch === 'e2100';
        const reach = data.type === 'baseline' ? 0.3 : future ? 0.2 : 0.1;
        data.percent = { 0.1: 7.4, 0.2: 16.1, 0.3: 50 }[reach];
        const depths = new Uint16Array(data.peak, 0, data.peak.byteLength / 4);
        const n = Math.sqrt(depths.length);
        depths.forEach((_, k) => (depths[k] = Math.hypot((k % n) - n / 2, Math.floor(k / n) - n / 2) < n * reach ? 800 : 0));
      });
    }
    postMessage(message, transfer) {
      if (message.type === 'start') window.starts.push({ ...message.scenario, pieces: JSON.stringify(message.pieces) });
      super.postMessage(message, transfer);
    }
  };
  /** El año de la etiqueta grande, si se ve. */
  window.year = () => {
    const pill = document.querySelector('#year');
    return pill.checkVisibility() && pill.matches('.show') ? pill.textContent : null;
  };
  /** Lo que se ve ahora: etiqueta, segmento marcado, celdas con agua, casas mojadas, nivel del mar, fuerza del resalte y cámara. */
  window.look = () => {
    const { scene } = window.ibaiari;
    const seen = { label: window.year(), view: document.querySelector('#views [aria-pressed="true"]').dataset.view, water: 0, land: 0, houses: 0, sea: null, light: 0, gained: 0 };
    scene.traverse((mesh) => {
      if (mesh.name === 'uholdea') {
        const [depth, , , gained] = mesh.userData.textures;
        seen.water = depth.image.data.reduce((sum, value) => sum + (value > 0), 0);
        // Lo mismo sin contar el mar: ahí el agua no gana terreno.
        const { ground } = window.ibaiari.world();
        const n = depth.image.width;
        depth.image.data.forEach((value, k) => (seen.land += value > 0 && ground.metresAt({ x: ((k % n) + 0.5) / n, y: (Math.floor(k / n) + 0.5) / n }) > 0));
        seen.gained = gained.image.data.reduce((sum, value) => sum + (value > 0), 0);
        seen.light = mesh.userData.light.value;
      }
      const state = mesh.geometry?.attributes.aState;
      if (state) for (let k = 0; k < mesh.count; k++) seen.houses += state.getX(k) === 1;
    });
    seen.sea = window.ibaiari.world().sea?.mesh.position.y ?? null;
    // Lo lejos que está la cámara del punto de la maqueta al que mira, y ese punto en fracción del lado.
    const { position, matrixWorld } = window.ibaiari.camera;
    const [x, y, z] = matrixWorld.elements.slice(8, 11);
    seen.away = (position.y + 0.1) / y;
    seen.aim = [(position.x - seen.away * x) / 10 + 0.5, (position.z - seen.away * z) / 10 + 0.5];
    return seen;
  };
  // La hora es la del fotograma, la misma con la que cuenta el juego.
  const watch = (at) => {
    requestAnimationFrame(watch);
    if (!window.ibaiari?.world() || document.querySelector('#app').dataset.phase !== 'result') return;
    const label = window.year();
    if (window.looks.length === 0 ? label !== null : window.looks.at(-1).label !== label) {
      window.looks.push({ ...window.look(), at });
    }
  };
  requestAnimationFrame(watch);
};
const click = (page, selector) => page.evaluate((selector) => document.querySelector(selector).click(), selector);
const phase = (page, name) => page.waitForSelector(`#app[data-phase="${name}"]`, { state: 'attached', timeout: 60000 });
const look = (page) => page.evaluate(() => window.look());
const looks = (page) => page.evaluate(() => window.looks);
const blinking = (page) => page.waitForFunction(() => window.looks.at(-1)?.label);
/** Hasta el primer 2100: la cámara ya ha llegado. */
const jumped = (page) => page.waitForFunction(() => window.looks.at(-1)?.label === '2100');
const settled = (page) => page.waitForFunction(() => window.looks.length > 0 && window.looks.at(-1).label === null);
/** Rueda sobre la maqueta, lejos de la tarjeta. */
const wheel = (page, by) =>
  page.evaluate((by) => document.querySelector('#maketa').dispatchEvent(new WheelEvent('wheel', { deltaY: by, clientX: 700, clientY: 300, bubbles: true, cancelable: true })), by);
const text = async (page, selector) => (await page.textContent(selector)).replaceAll('\u00a0', ' ').trim();
/** Los segmentos a la vista y el marcado. */
const segments = (page) =>
  page.evaluate(() => {
    const shown = [...document.querySelectorAll('#views button')].filter((button) => button.checkVisibility());
    return { names: shown.map((button) => button.querySelector('span').textContent), pressed: shown.filter((button) => button.ariaPressed === 'true').map((button) => button.dataset.view) };
  });

async function begin(page) {
  await page.waitForTimeout(550); // Recién cambiado de paso, el botón de la lluvia aún no responde.
  await click(page, '#start');
  await page.evaluate(() => document.querySelector('#rain-sheet[open] #rain-go')?.click()); // En el móvil, la cápsula.
  await phase(page, 'rain');
}
async function finish(page) {
  await click(page, '#skip');
  await phase(page, 'result');
}
const compared = (page) => page.waitForSelector('#views [data-view="without"]:not(:disabled)', { state: 'attached', timeout: 60000 });
/** Una partida en Gaur con dos piezas, ya acabada. */
async function playToday(options, { lang = 'eu', coast = false } = {}) {
  const visit = await chrome.visit(options, `?herria=${coast ? 'bakio' : 'tolosa'}`, true, listen, null, coast);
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
  assert.equal(await page.textContent('#counter'), '2/6');
  await begin(page);
  await finish(page);
  await compared(page);
  return visit;
}
/** Y, de un toque, la misma en 2100. */
async function playBoth(options, how) {
  const visit = await playToday(options, how);
  await click(visit.page, '#to-2100');
  await phase(visit.page, 'rain');
  await finish(visit.page);
  return visit;
}

describe('Gaur y 2100', { concurrency: 3 }, () => {
  test('al acabar 2100 parpadea tres veces, con el agua, las casas, el mar, la etiqueta y el selector a la vez, y se queda quieto', async (t) => {
    if (missing) return t.skip(missing);
    const { context, page, errors } = await playToday(DESK, { coast: true });
    // En Gaur, el control de siempre y sin parpadeo.
    assert.deepEqual(await segments(page), { names: ['Zure piezekin', 'Piezarik gabe'], pressed: ['with'] });
    assert.equal(await page.isVisible('#today-line'), false);
    assert.deepEqual(await looks(page), []);
    await click(page, '#to-2100');
    await phase(page, 'rain');
    const [today, future] = await page.evaluate(() => window.starts);
    assert.deepEqual([today.epoch, future.epoch], ['gaur', 'e2100']);
    assert.deepEqual([today.rain, future.rain], ['zaparrada', 'zaparrada']);
    assert.equal(future.pieces, today.pieces);
    await finish(page);
    await settled(page);

    const seen = await looks(page);
    assert.deepEqual(seen.map(({ label }) => label), ['Gaur', '2100', 'Gaur', '2100', 'Gaur', '2100', null]);
    assert.deepEqual(seen.map(({ view }) => view), ['today', 'with', 'today', 'with', 'today', 'with', 'with']);
    for (let k = 1; k < seen.length; k++) {
      const seconds = (seen[k].at - seen[k - 1].at) / 1000;
      // Un fotograma de margen: esto puede mirar antes o después de que dibuje el juego. La duración exacta, en `today.test.mjs`.
      assert.ok(seconds > (k % 2 ? 0.72 : 0.82), `cambio ${k} a los ${seconds} s`);
    }
    const [before, after] = seen;
    assert.ok(after.water > 3 * before.water, `${before.water} y ${after.water} celdas`);
    assert.ok(after.houses > before.houses && before.houses > 0, `${before.houses} y ${after.houses} casas`);
    assert.ok(before.sea === 0 && after.sea > 0, `mar a ${before.sea} y ${after.sea}`);
    assert.ok(after.land < after.water, 'parte de la crecida cae en el mar');
    assert.equal(after.gained, after.land - before.land, 'solo lo que gana el agua en tierra');
    for (const [k, one] of seen.slice(0, 6).entries()) {
      const { water, houses, sea } = k % 2 ? after : before;
      assert.deepEqual([one.water, one.houses, one.sea, one.light], [water, houses, sea, k % 2], `lado ${k}`);
    }
    // Acabado: 2100 normal, sin resalte ni etiqueta, y sin ningún otro efecto que lo ensucie.
    await page.waitForTimeout(800);
    const rest = await look(page);
    assert.deepEqual([rest.label, rest.light, rest.water, rest.houses, rest.sea], [null, 0, after.water, after.houses, after.sea]);
    assert.deepEqual(errors, []);
    await context.close();
  });

  for (const [lang, names, line] of [
    ['eu', ['2100', 'Gaur', 'Piezarik gabe'], '2100 · Gaur % 7,4 zen'],
    ['es', ['2100', 'Hoy', 'Sin piezas'], '2100 · Hoy era 7,4 %'],
  ]) {
    test(`la tarjeta en ${lang}: la línea de hoy y el selector de tres`, async (t) => {
      if (missing) return t.skip(missing);
      const { context, page, errors } = await playBoth(DESK, { lang, coast: true });
      await blinking(page);
      assert.equal((await looks(page))[0].label, names[1]);
      await compared(page);
      assert.ok(await page.isVisible('#today-line'));
      assert.equal(await text(page, '#today-line'), line);
      assert.deepEqual(await segments(page), { names, pressed: ['with'] });

      await click(page, '[data-view="today"]');
      const today = await look(page);
      assert.equal(today.label, null, 'el parpadeo se corta');
      assert.deepEqual([today.sea, today.light], [0, 0]);
      assert.deepEqual((await segments(page)).pressed, ['today']);
      assert.match(await text(page, '[data-view="today"] .part'), /7,4/);
      await click(page, '[data-view="with"]');
      const back = await look(page);
      assert.ok(back.water > 3 * today.water && back.houses > today.houses && back.sea > 0);
      assert.equal(back.light, 1, 'un pulso de lo ganado');
      await page.waitForFunction(() => window.look().light === 0, null, { timeout: 3000 });

      // Mantener «sin piezas» desde Gaur y soltar devuelve a Gaur; un clic lo deja fijo, con el mar de 2100.
      await click(page, '[data-view="today"]');
      await page.waitForTimeout(400);
      const { x, y, width, height } = await page.locator('[data-view="without"]').boundingBox();
      await page.mouse.move(x + width / 2, y + height / 2);
      await page.mouse.down();
      const without = await look(page);
      assert.ok(without.water > back.water && without.sea === back.sea && without.light === 0);
      await page.waitForTimeout(400);
      await page.mouse.up();
      assert.equal((await look(page)).water, today.water);
      assert.deepEqual((await segments(page)).pressed, ['today']);

      // Volver a las piezas desde Gaur devuelve el mar a 2100, y repetir compara otra vez.
      await click(page, '#replay');
      await page.waitForFunction((sea) => Math.abs(window.look().sea - sea) < 1e-4, back.sea);
      await page.evaluate(() => (window.looks = []));
      await begin(page);
      await finish(page);
      await blinking(page);
      assert.deepEqual(errors, []);
      await context.close();
    });
  }

  test('la cámara va a donde más cambia aunque el jugador se hubiera alejado, y al acabar abre el plano general', async (t) => {
    if (missing) return t.skip(missing);
    const { context, page, errors } = await playToday(DESK);
    const general = (await look(page)).away;
    await click(page, '#to-2100');
    await phase(page, 'rain');
    for (let k = 0; k < 10; k++) await wheel(page, 400);
    await page.waitForTimeout(600);
    const far = (await look(page)).away;
    assert.ok(far > general, `${general} y ${far}`);
    await finish(page);
    await jumped(page);
    const close = await look(page);
    assert.ok(close.away < 0.5 * far, `de ${far} a ${close.away}`);
    // Mira a la corona que gana el agua, no a cualquier sitio.
    const off = Math.hypot(close.aim[0] - 0.5, close.aim[1] - 0.5);
    assert.ok(off < 0.25, `a ${off} del centro`);
    // Quieta mientras alterna.
    await page.waitForTimeout(500);
    const still = await look(page);
    assert.ok(Math.abs(still.away - close.away) < 0.05 * close.away);
    await settled(page);
    await page.waitForFunction((away) => Math.abs(window.look().away - away) < 0.05 * away, general, { timeout: 6000 });
    assert.deepEqual(errors, []);
    await context.close();
  });

  test('mover la maqueta corta y deja la cámara al jugador; con un botón se queda cerca, y al reintentar se abre', async (t) => {
    if (missing) return t.skip(missing);
    const { context, page, errors } = await playToday(DESK);
    const general = (await look(page)).away;
    const again = async () => {
      await page.evaluate(() => (window.looks = []));
      await begin(page);
      await finish(page);
      await jumped(page);
    };
    await click(page, '#replay');
    await click(page, '[data-epoch="e2100"]');
    await again();
    await wheel(page, 60);
    await page.waitForFunction(() => window.look().label === null, null, { timeout: 400 });
    await page.waitForTimeout(500);
    const mine = (await look(page)).away;
    await page.waitForTimeout(2200);
    const later = await look(page);
    assert.ok(later.away < 0.8 * general && Math.abs(later.away - mine) < 0.05 * mine, `${mine} y ${later.away}`);
    assert.deepEqual([later.view, later.light], ['with', 0]);

    await click(page, '#replay');
    await again();
    await page.click('[data-view="today"]');
    await page.waitForTimeout(2200);
    const today = await look(page);
    assert.deepEqual([today.label, today.view], [null, 'today']);
    assert.ok(today.away < 0.8 * general, 'sigue cerca para comparar a mano');
    await click(page, '#replay');
    await page.waitForFunction((away) => Math.abs(window.look().away - away) < 0.05 * away, general, { timeout: 6000 });
    assert.deepEqual(errors, []);
    await context.close();
  });

  test('con movimiento reducido no parpadea ni se mueve la cámara: directamente 2100, con la línea y el selector', async (t) => {
    if (missing) return t.skip(missing);
    const { context, page, errors } = await playBoth({ ...DESK, reducedMotion: 'reduce' });
    const { away } = await look(page);
    await page.waitForTimeout(1500);
    assert.deepEqual(await looks(page), []);
    assert.ok(Math.abs((await look(page)).away - away) < 1e-6);
    assert.equal((await look(page)).light, 0);
    assert.equal(await text(page, '#today-line'), '2100 · Gaur % 7,4 zen');
    assert.deepEqual((await segments(page)).names, ['2100', 'Gaur', 'Piezarik gabe']);
    assert.deepEqual(errors, []);
    await context.close();
  });

  for (const [name, gestures] of [
    ['tocar la maqueta, la rueda y una tecla', [
      (page) => page.mouse.click(700, 300),
      (page) => page.mouse.move(700, 300).then(() => page.mouse.wheel(0, 100)),
      (page) => page.keyboard.press('ArrowLeft'),
    ]],
    ['abrir URA y reintentar', [(page) => click(page, '#ura-top'), (page) => click(page, '#replay')]],
  ]) {
    test(`${name} cortan el parpadeo en el acto`, async (t) => {
      if (missing) return t.skip(missing);
      const { context, page, errors } = await playBoth(DESK);
      for (const [k, gesture] of gestures.entries()) {
        if (k > 0) {
          // Otra vez 2100 con lo mismo: se compara de nuevo.
          await click(page, '#replay');
          await page.evaluate(() => (window.looks = []));
          await begin(page);
          await finish(page);
        }
        await blinking(page);
        await gesture(page);
        await page.waitForFunction(() => window.look().label === null, null, { timeout: 400 });
        const { light, water, gained } = await look(page);
        assert.equal(light, 0);
        assert.ok(water > gained && gained > 0, 'queda el agua de 2100');
        const count = (await looks(page)).length;
        await page.waitForTimeout(1200);
        assert.ok((await looks(page)).filter(({ label }) => label).length <= count, 'y no vuelve');
        assert.equal((await look(page)).label, null);
      }
      assert.deepEqual(errors, []);
      await context.close();
    });
  }

  for (const [name, options] of Object.entries({ PC, PHONE, SMALL, NARROW, SIDEWAYS })) {
    test(`en ${name}, la etiqueta grande no tapa ni el logotipo ni los botones ni la tarjeta, y los tres segmentos caben, abierta y plegada`, async (t) => {
      if (missing) return t.skip(missing);
      const { context, page, errors } = await playBoth(options);
      await blinking(page);
      const covering = () => page.evaluate(() => {
        const pill = document.querySelector('#year');
        const box = pill.getBoundingClientRect();
        if (box.left < 0 || box.right > innerWidth || box.top < 0) return ['fuera'];
        if (parseFloat(getComputedStyle(pill).fontSize) < 36 || getComputedStyle(pill).pointerEvents !== 'none') return ['pequeña'];
        return [...document.querySelectorAll('button, .brand :is(h1, p), #result')]
          .filter((element) => element.checkVisibility({ visibilityProperty: true }))
          .filter((element) => {
            const { left, right, top, bottom, width } = element.getBoundingClientRect();
            return width > 0 && left < box.right && right > box.left && top < box.bottom && bottom > box.top;
          })
          .map(({ id, tagName }) => id || tagName);
      });
      assert.deepEqual(await covering(), [], 'Gaur');
      await jumped(page);
      assert.deepEqual(await covering(), [], '2100');
      await compared(page);
      await page.waitForTimeout(300);
      // La tarjeta crece al llegar la cifra sin piezas.
      assert.deepEqual(await covering(), [], 'con la tarjeta entera');
      const fits = () =>
        page.evaluate(() => {
          const card = document.querySelector('#result');
          const { left, right } = card.getBoundingClientRect();
          return left >= 0 && right <= innerWidth && [card, ...document.querySelectorAll('#views button')].every((box) => box.scrollWidth <= box.clientWidth && box.scrollHeight <= box.clientHeight + (box === card ? 1e4 : 0));
        });
      assert.ok(await fits(), 'abierta');
      await click(page, '[data-view="today"]');
      await page.waitForTimeout(300);
      assert.ok(await fits(), 'plegada');
      assert.deepEqual(errors, []);
      await context.close();
    });
  }

  for (const [name, spoil] of [
    ['cambiar de lluvia', ['[data-rain="euriJasa"]', '[data-rain="zaparrada"]']],
    ['volver a Gaur', ['[data-epoch="gaur"]', '[data-epoch="e2100"]']],
    ['quitar una pieza', ['#undo']],
  ]) {
    test(`${name} borra la referencia, aunque se deshaga`, async (t) => {
      if (missing) return t.skip(missing);
      const { context, page, errors } = await playToday(DESK);
      await click(page, '#replay');
      await click(page, '[data-epoch="e2100"]');
      for (const selector of spoil) await click(page, selector);
      await begin(page);
      const { epoch, rain } = await page.evaluate(() => window.starts.at(-1));
      assert.deepEqual([epoch, rain], ['e2100', 'zaparrada']);
      await finish(page);
      await compared(page);
      await page.waitForTimeout(300);
      assert.deepEqual(await looks(page), []);
      assert.equal(await page.isVisible('#today-line'), false);
      assert.deepEqual((await segments(page)).names, ['Zure piezekin', 'Piezarik gabe']);
      assert.deepEqual(errors, []);
      await context.close();
    });
  }

  test('una pieza puesta mientras llueve en 2100 también la borra', async (t) => {
    if (missing) return t.skip(missing);
    const { context, page, errors } = await playToday(DESK);
    await click(page, '#to-2100');
    await phase(page, 'rain');
    await click(page, '#last [data-piece="basoa"]');
    await click(page, '[data-zone="lautada"]');
    assert.equal(await page.textContent('#counter'), '3/6');
    await finish(page);
    await compared(page);
    assert.deepEqual(await looks(page), []);
    assert.deepEqual((await segments(page)).names, ['Zure piezekin', 'Piezarik gabe']);
    assert.deepEqual(errors, []);
    await context.close();
  });

  test('en otro municipio no queda nada, aunque se cambie en pleno parpadeo', async (t) => {
    if (missing) return t.skip(missing);
    const { context, page, errors, loaded } = await playBoth(DESK);
    await blinking(page);
    await click(page, '#town-pill');
    await page.click('#town-random');
    await page.waitForFunction(() => window.ibaiari.world().town.id !== 'tolosa');
    await loaded();
    const { label, light, gained } = await look(page);
    assert.deepEqual([label, light, gained], [null, 0, 0]);
    await page.waitForFunction(() => !document.querySelector('#start').disabled);
    await page.evaluate(() => {
      window.looks = [];
      document.querySelector('#straight').click();
      document.querySelector('[data-rain="zaparrada"]').click();
      document.querySelector('[data-epoch="e2100"]').click();
    });
    await begin(page);
    await finish(page);
    await page.waitForTimeout(300);
    assert.deepEqual(await looks(page), []);
    assert.equal(await page.isVisible('#today-line'), false);
    assert.deepEqual(errors, []);
    await context.close();
  });
});
