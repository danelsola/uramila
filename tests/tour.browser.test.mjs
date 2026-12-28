/**
 * La primera partida guiada, jugada en el Chrome instalado. La red va simulada (un valle liso con su río y su
 * casco), así que no depende de los servicios de mapas. Sin Chrome, estas pruebas se saltan.
 */
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { crc32, deflateSync } from 'node:zlib';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

/** PNG de `size` x `size` con el color RGBA que diga `paint` para cada píxel. */
function png(size, paint) {
  const rows = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) rows.set(paint(x / size, y / size), y * (size * 4 + 1) + 1 + x * 4);
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const ends = Buffer.alloc(8);
    ends.writeUInt32BE(data.length, 0);
    ends.writeUInt32BE(crc32(body), 4);
    return Buffer.concat([ends.subarray(0, 4), body, ends.subarray(4)]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 6], 8);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const CLEAR = [0, 0, 0, 0];
const INK = [90, 90, 90, 255];
const inTown = (x, y) => Math.hypot(x - 0.5, y - 0.5) < 0.12;
/** Terreno a 30 m: 32768 + 30 en formato Terrarium. */
const TILE = png(512, () => [128, 30, 0, 255]);
const RIVER = png(256, (_, y) => (Math.abs(y - 0.42) < 0.008 ? [0, 92, 230, 255] : CLEAR));
const TOWN = png(256, (x, y) => (inTown(x, y) ? INK : CLEAR));
const FLOOD = png(256, (_, y) => (Math.abs(y - 0.42) < 0.04 ? [255, 85, 0, 255] : CLEAR));
const NOTHING = png(256, () => CLEAR);

const layer = (url) => {
  if (url.includes('mapterhorn')) return TILE;
  if (url.includes('inundabilidad')) return FLOOD;
  if (url.includes('LAYERS=has_rios')) return RIVER;
  if (url.includes('EDI_') || url.includes('RED_TRANS')) return TOWN;
  return NOTHING;
};

let dev;
let browser;
let missing = false;

before(async () => {
  browser = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu'] }).catch(() => null);
  if (!browser) {
    missing = 'No hay Chrome instalado';
    return;
  }
  const root = fileURLToPath(new URL('..', import.meta.url));
  dev = await createServer({ root, server: { port: 0, host: '127.0.0.1', hmr: false }, logLevel: 'error' });
  await dev.listen();
});
after(async () => {
  await browser?.close();
  await dev?.close();
});

/** Más de lo que espera la guía desde que la maqueta se queda quieta. */
const SETTLED_MS = 800;
const PC = { viewport: { width: 1440, height: 900 } };
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
const NARROW = { ...PHONE, viewport: { width: 320, height: 568 } };
const SIDEWAYS = { ...PHONE, viewport: { width: 844, height: 390 } };

async function visit(options = PC, query = '') {
  const context = await browser.newContext(options);
  // Con la malla ligera la tormenta se calcula en una fracción del tiempo; la guía es la misma.
  await context.addInitScript(() => Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 2 }));
  await context.route(/^https:/, (route) =>
    route.fulfill({ body: layer(route.request().url()), contentType: 'image/png', headers: { 'access-control-allow-origin': '*' } }),
  );
  const page = await context.newPage();
  page.setDefaultTimeout(40000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${dev.httpServer.address().port}/${query}`);
  const loaded = () => page.waitForSelector('#app[data-phase="prep"]:not(.switching)', { state: 'attached' });
  await loaded();
  return { context, page, errors, loaded };
}

/** Espera al paso y comprueba la frase, el halo entero, el aviso para lectores de pantalla y que la pastilla no tapa nada. */
async function step(page, n, halo) {
  await page.waitForSelector(`#app[data-tour="${n}"]`, { state: 'attached' });
  await page.waitForSelector('#tour', { state: 'visible' });
  // La portada se va con un fundido: hasta que acaba, sus botones siguen ahí.
  await page.waitForSelector('#title-screen', { state: 'hidden' });
  const got = await page.evaluate(() => {
    const box = (element) => element.getBoundingClientRect();
    const seen = (element) => element.checkVisibility({ visibilityProperty: true });
    const pill = box(document.querySelector('#tour'));
    const covered = [...document.querySelectorAll('#app button, .bar, .guided, .result')]
      .filter((element) => !element.closest('#tour') && seen(element))
      .filter((element) => {
        const { left, right, top, bottom } = box(element);
        return left < pill.right && right > pill.left && top < pill.bottom && bottom > pill.top;
      });
    const target = [...document.querySelectorAll('[data-halo]')].find(seen);
    // Quien recorta lo que sobresale tiene que dejar sitio al anillo.
    const cut = [];
    for (let around = target?.parentElement; around; around = around.parentElement) {
      if (getComputedStyle(around).overflow === 'visible') continue;
      const edge = parseFloat(getComputedStyle(target).getPropertyValue('--edge'));
      const [ring, frame] = [box(target), box(around)];
      const room = Math.min(ring.left - frame.left, ring.top - frame.top, frame.right - ring.right, frame.bottom - ring.bottom);
      if (!(room >= edge)) cut.push(around.id || around.className);
    }
    return {
      cut,
      text: document.querySelector('#tour-text').textContent,
      live: document.querySelector('#tour-live').textContent,
      polite: document.querySelector('#tour-live').getAttribute('aria-live'),
      halo: [...document.querySelectorAll('[data-halo]')].filter(seen).map((element) => element.id || element.dataset.piece),
      covered: covered.map((element) => element.id || element.className),
      inside: pill.left >= 0 && pill.right <= innerWidth && pill.top >= 0 && pill.bottom <= innerHeight,
    };
  });
  assert.equal(got.live, got.text);
  assert.equal(got.polite, 'polite');
  assert.deepEqual(got.halo, halo ? [halo] : []);
  assert.deepEqual(got.cut, []);
  assert.deepEqual(got.covered, []);
  assert.ok(got.inside);
  return got.text;
}

/** El pictograma de los dos dedos: si se ve, su animación y si deja pasar los toques. */
const fingers = (page) =>
  page.evaluate(() => {
    const picture = document.querySelector('.two-fingers');
    const { animationName } = getComputedStyle(picture.querySelector('.fingers'));
    return picture.checkVisibility() && { animationName, pointerEvents: getComputedStyle(picture).pointerEvents };
  });
/** Lo que se lee, lo que va en negrita y si el texto cabe en su sitio y en la pantalla. */
const reads = (page, selector) =>
  page.evaluate((selector) => {
    const element = document.querySelector(selector);
    const { left, right, top, bottom } = element.getBoundingClientRect();
    return {
      text: element.textContent,
      bold: [...element.children].map(({ localName, textContent }) => `${localName}: ${textContent}`),
      fits: left >= 0 && right <= innerWidth && top >= 0 && bottom <= innerHeight && element.scrollWidth <= element.clientWidth,
    };
  }, selector);
const flag = (page) => page.evaluate(() => localStorage.getItem('ibaiari-gida'));
/** ¿Se ve la pista de los gestos táctiles? */
const hinted = (page) => page.evaluate(() => document.querySelector('#gestures').classList.contains('show'));
const free = (page) => page.waitForSelector('#app:not(.touring) #tour', { state: 'hidden' });
/** Toca la maqueta un poco por debajo de su centro, en terreno seco. */
const tapModel = (page) => {
  const { width, height } = page.viewportSize();
  return page.locator('#maketa').click({ position: { x: width / 2, y: height * 0.53 } });
};

describe('primera partida guiada', { concurrency: 7 }, () => {
  test('los siete pasos en PC, en castellano y con un pueblo aleatorio', async (t) => {
    if (missing) return t.skip(missing);
    const { context, page, errors, loaded } = await visit();
    assert.equal(await page.locator('#title-trailer, video').count(), 0);
    await page.click('#title-screen [data-lang="es"]');
    await page.click('#play');
    assert.match(await step(page, 1, 'town-pill'), /^Para empezar/);
    assert.equal(await page.isVisible('#see-risk'), false);
    await page.click('#town-pill');
    for (const id of ['#town-search', '#town-chips', '#town-random']) assert.ok(await page.isVisible(id));
    assert.equal(await page.isVisible('#tour'), false); // La pastilla no estorba al selector.
    await page.click('#town-random');
    await page.waitForFunction(() => new URLSearchParams(location.search).has('herria'));
    await loaded();
    assert.equal(await step(page, 2, null), 'Arrastra la maqueta para girarla y usa la rueda para hacer zoom.');
    assert.equal(await fingers(page), false);
    assert.equal(await page.textContent('#tour-next'), 'Seguir');
    // Un clic sin arrastrar no es explorar; y mientras se arrastra no se corta el gesto.
    await tapModel(page);
    await page.waitForTimeout(SETTLED_MS);
    await step(page, 2, null);
    await page.mouse.down();
    await page.mouse.move(820, 500, { steps: 5 });
    await page.waitForTimeout(SETTLED_MS);
    await step(page, 2, null);
    await page.mouse.up();
    assert.match(await step(page, 3, 'guided-next'), /Colocar piezas/);
    assert.equal(await page.isVisible('#tour-next'), false);
    assert.equal(await page.textContent('#guided-next'), 'Colocar piezas');
    // Curiosear con los tres riesgos no cambia de paso.
    await page.click('#guided [data-ura="500"]');
    await page.waitForSelector('#guided [data-ura="500"][aria-pressed="true"]');
    await step(page, 3, 'guided-next');
    await page.click('#guided-next');
    await step(page, 4, 'basoa');
    await page.click('.bar [data-piece="lurzorua"]'); // Vale cualquier pieza.
    await step(page, 5, null);
    await page.click('.bar [data-piece="basoa"]');
    await step(page, 5, null);
    await tapModel(page);
    assert.match(await step(page, 6, 'start'), /Hacer llover/);
    await page.click('#start');
    await page.waitForSelector('#app[data-phase="rain"]', { state: 'attached' });
    assert.equal(await page.isVisible('#tour'), false);
    await page.click('#skip');
    assert.match(await step(page, 7, 'views'), /^Compara/);
    assert.equal(await flag(page), null);
    await page.click('#views [data-view="without"]');
    await free(page);
    assert.equal(await flag(page), '1');
    // Al volver por la portada ya no sale.
    await page.goto(page.url().split('?')[0]);
    await page.click('#play');
    await page.waitForSelector('#see-risk', { state: 'visible' });
    assert.equal(await page.isVisible('#tour'), false);
    assert.deepEqual(errors, []);
    await context.close();
  });

  for (const [held, phone] of [['vertical', PHONE], ['apaisado', SIDEWAYS]]) test(`los siete pasos en móvil ${held}: la guía enseña los gestos y la pista ya no sale`, async (t) => {
    if (missing) return t.skip(missing);
    const { context, page, errors } = await visit(phone);
    const gestures = () => hinted(page);
    await page.click('#play');
    await step(page, 1, 'town-pill');
    assert.equal(await fingers(page), false);
    await page.click('#town-pill');
    await page.locator('#towns').press('Escape'); // Se queda con el pueblo inicial.
    assert.match(await step(page, 2, null), /^Hatz batekin mugitu; bi hatzekin batera alboetara biratu;/);
    assert.deepEqual(await fingers(page), { animationName: 'two-fingers', pointerEvents: 'none' });
    await page.tap('#compass');
    await step(page, 3, 'guided-next');
    assert.equal(await fingers(page), false);
    await page.click('#guided-next');
    await step(page, 4, 'basoa');
    await page.click('.bar [data-piece="basoa"]');
    await step(page, 5, null);
    await tapModel(page);
    await step(page, 6, 'start');
    await page.click('#start');
    await page.click('#skip');
    await step(page, 7, 'views');
    assert.equal(await gestures(), false);
    await page.click('#replay'); // Empezar otra partida también la completa.
    await free(page);
    assert.equal(await flag(page), '1');
    assert.equal(await gestures(), false);
    assert.equal(await page.evaluate(() => localStorage.getItem('ibaiari-keinuak')), '1');
    assert.deepEqual(errors, []);
    await context.close();
  });

  test('saltar deja el juego libre, no vuelve a salir y se puede repetir desde la «i»', async (t) => {
    if (missing) return t.skip(missing);
    const { context, page, loaded } = await visit();
    await page.click('#play');
    await step(page, 1, 'town-pill');
    assert.equal(await page.textContent('#tour-skip'), 'Saltatu');
    await page.focus('#tour-skip');
    await page.keyboard.press('Enter');
    await free(page);
    assert.equal(await flag(page), '1');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'town-pill');
    assert.equal(await page.locator('[data-halo]').count(), 0);
    assert.equal(await page.textContent('#tour-live'), '');
    await page.reload();
    await loaded();
    await page.click('#play');
    await page.click('#straight');
    assert.equal(await page.isVisible('#tour'), false);
    await page.click('.bar [data-piece="basoa"]');
    await tapModel(page);
    await page.waitForFunction(() => document.querySelector('#counter').textContent === '1/6');
    await page.click('#info');
    assert.equal(await page.textContent('#tour-again'), 'Gida berriro ikusi');
    await page.click('#tour-again');
    await step(page, 1, 'town-pill');
    assert.equal(await page.textContent('#counter'), '0/6');
    await context.close();
  });

  test('con el teclado y sin animaciones', async (t) => {
    if (missing) return t.skip(missing);
    const { context, page } = await visit({ ...PC, reducedMotion: 'reduce' });
    const focused = () => page.evaluate(() => document.activeElement.id || document.activeElement.dataset.piece);
    await page.focus('#play');
    await page.keyboard.press('Enter');
    await step(page, 1, 'town-pill');
    assert.equal(await focused(), 'town-pill');
    const halo = await page.evaluate(() => {
      const { animationName, boxShadow } = getComputedStyle(document.querySelector('[data-halo]'));
      return { animationName, ring: boxShadow.includes('rgb(224, 90, 0) 0px 0px 0px 6px') };
    });
    assert.deepEqual(halo, { animationName: 'none', ring: true });
    await page.keyboard.press('Enter');
    await page.keyboard.type('tolosa');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => location.search === '?herria=tolosa');
    await step(page, 2, null);
    await page.focus('#tour-next');
    await page.keyboard.press('Enter');
    await step(page, 3, 'guided-next');
    // El botón «Jarraitu» ya no está: el foco ha pasado al que toca.
    assert.equal(await focused(), 'guided-next');
    await page.keyboard.press('Enter');
    await step(page, 4, 'basoa');
    assert.equal(await focused(), 'basoa');
    await page.keyboard.press('Enter');
    await step(page, 5, null);
    // Colocación asistida: la primera zona con sitio.
    await page.focus('#assist button:not([aria-disabled="true"])');
    await page.keyboard.press('Enter');
    await step(page, 6, 'start');
    await context.close();
  });

  test('paso 2: con la rueda, con las flechas o yendo directo a las zonas o a las piezas', async (t) => {
    if (missing) return t.skip(missing);
    const ways = [
      [3, 'guided-next', (page) => page.mouse.move(720, 450).then(() => page.mouse.wheel(0, -300))],
      [3, 'guided-next', (page) => page.keyboard.press('ArrowLeft', { delay: 200 })],
      [3, 'guided-next', (page) => page.click('#see-risk')],
      [4, 'basoa', (page) => page.click('#straight')],
    ];
    const { context, page } = await visit();
    await page.click('#play');
    for (const [next, halo, go] of ways) {
      await step(page, 1, 'town-pill');
      await page.click('#town-pill');
      await page.locator('#towns').press('Escape');
      await step(page, 2, null);
      await go(page);
      await step(page, next, halo);
      // Cerrar las zonas de URA no devuelve al paso 2.
      if (next === 3) {
        await page.click('#ura-top');
        await page.waitForSelector('#see-risk', { state: 'visible' });
        await step(page, 3, 'straight');
      }
      await page.click('#info');
      await page.click('#tour-again');
    }
    await context.close();
  });

  test('en móvil, saltar la guía antes del paso 2 deja la pista de los gestos; en el 2, no', async (t) => {
    if (missing) return t.skip(missing);
    for (const at of [1, 2]) {
      const { context, page } = await visit({ ...NARROW, reducedMotion: 'reduce' });
      await page.click('#play');
      await step(page, 1, 'town-pill');
      if (at === 2) {
        await page.click('#town-pill');
        await page.locator('#towns').press('Escape');
        await step(page, 2, null);
        assert.equal((await fingers(page)).animationName, 'none'); // Quieto, pero a la vista.
        assert.deepEqual(await reads(page, '#tour-text'), {
          text: 'Hatz batekin mugitu; bi hatzekin batera alboetara biratu; pintzarekin zooma egin; iparrorratzak 90° biratzen du.',
          bold: ['strong: Hatz batekin', 'strong: bi hatzekin', 'strong: pintzarekin', 'strong: iparrorratzak'],
          fits: true,
        });
      }
      await page.click('#tour-skip');
      await free(page);
      assert.equal(await hinted(page), at === 1);
      if (at === 1) {
        const text = 'Hatz batekin mugitu; bi hatzekin biratu eta zooma egin.';
        assert.deepEqual(await reads(page, '#gestures'), { text, bold: ['strong: Hatz batekin', 'strong: bi hatzekin'], fits: true });
      }
      await context.close();
    }
    const { context, page } = await visit(PHONE, '?herria=tolosa');
    assert.equal(await page.isVisible('#tour'), false);
    await page.waitForFunction(() => document.querySelector('#gestures').classList.contains('show'));
    await context.close();
  });

  test('un enlace a un pueblo entra directo, sin portada ni guía', async (t) => {
    if (missing) return t.skip(missing);
    const { context, page } = await visit(PC, '?herria=tolosa');
    await page.waitForSelector('#see-risk', { state: 'visible' });
    assert.equal(await page.isVisible('#title-screen'), false);
    assert.equal(await page.isVisible('#tour'), false);
    assert.match(await page.textContent('#town-name'), /^Tolosa/);
    assert.equal(await flag(page), null);
    await context.close();
  });
});
