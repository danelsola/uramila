/** El vuelo de bienvenida en el Chrome instalado: cuándo sale, cuándo no y cómo se corta (véase `browser.mjs`). */
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { launch, PC, PHONE } from './browser.mjs';

/** Lado de la maqueta entre dos. */
const HALF = 5;

let chrome;
let missing = false;
before(async () => {
  chrome = await launch();
  if (!chrome) missing = 'No hay Chrome instalado';
});
after(() => chrome?.close());

/** Cuenta los vuelos fotograma a fotograma y apunta los que haya bajo la portada o con lluvia. */
const count = () => {
  window.flights = 0;
  window.misplaced = 0;
  let was = false;
  const look = () => {
    const now = window.ibaiari?.rig.isFlying() ?? false;
    if (now && !was) window.flights++;
    const rain = document.querySelector('#app')?.dataset.phase === 'rain';
    if (now && (rain || document.querySelector('#title-screen').classList.contains('open'))) window.misplaced++;
    was = now;
    requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
};
const enter = (options, query) => chrome.visit(options, query, true, count);
const flights = (page) => page.evaluate(() => [window.flights, window.misplaced]);
const flying = (page) => page.waitForFunction(() => window.ibaiari.rig.isFlying());
const landed = (page) => page.waitForFunction(() => window.flights > 0 && !window.ibaiari.rig.isFlying());
/** Giro y altura en grados, y distancia al centro de la maqueta. */
const look = (page) =>
  page.evaluate(() => {
    const { camera, rig } = window.ibaiari;
    const forward = camera.getWorldDirection(camera.position.clone());
    const { x, y, z } = camera.position;
    const degrees = (angle) => (angle * 180) / Math.PI;
    return { turn: degrees(rig.bearing()), tilt: degrees(Math.asin(-forward.y)), far: Math.hypot(x, y + 0.1, z), at: [x, y, z] };
  });
/** Espera a que la cámara deje de moverse, por pocos fotogramas que haya. */
const still = async (page) => {
  await page.evaluate(() => (window.rest = undefined));
  await page.waitForFunction(() => {
    const { position } = window.ibaiari.camera;
    const { rest, frames = 0 } = window;
    window.frames = rest?.distanceTo(position) < 1e-4 ? frames + 1 : 0;
    window.rest = position.clone();
    return window.frames > 8;
  });
};
const near = (a, b, margin = 0.3) => assert.ok(Math.abs(a - b) <= margin, `${a} no es ${b}`);
const apart = (a, b) => Math.hypot(...a.map((v, k) => v - b[k]));
/** El encuadre de siempre: el que deja `R`. */
const framed = async (page) => {
  await page.keyboard.press('r');
  await page.waitForTimeout(150);
  // La tecla se atiende en el fotograma siguiente, que con el equipo cargado puede tardar más.
  await page.evaluate(async () => {
    for (let k = 0; k < 3; k++) await new Promise(requestAnimationFrame);
  });
  return look(page);
};
/** Espera a mitad del vuelo, cuando más corre. */
const midway = async (page) => {
  await flying(page);
  const start = (await look(page)).at;
  await page.waitForFunction(([x, y, z]) => window.ibaiari.camera.position.distanceTo({ x, y, z }) > 3, start);
  assert.equal(await page.evaluate(() => window.ibaiari.rig.isFlying()), true);
};

describe('vuelo de bienvenida', { concurrency: 5 }, () => {
  for (const [held, options] of [['PC', PC], ['móvil', PHONE]]) test(`en ${held}: sale con cada pueblo nuevo, aterriza en su encuadre y no se repite al reintentar`, async (t) => {
    if (missing) return t.skip(missing);
    const { context, page, errors, loaded } = await enter(options, '?herria=tolosa');
    await landed(page);
    await page.waitForTimeout(100);
    const end = await look(page);
    assert.ok(apart(end.at, (await framed(page)).at) < 1e-6, 'aterriza en el encuadre exacto');
    near(end.tilt, 42);
    assert.deepEqual(await flights(page), [1, 0]);

    // Una partida entera y otra vez a empezar en el mismo pueblo.
    await page.click('#straight');
    await page.click('.bar [data-piece="basoa"]');
    await page.waitForTimeout(700); // Recién cambiado de paso, el botón de la lluvia aún no responde.
    await still(page);
    const { width, height } = page.viewportSize();
    if (options === PHONE) {
      await page.touchscreen.tap(width / 2, height * 0.56);
      await page.tap('#draft-place');
    } else await page.mouse.click(width / 2, height * 0.56);
    await page.click('#start');
    if (options === PHONE) await page.tap('#rain-go');
    await page.click('#skip');
    await page.click('#replay');
    await page.waitForSelector('#app[data-phase="prep"]', { state: 'attached' });
    await page.waitForTimeout(500);
    assert.deepEqual(await flights(page), [1, 0]);

    // Elegir el que ya se ve no lo carga otra vez; uno al azar, sí.
    await page.click('#town-pill');
    await page.locator('#town-chips button', { hasText: 'Tolosa' }).click();
    await page.waitForTimeout(300);
    assert.deepEqual(await flights(page), [1, 0]);
    await page.click('#town-pill');
    await page.click('#town-random');
    await page.waitForFunction(() => new URLSearchParams(location.search).get('herria') !== 'tolosa');
    await loaded();
    await page.waitForFunction(() => window.flights === 2 && !window.ibaiari.rig.isFlying());
    near((await look(page)).tilt, 42);
    assert.deepEqual(errors, []);
    await context.close();
  });

  /** Cuándo echa a volar y si ya están las casas. Hasta entonces espera en la vista de salida. */
  const takeOff = () => {
    let from = null;
    const look = () => {
      const { rig, camera, scene } = window.ibaiari ?? {};
      if (rig?.isFlying()) {
        from ??= { at: camera.position.clone(), time: performance.now() };
        if (camera.position.distanceTo(from.at) > 0.02) {
          let housed = false;
          scene.traverse(({ geometry }) => (housed ||= Boolean(geometry?.attributes.aState)));
          return void (window.tookOff = { housed, waited: performance.now() - from.time });
        }
      }
      requestAnimationFrame(look);
    };
    look();
  };
  for (const [name, ms, housed] of [['espera a que estén las casas', 2500, true], ['si las casas tardan demasiado, sale igual', 9000, false]]) {
    test(name, async (t) => {
      if (missing) return t.skip(missing);
      const { context, page, errors } = await chrome.visit(PC, '?herria=tolosa', true, takeOff, { layer: 'RED_TRANS', ms });
      const seen = await (await page.waitForFunction(() => window.tookOff)).jsonValue();
      assert.equal(seen.housed, housed);
      if (!housed) assert.ok(seen.waited > 2000 && seen.waited < 4500, `ha esperado ${seen.waited} ms`);
      // En los dos casos acaba en su encuadre y las casas terminan por llegar.
      await page.waitForFunction(() => !window.ibaiari.rig.isFlying());
      await page.waitForFunction(() => {
        let there = false;
        window.ibaiari.scene.traverse(({ geometry }) => (there ||= Boolean(geometry?.attributes.aState)));
        return there;
      });
      assert.deepEqual(errors, []);
      await context.close();
    });
  }

  test('si cambia el tamaño de la ventana mientras espera, la cámara no se mueve y aterriza en el encuadre nuevo', async (t) => {
    if (missing) return t.skip(missing);
    const { context, page, errors } = await chrome.visit(PC, '?herria=tolosa', true, count, { layer: 'RED_TRANS', ms: 2500 });
    await flying(page);
    await page.evaluate(async () => {
      const { camera, rig } = window.ibaiari;
      const canvas = document.querySelector('#maketa');
      for (let k = 0; k < 3; k++) await new Promise(requestAnimationFrame);
      const before = camera.position.clone();
      const { clientWidth } = canvas;
      // Se avisa después que al juego, en la misma vuelta: antes de que otro fotograma pueda corregir la cámara.
      new ResizeObserver(() => {
        if (canvas.clientWidth !== clientWidth) window.resized ??= { flying: rig.isFlying(), moved: camera.position.distanceTo(before) };
      }).observe(canvas);
    });
    await page.setViewportSize({ width: 1100, height: 900 });
    const resized = await (await page.waitForFunction(() => window.resized)).jsonValue();
    assert.equal(resized.flying, true);
    assert.ok(resized.moved < 1e-6, `la cámara salta ${resized.moved}`);
    await landed(page);
    await page.waitForTimeout(100);
    const end = (await look(page)).at;
    assert.ok(apart(end, (await framed(page)).at) < 1e-6, 'aterriza en el encuadre de la ventana nueva');
    assert.deepEqual(errors, []);
    await context.close();
  });

  test('con la portada encima espera, y al cerrarla sale una sola vez, con el pueblo entero a la vista', async (t) => {
    if (missing) return t.skip(missing);
    const { context, page, errors } = await enter(PC, '');
    await page.waitForTimeout(600);
    assert.deepEqual(await flights(page), [0, 0]);
    await page.click('#play');
    await flying(page);
    const start = await look(page);
    assert.ok(start.at[1] > 6 && start.far > 2 * HALF, `empieza en la vista general: ${start.at}`);
    // La guía sigue su curso mientras tanto.
    await page.waitForSelector('#app[data-tour="1"]', { state: 'attached' });
    await landed(page);
    const end = (await look(page)).at;
    assert.ok(apart(end, (await framed(page)).at) < 1e-6);
    await page.click('#home');
    await page.click('#play');
    await page.waitForTimeout(400);
    assert.deepEqual(await flights(page), [1, 0]);
    assert.deepEqual(errors, []);
    await context.close();
  });

  test('un arrastre, la rueda o una tecla de cámara lo paran donde está y mandan desde ahí', async (t) => {
    if (missing) return t.skip(missing);
    for (const [name, go] of [
      ['arrastre', async (page) => {
        await page.mouse.down();
        await page.mouse.move(724, 450, { steps: 2 });
      }],
      ['rueda', (page) => page.mouse.wheel(0, -40)],
      ['tecla', (page) => page.keyboard.press('ArrowLeft')],
    ]) {
      const { context, page } = await enter(PC, '?herria=tolosa');
      await page.mouse.move(720, 450);
      await midway(page);
      // Lo que se mueve la cámara entre el último fotograma del vuelo y el primero sin él.
      await page.evaluate(() => {
        const { rig, camera } = window.ibaiari;
        let last = camera.position.clone();
        const step = () => {
          const jump = camera.position.distanceTo(last);
          if (!rig.isFlying()) return void (window.jump = jump);
          last = camera.position.clone();
          requestAnimationFrame(step);
        };
        step();
      });
      await go(page);
      assert.equal(await page.evaluate(() => window.ibaiari.rig.isFlying()), false, name);
      await page.waitForFunction(() => window.jump !== undefined);
      assert.ok((await page.evaluate(() => window.jump)) < 1.5, name);
      await page.mouse.up();
      await still(page);
      const rest = (await look(page)).at;
      await page.waitForTimeout(300);
      assert.ok(apart((await look(page)).at, rest) < 0.02, `${name}: el vuelo no sigue`);
      assert.ok(apart(rest, (await framed(page)).at) > 1, `${name}: la cámara se queda donde la dejó el jugador`);
      assert.deepEqual(await flights(page), [1, 0]);
      await context.close();
    }
  });

  test('un clic suelto en la maqueta lo salta y va al encuadre', async (t) => {
    if (missing) return t.skip(missing);
    const { context, page } = await enter(PC, '?herria=tolosa');
    await midway(page);
    await page.mouse.click(720, 450);
    assert.equal(await page.evaluate(() => window.ibaiari.rig.isFlying()), false);
    await still(page);
    const end = (await look(page)).at;
    assert.ok(apart(end, (await framed(page)).at) < 1e-3);
    await context.close();
  });

  test('una tecla de cámara manda también durante el aterrizaje', async (t) => {
    if (missing) return t.skip(missing);
    const { context, page } = await enter(PC, '?herria=tolosa');
    await midway(page);
    // En la misma vuelta del navegador, para que la tecla llegue con el aterrizaje recién empezado.
    const turns = await page.evaluate(async () => {
      const { rig } = window.ibaiari;
      const key = (type) => window.dispatchEvent(new KeyboardEvent(type, { key: 'ArrowRight', bubbles: true }));
      const frames = async (n) => {
        for (let k = 0; k < n; k++) await new Promise(requestAnimationFrame);
        return rig.bearing();
      };
      document.querySelector('#town-pill').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      key('keydown');
      const held = [rig.isFlying(), await frames(2), await frames(12)];
      key('keyup');
      return held;
    });
    assert.equal(turns[0], false);
    assert.ok(turns[2] > turns[1] + 0.02, `gira con la tecla: de ${turns[1]} a ${turns[2]}`);
    await still(page);
    const rest = (await look(page)).at;
    assert.ok(apart(rest, (await framed(page)).at) > 1, 'no sigue hacia el encuadre');
    await context.close();
  });

  test('en móvil, «Piezak jarri» lo corta y pasa al tablero con el giro del pueblo; después, el travelling', async (t) => {
    if (missing) return t.skip(missing);
    const { context, page, errors } = await enter(PHONE, '?herria=tolosa');
    await midway(page);
    await page.tap('#straight');
    assert.equal(await page.evaluate(() => window.ibaiari.rig.isFlying()), false);
    await page.waitForSelector('.bar [data-piece="basoa"]', { state: 'visible' });
    await still(page);
    const board = await look(page);
    near(board.tilt, 65);
    await page.waitForFunction(() => !document.querySelector('#start').disabled);
    await page.tap('#start');
    await page.tap('#rain-go');
    await page.waitForSelector('#app[data-phase="rain"]', { state: 'attached' });
    // Baja hasta 39°. Medio segundo después sale la cámara narrativa, que va a 40° y, en su primera parada, con el mismo giro:
    // el margen la incluye, porque con el equipo cargado puede empezar antes de que se mida.
    const turn = await (await page.waitForFunction(() => {
      const { camera, rig } = window.ibaiari;
      const tilt = (Math.asin(-camera.getWorldDirection(camera.position.clone()).y) * 180) / Math.PI;
      return Math.abs(tilt - 39) < 1.2 && { turn: (rig.bearing() * 180) / Math.PI };
    })).jsonValue();
    near(turn.turn, board.turn);
    near(board.turn, (await framed(page)).turn);
    assert.deepEqual(await flights(page), [1, 0]);
    assert.deepEqual(errors, []);
    await context.close();
  });

  test('en móvil, un dedo que desplaza lo para; al ir a las piezas, el giro es el del pueblo', async (t) => {
    if (missing) return t.skip(missing);
    const { context, page } = await enter(PHONE, '?herria=tolosa');
    await midway(page);
    const cdp = await context.newCDPSession(page);
    const send = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
    await send('touchStart', { x: 200, y: 400 });
    assert.equal(await page.evaluate(() => window.ibaiari.rig.isFlying()), false);
    for (const y of [410, 420, 430, 440]) await send('touchMove', { x: 200, y });
    await send('touchEnd');
    await page.waitForTimeout(250); // Un toque pegado al final de un arrastre lo descarta el propio Chrome.
    await page.tap('#straight');
    await still(page);
    const board = await look(page);
    near(board.tilt, 65);
    near(board.turn, (await framed(page)).turn);
    await context.close();
  });

  for (const [held, options] of [['PC', PC], ['móvil', PHONE]]) test(`en ${held} va del pueblo entero a la cabecera, baja el valle por encima del río, sin tocar el terreno, y al final se eleva`, async (t) => {
    if (missing) return t.skip(missing);
    const { context, page, errors } = await enter(options, '?herria=tolosa');
    await landed(page);
    const path = await page.evaluate(async () => {
      const { rig, camera, world } = window.ibaiari;
      const { route } = world();
      const start = performance.now();
      rig.flyOver(route);
      const seen = [];
      while (rig.isFlying()) {
        await new Promise(requestAnimationFrame);
        const { x, y, z } = camera.position;
        const inside = Math.max(Math.abs(x), Math.abs(z)) < 5;
        const away = Math.min(...route.course.map(([u, v]) => Math.hypot((u - 0.5) * 10 - x, (v - 0.5) * 10 - z)));
        seen.push({ t: (performance.now() - start) / 1000, y, air: inside ? y - route.heightAt(x, z) : 9, away });
      }
      return seen;
    });
    const { t: seconds } = path.at(-1);
    assert.ok(seconds > 3.9 && seconds < 4.8, `dura ${seconds} s`);
    assert.ok(Math.min(...path.map(({ air }) => air)) > 0.85, 'sin tocar el terreno');
    const rest = path.filter(({ t }) => t < 0.3);
    assert.ok(Math.max(...rest.map(({ y }) => Math.abs(y - rest[0].y))) < 0.1 * rest[0].y, 'un respiro antes de bajar');
    const valley = path.filter(({ t }) => t > 1.5 && t < 0.5 * seconds);
    assert.ok(valley.length > 0 && Math.max(...valley.map(({ away }) => away)) < 2, 'va sobre el río');
    const low = Math.min(...valley.map(({ y }) => y));
    assert.ok(rest[0].y > 2 * low && path.at(-1).y > 2 * low, 'empieza y acaba arriba');
    assert.deepEqual(errors, []);
    await context.close();
  });

  test('cualquier tecla lo salta y va al encuadre', async (t) => {
    if (missing) return t.skip(missing);
    const { context, page } = await enter(PC, '?herria=tolosa');
    await midway(page);
    await page.keyboard.press('a');
    assert.equal(await page.evaluate(() => window.ibaiari.rig.isFlying()), false);
    await still(page);
    const end = (await look(page)).at;
    assert.ok(apart(end, (await framed(page)).at) < 1e-3);
    await context.close();
  });

  for (const [held, options] of [['PC', PC], ['móvil', PHONE]]) test(`con movimiento reducido no hay vuelo en ${held}`, async (t) => {
    if (missing) return t.skip(missing);
    const { context, page, loaded } = await enter({ ...options, reducedMotion: 'reduce' }, '?herria=tolosa');
    const first = (await look(page)).at;
    await page.waitForTimeout(500);
    assert.ok(apart((await look(page)).at, first) < 1e-9); // Quieta desde el principio.
    assert.ok(apart(first, (await framed(page)).at) < 1e-6);
    await page.click('#town-pill');
    await page.click('#town-random');
    await page.waitForFunction(() => new URLSearchParams(location.search).get('herria') !== 'tolosa');
    await loaded();
    await page.waitForTimeout(300);
    assert.deepEqual(await flights(page), [0, 0]);
    await context.close();
  });
});
