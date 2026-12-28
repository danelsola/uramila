/** Gaur y 2100 en la tarjeta final, en el Chrome instalado (véase `browser.mjs`): el cierre tranquilo, el cambio suave a mano, la línea de contexto, el selector y qué borra la referencia. */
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

/** Apunta con qué empieza cada tormenta y, fotograma a fotograma, lo que se ve al acabar. */
const listen = () => {
  window.starts = [];
  window.film = [];
  /** Con `true`, el resultado sin piezas se queda aquí hasta que se suelte. */
  window.holding = false;
  window.held = [];
  window.Worker = class extends Worker {
    constructor(...from) {
      super(...from);
      // El casco simulado nunca se inunda: aquí, una crecida redonda junto al río que en 2100 es mayor, y mayor aún sin piezas.
      this.addEventListener('message', (event) => {
        const { data } = event;
        if ((data.type !== 'done' && data.type !== 'baseline') || data.staged) return;
        data.staged = true;
        const last = window.starts.at(-1);
        const reach = data.type === 'baseline' ? 0.3 : last.epoch === 'e2100' ? 0.08 : 0.04;
        data.percent = { 0.04: 7.4, 0.08: 16.1, 0.3: 50 }[reach];
        // Con un muro, además, corre deprisa por todas partes, como si lo empujara.
        const pushed = data.type === 'done' && last.pieces.includes('horma');
        const cells = data.peak.byteLength / 4;
        const depths = new Uint16Array(data.peak, 0, cells);
        const n = Math.sqrt(cells);
        depths.forEach((_, k) => (depths[k] = Math.hypot((k % n) - n / 2, Math.floor(k / n) - 0.44 * n) < n * reach ? 800 : pushed ? 100 : 0));
        // Un byte por eje: 128 es agua parada.
        new Uint8Array(data.peak, cells * 2).fill(128).forEach((_, k, bytes) => k % 2 === 0 && pushed && (bytes[k] = 250));
        if (data.type !== 'baseline' || !window.holding) return;
        event.stopImmediatePropagation();
        window.held.push(() => this.dispatchEvent(new MessageEvent('message', { data })));
      });
    }
    postMessage(message, transfer) {
      if (message.type === 'start') window.starts.push({ ...message.scenario, pieces: JSON.stringify(message.pieces) });
      super.postMessage(message, transfer);
    }
  };
  /** Metros que guarda un número en coma flotante de 16 bits. */
  const metres = (half) => (half < 1024 ? half * 2 ** -24 : (1 + (half % 1024) / 1024) * 2 ** ((half >> 10) - 15));
  /**
   * Lo que se ve ahora: segmento marcado, calado donde solo llega el agua de 2100, nivel del mar, casas mojadas (con decimales
   * mientras cambian), brillo dorado más fuerte, flechas río abajo y lo lejos que está la cámara de lo que mira.
   */
  window.look = () => {
    const { scene, camera } = window.ibaiari;
    const seen = { view: document.querySelector('#views [aria-pressed="true"]').dataset.view, ring: 0, houses: 0, gold: 0, arrows: false };
    scene.traverse((mesh) => {
      if (mesh.name === 'uholdea') {
        const { data, width } = mesh.userData.textures[0].image;
        seen.ring = metres(data[Math.floor(0.5 * width) * width + Math.floor(0.5 * width)]);
      }
      if (mesh.isInstancedMesh && mesh.visible && mesh.count > 0 && mesh.instanceMatrix.count === 40) seen.arrows = true;
      const state = mesh.geometry?.attributes.aState;
      for (let k = 0; state && k < mesh.count; k++) {
        seen.houses += state.getX(k);
        seen.gold = Math.max(seen.gold, state.getY(k));
      }
    });
    // Una ola acabada deja restos de redondeo que no se ven.
    if (seen.gold < 1e-6) seen.gold = 0;
    seen.sea = window.ibaiari.world().sea?.mesh.position.y ?? null;
    seen.away = (camera.position.y + 0.1) / camera.matrixWorld.elements[9];
    return seen;
  };
  // La hora es la del fotograma, la misma con la que cuenta el juego.
  const watch = (at) => {
    requestAnimationFrame(watch);
    if (window.ibaiari?.world() && document.querySelector('#app').dataset.phase === 'result') window.film.push({ ...window.look(), at });
  };
  requestAnimationFrame(watch);
};
const click = (page, selector) => page.evaluate((selector) => document.querySelector(selector).click(), selector);
const phase = (page, name) => page.waitForSelector(`#app[data-phase="${name}"]`, { state: 'attached', timeout: 60000 });
const look = (page) => page.evaluate(() => window.look());
/** Pulsa un segmento y dice lo que se ve en ese mismo instante. */
const choose = (page, view) =>
  page.evaluate((view) => {
    document.querySelector(`[data-view="${view}"]`).click();
    return window.look();
  }, view);
/** Pulsa un segmento y devuelve lo que se ve en cada fotograma, desde justo antes hasta `ms` después. */
async function filmed(page, view, ms = 1600) {
  await page.evaluate(() => (window.film = [{ ...window.look(), at: performance.now() }]));
  await choose(page, view);
  await page.waitForTimeout(ms);
  return page.evaluate(() => window.film);
}
/** Comprueba que un valor va en un solo sentido, sin volver atrás. */
const oneWay = (film, key, sign) => {
  for (let k = 1; k < film.length; k++) assert.ok(sign * (film[k][key] - film[k - 1][key]) >= -1e-6, `${key}: de ${film[k - 1][key]} a ${film[k][key]}`);
};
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
const SOFT = [['basoa', 'goikoIbilgua'], ['lurzorua', 'hirigunea']];
const WALL = [['horma', 'lautada'], ['basoa', 'goikoIbilgua']];
/** Una partida en Gaur con dos piezas, ya acabada. */
async function playToday(options, { lang = 'eu', coast = false, plan = SOFT } = {}) {
  const visit = await chrome.visit(options, `?herria=${coast ? 'bakio' : 'tolosa'}`, true, listen, null, coast);
  const { page } = visit;
  await page.waitForFunction(() => !document.querySelector('#start').disabled && !window.ibaiari.rig.isFlying());
  await page.evaluate(([lang, plan]) => {
    document.querySelector(`[data-lang="${lang}"]`).click();
    document.querySelector('[data-rain="zaparrada"]').click();
    document.querySelector('#straight').click();
    for (const [type, zone] of plan) {
      const button = document.querySelector(`.bar [data-piece="${type}"]`);
      button.click();
      document.querySelector(`[data-zone="${zone}"]`).click();
      if (button.getAttribute('aria-pressed') === 'true') button.click();
    }
  }, [lang, plan]);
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
  test('al acabar 2100 no pasa nada raro: ni parpadeo, ni etiqueta, ni zoom; la ola dorada, las flechas y la cámara, como en Gaur', async (t) => {
    if (missing) return t.skip(missing);
    const { context, page, errors } = await playToday(DESK, { plan: WALL });
    // En Gaur, el control de siempre.
    assert.deepEqual(await segments(page), { names: ['Zure piezekin', 'Piezarik gabe'], pressed: ['with'] });
    assert.equal(await page.isVisible('#today-line'), false);
    const closing = async () => {
      await compared(page);
      await page.waitForTimeout(5500);
      return page.evaluate(() => window.film);
    };
    const now = await closing();
    await click(page, '#to-2100');
    await phase(page, 'rain');
    await page.evaluate(() => (window.film = []));
    const [today, future] = await page.evaluate(() => window.starts);
    assert.deepEqual([today.epoch, future.epoch], ['gaur', 'e2100']);
    assert.deepEqual([today.rain, future.rain], ['zaparrada', 'zaparrada']);
    assert.equal(future.pieces, today.pieces);
    await finish(page);
    const later = await closing();

    for (const film of [now, later]) {
      assert.ok(film.every(({ view }) => view === 'with'), 'el selector no se mueve solo');
      oneWay(film, 'ring', 1);
      oneWay(film, 'houses', 1);
      assert.ok(film.some(({ gold }) => gold > 0.5), 'la ola dorada');
      assert.equal(film.at(-1).gold, 0);
      assert.ok(film.some(({ arrows }) => arrows), 'las flechas río abajo');
      assert.equal(film.at(-1).arrows, false);
    }
    assert.ok(later.at(-1).ring > 0.79 && now.at(-1).ring < 0.11);
    // El mismo plano general, sin acercarse antes.
    const general = now.at(-1).away;
    assert.ok(Math.abs(later.at(-1).away - general) < 0.03 * general, `${general} y ${later.at(-1).away}`);
    assert.ok(Math.min(...later.map(({ away }) => away)) > 0.97 * Math.min(general, later[0].away), 'no se acerca');
    assert.equal(await page.locator('#year').count(), 0);
    assert.deepEqual(errors, []);
    await context.close();
  });

  test('a mano, el agua, el mar y las casas pasan juntos de 2100 a Gaur y vuelven en unos 0,8 s, sin saltos', async (t) => {
    if (missing) return t.skip(missing);
    const { context, page, errors } = await playBoth(DESK, { coast: true });
    await compared(page);
    await page.waitForTimeout(4000); // Que acabe de asentarse todo.
    const high = await look(page);
    assert.ok(high.ring > 0.79 && high.sea > 0 && high.houses > 0, JSON.stringify(high));

    /** Un cambio entero: a la vez, a su ritmo y sin saltos. */
    const check = (film, sign) => {
      for (const key of ['ring', 'sea', 'houses']) oneWay(film, key, sign);
      for (const { ring, sea } of film) assert.ok(Math.abs(ring / high.ring - sea / high.sea) < 0.01, `agua a ${ring} y mar a ${sea}`);
      const moving = film.filter(({ ring }) => ring > 0.001 && ring < high.ring - 0.001);
      assert.ok(moving.length >= 6, `${moving.length} fotogramas a medias`);
      const steps = film.slice(1).map((one, k) => ({ part: Math.abs(one.ring - film[k].ring) / high.ring, dt: Math.min(0.05, (one.at - film[k].at) / 1000) }));
      assert.ok(Math.max(...steps.map(({ part }) => part)) < 0.07, 'sin saltos');
      const seconds = steps.filter(({ part }) => part > 1e-4).reduce((sum, { dt }) => sum + dt, 0);
      assert.ok(seconds > 0.7 && seconds < 0.95, `${seconds} s`);
    };
    const down = await filmed(page, 'today');
    check(down, -1);
    const low = down.at(-1);
    assert.deepEqual([low.ring, low.sea, low.view], [0, 0, 'today']);
    assert.ok(low.houses > 0 && low.houses < high.houses, `${low.houses} y ${high.houses} casas`);
    const up = await filmed(page, 'with');
    check(up, 1);
    assert.deepEqual([up.at(-1).ring, up.at(-1).sea, up.at(-1).houses, up.at(-1).view], [high.ring, high.sea, high.houses, 'with']);
    assert.ok([...down, ...up].every(({ gold, away }) => gold === 0 && Math.abs(away - high.away) < 0.05 * high.away), `ni brillos ni zoom: ${JSON.stringify([high, down[0], down.at(-1), up.at(-1)])}`);

    // Cambiar de idea a medio camino da la vuelta desde donde está.
    await page.evaluate(() => (window.film = []));
    await choose(page, 'today');
    await page.waitForFunction(() => window.look().ring < 0.5);
    await choose(page, 'with');
    await page.waitForTimeout(1300);
    const turned = await page.evaluate(() => window.film);
    assert.ok(Math.min(...turned.map(({ ring }) => ring)) > 0, 'no llega a Gaur');
    for (let k = 1; k < turned.length; k++) assert.ok(Math.abs(turned[k].ring - turned[k - 1].ring) < 0.07 * high.ring);
    assert.deepEqual([turned.at(-1).ring, turned.at(-1).sea], [high.ring, high.sea]);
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
      await compared(page);
      await page.waitForTimeout(4000);
      assert.ok(await page.isVisible('#today-line'));
      assert.equal(await text(page, '#today-line'), line);
      assert.deepEqual(await segments(page), { names, pressed: ['with'] });
      const high = await look(page);

      const today = (await filmed(page, 'today')).at(-1);
      assert.deepEqual((await segments(page)).pressed, ['today']);
      assert.match(await text(page, '[data-view="today"] .part'), /7,4/);

      // Mantener «sin piezas» desde Gaur lo enseña al instante, con el mar de 2100, y soltar devuelve a Gaur, también al instante.
      const { x, y, width, height } = await page.locator('[data-view="without"]').boundingBox();
      await page.mouse.move(x + width / 2, y + height / 2);
      await page.mouse.down();
      const without = await look(page);
      assert.deepEqual([without.view, without.ring, without.sea], ['without', high.ring, high.sea]);
      assert.ok(without.houses > high.houses);
      await page.waitForTimeout(400);
      await page.mouse.up();
      const back = await look(page);
      assert.deepEqual([back.view, back.ring, back.sea, back.houses], ['today', today.ring, today.sea, today.houses]);

      // Un toque corto lo deja fijo; y de ahí se vuelve a 2100 con las mismas casas.
      await page.mouse.down();
      await page.mouse.up();
      await page.waitForTimeout(1300);
      const fixed = await look(page);
      assert.deepEqual([fixed.view, fixed.sea, fixed.houses], ['without', high.sea, without.houses]);
      const again = (await filmed(page, 'with')).at(-1);
      assert.deepEqual([again.view, again.ring, again.sea, again.houses], ['with', high.ring, high.sea, high.houses]);

      // Volver a las piezas desde Gaur devuelve el mar a 2100, y repetir conserva la referencia.
      await filmed(page, 'today');
      await click(page, '#replay');
      await page.waitForFunction((sea) => Math.abs(window.look().sea - sea) < 1e-4, high.sea);
      await begin(page);
      await finish(page);
      await compared(page);
      assert.deepEqual(await segments(page), { names, pressed: ['with'] });
      assert.deepEqual(errors, []);
      await context.close();
    });
  }

  test('con movimiento reducido el cambio es inmediato', async (t) => {
    if (missing) return t.skip(missing);
    const { context, page, errors } = await playBoth({ ...DESK, reducedMotion: 'reduce' }, { coast: true });
    await compared(page);
    await page.waitForTimeout(2500);
    const high = await look(page);
    assert.equal(await text(page, '#today-line'), '2100 · Gaur % 7,4 zen');
    const today = await choose(page, 'today');
    assert.deepEqual([today.view, today.ring, today.sea], ['today', 0, 0]);
    assert.ok(today.houses > 0 && today.houses < high.houses);
    const back = await choose(page, 'with');
    assert.deepEqual([back.view, back.ring, back.sea, back.houses], ['with', high.ring, high.sea, high.houses]);
    await page.waitForTimeout(500);
    assert.deepEqual(await look(page), back, 'y ahí se queda');
    assert.deepEqual(errors, []);
    await context.close();
  });

  test('si la comparación sin piezas llega con Gaur a la vista, no le pone encima la ola dorada ni las flechas de 2100', async (t) => {
    if (missing) return t.skip(missing);
    const { context, page, errors } = await playToday(DESK, { plan: WALL });
    await page.evaluate(() => (window.holding = true));
    await click(page, '#to-2100');
    await phase(page, 'rain');
    await finish(page);
    await page.waitForFunction(() => window.held.length > 0);
    await filmed(page, 'today');
    await page.evaluate(() => {
      window.film = [];
      for (const release of window.held) release();
    });
    await compared(page);
    await page.waitForTimeout(1500);
    const film = await page.evaluate(() => window.film);
    assert.ok(film.length > 5 && film.every(({ view, gold, arrows }) => view === 'today' && gold === 0 && !arrows), JSON.stringify([film.length, film[0], film.at(-1)]));
    assert.deepEqual(errors, []);
    await context.close();
  });

  for (const [name, options] of Object.entries({ PC, PHONE, SMALL, NARROW, SIDEWAYS })) {
    test(`en ${name} los tres segmentos caben, con la tarjeta abierta y plegada`, async (t) => {
      if (missing) return t.skip(missing);
      const { context, page, errors } = await playBoth(options);
      await compared(page);
      await page.waitForTimeout(300);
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
    assert.equal(await page.isVisible('#today-line'), false);
    assert.deepEqual((await segments(page)).names, ['Zure piezekin', 'Piezarik gabe']);
    assert.deepEqual(errors, []);
    await context.close();
  });

  test('en otro municipio no queda nada, aunque se cambie a medio camino entre Gaur y 2100', async (t) => {
    if (missing) return t.skip(missing);
    const { context, page, errors, loaded } = await playBoth(DESK);
    await choose(page, 'today');
    await click(page, '#town-pill');
    await page.click('#town-random');
    await page.waitForFunction(() => window.ibaiari.world().town.id !== 'tolosa');
    await loaded();
    const { ring, houses } = await look(page);
    assert.deepEqual([ring, houses], [0, 0]);
    await page.waitForFunction(() => !document.querySelector('#start').disabled);
    await page.evaluate(() => {
      document.querySelector('#straight').click();
      document.querySelector('[data-rain="zaparrada"]').click();
      document.querySelector('[data-epoch="e2100"]').click();
    });
    await begin(page);
    await finish(page);
    await compared(page);
    assert.equal(await page.isVisible('#today-line'), false);
    assert.deepEqual(errors, []);
    await context.close();
  });
});
