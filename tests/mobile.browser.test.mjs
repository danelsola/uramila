/** La maqueta con dedos de verdad en el Chrome instalado: vistas, gestos, ajuste de las piezas y barra al pie. */
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { readFileSync } from 'node:fs';
import { launch, NARROW, PC, PHONE, SIDEWAYS, SMALL } from './browser.mjs';

const TEXTS = JSON.parse(readFileSync(new URL('../src/i18n/UI-TEXTOS-EU-ES.json', import.meta.url), 'utf8'));

let chrome;
let missing = false;
before(async () => {
  chrome = await launch();
  if (!chrome) missing = 'No hay Chrome instalado';
});
after(() => chrome?.close());

/** Uno o dos dedos que se arrastran de `from` a `to`. */
async function fingers(page) {
  const cdp = await page.context().newCDPSession(page);
  const send = (type, points) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
  return async (from, to, steps = 8) => {
    for (let k = 1; k <= from.length; k++) await send('touchStart', from.slice(0, k));
    for (let k = 1; k <= steps; k++) {
      await send('touchMove', from.map(([x, y], i) => [x + ((to[i][0] - x) * k) / steps, y + ((to[i][1] - y) * k) / steps]));
      await page.waitForTimeout(20);
    }
    await send('touchEnd', []);
  };
}

/** Una cámara del juego sobre su propio lienzo, para medir ángulos sin mirar píxeles. */
const mountRig = (page) =>
  page.evaluate(async () => {
    const { PerspectiveCamera } = await import('/@id/three');
    const { createCameraRig } = await import('/src/scene/controls.ts');
    const canvas = Object.assign(document.createElement('canvas'), { id: 'probe' });
    canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:9999;touch-action:none';
    document.body.append(canvas);
    const camera = new PerspectiveCamera(32, innerWidth / innerHeight, 0.1, 200);
    const rig = createCameraRig(camera, canvas, () => false);
    rig.frameTown({ azimuth: 150, rim: 0.8 }, false);
    let centre = null;
    window.probe = {
      rig,
      run: (seconds) => {
        for (let t = 0; t < seconds - 1e-6; t += 0.05) rig.update(0.05);
      },
      look: () => {
        const forward = camera.getWorldDirection(camera.position.clone());
        const reach = -(camera.position.y + 0.1) / forward.y;
        centre = camera.position.clone().addScaledVector(forward, reach);
        const degrees = (angle) => Math.round((angle * 1800) / Math.PI) / 10;
        return { tilt: degrees(Math.asin(-forward.y)), turn: degrees(rig.bearing()), far: reach, x: centre.x, z: centre.z };
      },
    };
  });
const look = (page, run = 0) => page.evaluate((run) => (window.probe.run(run), window.probe.look()), run);
const stance = (page, name) => page.evaluate((name) => window.probe.rig.setStance(name), name);
const near = (a, b, margin = 0.3) => assert.ok(Math.abs(a - b) <= margin, `${a} no es ${b}`);

/** Entra en la colocación de un pueblo, sin guía. */
async function toBoard(options) {
  const visit = await chrome.visit(options, '?herria=ondarroa');
  await visit.page.waitForFunction(() => !document.querySelector('#start').disabled);
  await visit.page.click('#straight');
  await visit.page.waitForSelector('.bar [data-piece="basoa"]', { state: 'visible' });
  await visit.page.waitForTimeout(700);
  return visit;
}
/** Centro de la pieza que se ajusta, en la ventana. */
const ring = (page) =>
  page.evaluate(() => {
    const { left, top, width, height } = document.querySelector('#draft-ring').getBoundingClientRect();
    return [left + width / 2, top + height / 2];
  });
const apart = ([a, b], [c, d]) => Math.hypot(a - c, b - d);
const count = (page) => page.evaluate(() => document.querySelector('#counter').textContent.trim());

describe('maqueta con el dedo', { concurrency: 6 }, () => {
  test('cenital al colocar, travelling a 39° al llover y vuelta, sin cambiar el giro', async (t) => {
    if (missing) return t.skip(missing);
    const { context, page } = await chrome.visit(PHONE);
    await mountRig(page);
    const start = await look(page, 0.05);
    near(start.tilt, 42);
    await stance(page, 'board');
    const half = await look(page, 0.2);
    assert.ok(half.tilt > 45 && half.tilt < 62, `a medias: ${half.tilt}`);
    const board = await look(page, 0.3);
    near(board.tilt, 65);
    near(board.turn, start.turn);
    assert.ok(board.far < start.far * 0.95, 'más cerca que en el encuadre');
    await stance(page, 'storm');
    assert.ok((await look(page, 0.45)).tilt > 41, 'el travelling dura más de 0,45 s');
    near((await look(page, 0.3)).tilt, 39);
    await stance(page, 'board');
    near((await look(page, 0.5)).tilt, 65);
    await context.close();
  });

  test('con movimiento reducido, el cambio de vista es instantáneo', async (t) => {
    if (missing) return t.skip(missing);
    const { context, page } = await chrome.visit({ ...PHONE, reducedMotion: 'reduce' });
    await mountRig(page);
    await stance(page, 'board');
    near((await look(page, 0.05)).tilt, 65);
    await stance(page, 'storm');
    near((await look(page, 0.05)).tilt, 39);
    await context.close();
  });

  test('un dedo desplaza y dos solo acercan; la brújula sigue girando 90°', async (t) => {
    if (missing) return t.skip(missing);
    const { context, page } = await chrome.visit(PHONE);
    await mountRig(page);
    await stance(page, 'board');
    const touch = await fingers(page);
    const before = await look(page, 0.6);
    await touch([[200, 400]], [[140, 340]]);
    const panned = await look(page, 1);
    assert.ok(Math.hypot(panned.x - before.x, panned.z - before.z) > 0.3, 'un dedo desplaza');
    near(panned.tilt, before.tilt);
    near(panned.turn, before.turn);
    // Dos dedos que se separan mientras bajan y dan media vuelta: solo cuenta la separación.
    await touch([[160, 300], [230, 300]], [[290, 500], [90, 480]]);
    const pinched = await look(page, 1);
    assert.ok(pinched.far < panned.far * 0.8, `pellizco: de ${panned.far} a ${pinched.far}`);
    near(pinched.tilt, before.tilt);
    near(pinched.turn, before.turn);
    await page.evaluate(() => window.probe.rig.quarterTurn());
    near(Math.abs((await look(page, 0.6)).turn - before.turn) % 180, 90);
    await context.close();
  });

  test('con ratón no hay más vista que la de siempre', async (t) => {
    if (missing) return t.skip(missing);
    const { context, page } = await chrome.visit(PC);
    await mountRig(page);
    const start = await look(page, 0.05);
    for (const name of ['board', 'storm', 'open']) {
      await stance(page, name);
      assert.deepEqual(await look(page, 1), start);
    }
    await context.close();
  });

  for (const [held, phone] of [['390×844', PHONE], ['360×800', SMALL], ['844×390', SIDEWAYS]]) test(`en ${held}: tocar, arrastrar, confirmar y recolocar`, async (t) => {
    if (missing) return t.skip(missing);
    const { context, page, errors } = await toBoard(phone);
    const touch = await fingers(page);
    const { width, height } = page.viewportSize();
    const middle = [Math.round(width * 0.45), Math.round(height * 0.56)];

    // Sin piezas no hay nada que deshacer, y la barra es una sola franja con botones de 48 px.
    assert.equal(await page.isVisible('#undo'), false);
    assert.equal(await page.isVisible('#clear'), false);
    const bar = await page.evaluate(() => {
      const box = (element) => element.getBoundingClientRect();
      const chips = [...document.querySelectorAll('.bar [data-piece]')].map(box);
      return { height: innerHeight - box(document.querySelector('.bar')).top, chips: chips.map(({ width, height }) => [width, height]) };
    });
    assert.equal(bar.chips.length, 4);
    for (const [wide, high] of bar.chips) assert.ok(wide >= 48 && high >= 48, `${wide} × ${high}`);
    if (height > width) assert.ok(bar.height <= 120, `barra de ${bar.height} px`);

    // Tocar no pone la pieza: se queda para ajustarla, con sus botones.
    await page.tap('.bar [data-piece="basoa"]');
    await page.touchscreen.tap(...middle);
    await page.waitForSelector('#draft', { state: 'visible' });
    await page.waitForTimeout(400); // Ni el clic que inventa el navegador la confirma.
    assert.equal(await page.isVisible('#draft'), true);
    assert.equal(await page.isVisible('#undo'), false);
    assert.equal(await page.isVisible('#draft-turn'), false); // El bosque no se gira.
    for (const id of ['draft-place', 'draft-remove']) {
      const { width: wide, height: high } = await page.locator(`#${id}`).boundingBox();
      assert.ok(wide >= 48 && high >= 48, `${id}: ${wide} × ${high}`);
    }
    const first = await ring(page);
    assert.ok(apart(first, middle) < 12, `la pieza cae bajo el dedo: ${first}`);

    // Sobre ella, el dedo la mueve; lejos, mueve el mapa con ella encima.
    const shift = [36, 28];
    await touch([first], [[first[0] + shift[0], first[1] + shift[1]]]);
    await page.waitForTimeout(200);
    const second = await ring(page);
    assert.ok(apart(second, [first[0] + shift[0], first[1] + shift[1]]) < 14, `arrastrada a ${second}`);
    const far = [second[0] - 110, second[1] + 20];
    await touch([far], [[far[0] - 40, far[1] - 30]]);
    await page.waitForTimeout(900);
    const third = await ring(page);
    assert.ok(third[0] < second[0] - 15 && third[1] < second[1] - 10, `el mapa se mueve: de ${second} a ${third}`);
    await page.tap('#draft-place');
    await page.waitForSelector('#draft', { state: 'hidden' });
    assert.match(await count(page), /^1/);
    assert.equal(await page.isVisible('#undo'), true);

    // Una pieza puesta se reabre con un toque, se arrastra y se confirma: sigue siendo la misma.
    await page.touchscreen.tap(...third);
    await page.waitForSelector('#draft', { state: 'visible' });
    assert.ok(apart(await ring(page), third) < 6);
    await touch([third], [[third[0] + 30, third[1] + 24]]);
    await page.waitForTimeout(200);
    const fourth = await ring(page);
    await page.tap('#draft-place');
    assert.match(await count(page), /^1/);
    // Y con la cruz se quita.
    await page.touchscreen.tap(...fourth);
    await page.tap('#draft-remove');
    await page.waitForSelector('#draft', { state: 'hidden' });
    assert.equal(await page.isVisible('#undo'), false);

    // El muro sí se gira. Al llover con la pieza sin confirmar, cuenta.
    await page.tap('.bar [data-piece="horma"]');
    await page.touchscreen.tap(...middle);
    assert.equal(await page.isVisible('#draft-turn'), true);
    await page.tap('#draft-turn');
    assert.equal(await page.isVisible('#draft'), true);
    await page.tap('#start');
    await page.tap('#rain-go');
    await page.waitForSelector('#app[data-phase="rain"]', { state: 'attached' });
    assert.equal(await page.isVisible('#draft'), false);
    assert.match(await count(page), /^1/);
    await page.tap('#skip');
    await page.waitForSelector('#app[data-phase="result"]', { state: 'attached' });
    await page.tap('#replay');
    await page.waitForSelector('#app[data-phase="prep"]', { state: 'attached' });
    assert.deepEqual(errors, []);
    await context.close();
  });

  for (const [held, phone] of [['390×844', PHONE], ['360×800', SMALL], ['320×568', NARROW], ['844×390', SIDEWAYS]]) test(`en ${held}: cada pieza con su nombre corto, y la presa dice de dónde viene`, async (t) => {
    if (missing) return t.skip(missing);
    const { context, page, errors } = await toBoard(phone);
    const upright = phone.viewport.height > phone.viewport.width;
    for (const lang of ['eu', 'es']) {
      await page.evaluate((lang) => document.querySelector(`[data-lang="${lang}"]`).click(), lang);
      const labels = await page.evaluate(() =>
        [...document.querySelectorAll('.bar [data-piece]')].map((button) => {
          const [chip, name, icon] = [button, button.querySelector('.short'), button.querySelector('svg')].map((element) => element.getBoundingClientRect());
          const inside = name.left >= chip.left && name.right <= chip.right && name.bottom <= chip.bottom && name.top >= icon.bottom - 1;
          return { text: button.querySelector('.short').textContent, inside, size: parseFloat(getComputedStyle(button.querySelector('.short')).fontSize) };
        }),
      );
      assert.deepEqual(labels.map(({ text }) => text), lang === 'eu' ? ['Basoa', 'Presa', 'Lurzorua', 'Horma'] : ['Bosque', 'Presa', 'Suelo', 'Muro']);
      for (const { text, inside, size } of labels) assert.ok(inside && size >= 11, text);
      // También con piezas puestas, la barra sigue siendo baja: la aclaración cabe entera sin empujarla.
      for (const pieces of [0, 1]) {
        await page.evaluate((pieces) => {
          const pick = (type) => document.querySelector(`.bar [data-piece="${type}"]`).click();
          document.querySelector('#clear').click();
          if (pieces) {
            pick('basoa');
            document.querySelector('[data-zone="goikoIbilgua"]').click();
          }
          if (document.querySelector('.bar [data-piece="presa"]').getAttribute('aria-pressed') !== 'true') pick('presa');
        }, pieces);
        assert.match(await count(page), new RegExp(`^${pieces}`));
        assert.ok(await page.isVisible('#tray-line'));
        assert.equal(await page.innerHTML('#tray-line'), TEXTS[lang].jokoa.erretilua.presa);
        const { height } = await page.locator('.bar').boundingBox();
        if (upright && phone !== NARROW) assert.ok(height <= 120, `barra de ${height} px con ${pieces}`);
      }
    }
    assert.equal(TEXTS.eu.jokoa.erretilua.presa, '<strong>Egurrezko presa</strong>: erreka-buruan (Erresuma Batuko eta Europa erdialdeko eredua, ez Euskadin)');
    assert.equal(TEXTS.es.jokoa.erretilua.presa, '<strong>Presa de madera</strong>: en cabecera (modelo de Reino Unido y Centroeuropa, no en Euskadi)');
    assert.deepEqual(errors, []);
    await context.close();
  });

  for (const [held, phone] of [['390×844', PHONE], ['360×800', SMALL]]) test(`en ${held}, el aviso de URA sin zonas inundables ocupa menos del 30 %`, async (t) => {
    if (missing) return t.skip(missing);
    const { context, page, errors } = await chrome.visit(phone, '', false);
    await page.click('#play');
    await page.click('#town-pill');
    await page.locator('#towns').press('Escape');
    await page.waitForSelector('#guided-blank', { state: 'visible' });
    const { height } = await page.locator('#guided').boundingBox();
    assert.ok(height < phone.viewport.height * 0.3, `${height} px`);
    // El aviso y el descargo siguen enteros, en la misma caja; la leyenda repetida solo se oye.
    const [blank, note, line] = await page.evaluate(() =>
      ['#guided-blank', '#guided .map-note', '#guided-line'].map((which) => {
        const element = document.querySelector(which);
        const { top, bottom, height } = element.getBoundingClientRect();
        return { top, bottom, height, whole: element.scrollHeight <= element.clientHeight, text: element.textContent };
      }),
    );
    assert.ok(Math.abs(note.top - blank.bottom) < 1 && blank.whole && note.whole);
    assert.ok(line.height <= 1 && line.text.length > 0);
    assert.equal(await page.isVisible('#guided-blank a[href^="https://opendata.euskadi.eus"]'), true);
    assert.deepEqual(errors, []);
    await context.close();
  });
});
