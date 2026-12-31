/** La primera partida guiada, jugada en el Chrome instalado (véase `browser.mjs`). */
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { launch, NARROW, PC, PHONE, SIDEWAYS } from './browser.mjs';

let chrome;
let missing = false;
before(async () => {
  chrome = await launch();
  if (!chrome) missing = 'No hay Chrome instalado';
});
after(() => chrome?.close());
const visit = (...where) => chrome.visit(...where);

/** Más de lo que espera la guía desde que la maqueta se queda quieta. */
const SETTLED_MS = 800;
/** En el paso 3 se señalan los tres mapas de URA y el botón que lleva a las piezas. */
const MAPS = ['guided-steps', 'guided-next'];
/** Con una pieza puesta, y con el dedo desde que se elige, solo queda el halo: nada flota sobre la maqueta. */
const silent = async (page, n) => n === 6 || n === 7 || ((n === 4 || n === 5) && (await page.evaluate(() => matchMedia('(pointer: coarse)').matches)));
/** Espera al paso y comprueba la frase, los halos enteros, el aviso para lectores de pantalla y que la pastilla no tapa nada. */
async function step(page, n, halo) {
  await page.waitForSelector(`#app[data-tour="${n}"]`, { state: 'attached' });
  await page.waitForSelector('#tour', { state: (await silent(page, n)) ? 'hidden' : 'visible' });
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
    const targets = [...document.querySelectorAll('[data-halo]')].filter(seen);
    // Quien recorta lo que sobresale tiene que dejar sitio al anillo.
    const cut = [];
    for (const target of targets) for (let around = target.parentElement; around; around = around.parentElement) {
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
  assert.deepEqual(got.halo, halo ? [halo].flat() : []);
  assert.deepEqual(got.cut, []);
  assert.deepEqual(got.covered, []);
  assert.ok(got.inside);
  return got.text;
}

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
const free = (page) => page.waitForSelector('#app:not(.touring) #tour', { state: 'hidden' });
/** Toca la maqueta un poco por debajo de su centro, en terreno seco. */
const tapModel = (page) => {
  const { width, height } = page.viewportSize();
  return page.locator('#maketa').click({ position: { x: width / 2, y: height * 0.53 } });
};

describe('primera partida guiada', { concurrency: 7 }, () => {
  test('los ocho pasos en PC, en castellano y con un pueblo aleatorio', async (t) => {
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
    assert.match(await step(page, 3, MAPS), /Colocar piezas/);
    assert.equal(await page.isVisible('#tour-next'), false);
    assert.equal(await page.textContent('#guided-next'), 'Colocar piezas');
    // Curiosear con los tres riesgos no cambia de paso.
    await page.click('#guided [data-ura="500"]');
    await page.waitForSelector('#guided [data-ura="500"][aria-pressed="true"]');
    await step(page, 3, MAPS);
    await page.click('#guided-next');
    await step(page, 4, 'basoa');
    await page.click('.bar [data-piece="lurzorua"]'); // Vale cualquier pieza.
    await step(page, 5, null);
    await page.click('.bar [data-piece="basoa"]');
    await step(page, 5, null);
    await tapModel(page);
    assert.equal(await step(page, 6, 'choices'), 'Aquí puedes elegir el año (Hoy, 2050, 2100) y el tipo de lluvia. Después pulsa "Hacer llover".');
    await page.click('[data-epoch="gaur"]'); // Basta con tocarlo, aunque ya estuviera elegido.
    assert.match(await step(page, 7, 'start'), /Hacer llover/);
    await page.click('#start');
    await page.waitForSelector('#app[data-phase="rain"]', { state: 'attached' });
    assert.equal(await page.isVisible('#tour'), false);
    await page.click('#skip');
    assert.match(await step(page, 8, 'views'), /^Compara/);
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

  for (const [width, height] of [[1440, 900], [1280, 800], [1264, 800], [1024, 768]]) test(`en PC a ${width} px, la guía no tapa un nombre de pueblo largo`, async (t) => {
    if (missing) return t.skip(missing);
    const { context, page, loaded } = await visit({ viewport: { width, height } });
    await page.click('#title-screen [data-lang="es"]');
    await page.click('#play');
    await page.click('#town-pill');
    await page.fill('#town-search', 'karrantza');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => new URLSearchParams(location.search).has('herria'));
    await loaded();
    assert.match(await page.textContent('#town-name'), /^Karrantza Harana \/ Valle de Carranza/); // El más largo de los 252.
    await step(page, 2, null);
    await page.click('#tour-next');
    await step(page, 3, MAPS);
    await page.click('#guided-next');
    await step(page, 4, 'basoa');
    await page.click('.bar [data-piece="basoa"]');
    await step(page, 5, null);
    await tapModel(page);
    await step(page, 6, 'choices');
    await context.close();
  });

  for (const [held, phone] of [['vertical', PHONE], ['apaisado', SIDEWAYS], ['muy estrecho', NARROW]]) test(`en móvil ${held} la guía no explica gestos y nunca ocupa más de una franja`, async (t) => {
    if (missing) return t.skip(missing);
    const { context, page, errors } = await visit(phone);
    /** Cada frase, entera en la pantalla y en dos líneas como mucho. Al poner piezas, en la bandeja y no sobre la maqueta. */
    const strip = async (n, halo) => {
      const text = await step(page, n, halo);
      if (await silent(page, n)) {
        assert.ok(await page.isVisible('#tray-line'));
        assert.ok((await reads(page, '#tray-line')).fits, `paso ${n}: la línea de la bandeja`);
        assert.ok(await page.evaluate(() => document.querySelector('.bar').contains(document.querySelector('#tray-line'))));
        return text;
      }
      const { fits } = await reads(page, '#tour-text');
      const height = await page.evaluate(() => document.querySelector('#tour').offsetHeight);
      assert.ok(fits && height <= 60, `paso ${n}: ${height} px`);
      return text;
    };
    await page.click('#play');
    assert.equal(await strip(1, 'town-pill'), 'Sakatu hemen herria aukeratzeko.');
    await page.click('#town-pill');
    await page.locator('#towns').press('Escape'); // Se queda con el pueblo inicial.
    assert.match(await strip(3, MAPS), /"Piezak jarri"/); // Sin paso 2: no hay giros que explicar.
    assert.equal(await page.locator('.two-fingers, #gestures').count(), 0);
    await page.tap('#guided-next');
    await strip(4, 'basoa');
    await page.tap('.bar [data-piece="basoa"]');
    assert.match(await strip(5, null), /"Jarri"/);
    // En la orilla, como pide la guía: sobre las casas el bosque no cabe.
    await page.touchscreen.tap(...(await page.evaluate(() => {
      const { camera, world } = window.ibaiari;
      const bank = world().ground.place({ x: 0.33, y: 0.44 }).project(camera);
      return [((bank.x + 1) / 2) * innerWidth, ((1 - bank.y) / 2) * innerHeight];
    })));
    await strip(5, null); // Aún se está ajustando.
    await page.tap('#draft-place');
    // Sin paso 6: el selector de arriba no está, y el año y la lluvia se eligen en la cápsula.
    assert.equal(await strip(7, 'start'), 'Jarri beste pieza bat edo sakatu "Euria egin".');
    assert.equal(await page.isVisible('#scenario'), false);
    await page.tap('#start');
    await page.waitForSelector('#rain-sheet', { state: 'visible' });
    assert.equal(await page.isVisible('#tour'), false); // La guía calla; el halo lleva al botón de la cápsula.
    assert.equal(await page.getAttribute('#rain-go', 'data-halo'), '');
    // En uno de los tres se vuelve atrás: la guía sigue donde estaba.
    if (phone === PHONE) {
      await page.tap('#rain-close');
      await strip(7, 'start');
      await page.tap('#start');
    }
    // Y en otro se hace llover sin tocar nada.
    if (phone !== SIDEWAYS) await page.tap('#rain-sheet [data-epoch="e2050"]');
    await page.tap('#rain-go');
    await page.tap('#skip');
    await strip(8, 'views');
    await page.tap('#replay'); // Empezar otra partida también la completa.
    await free(page);
    assert.equal(await flag(page), '1');
    assert.deepEqual(errors, []);
    await context.close();
  });

  test('saltar deja el juego libre, no vuelve a salir ni se ofrece repetirlo en la «i»', async (t) => {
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
    // En la ventana solo queda el enlace a «Gehiago jakin», y al cerrarla la partida sigue igual.
    assert.deepEqual(await page.locator('.sources-more button').evaluateAll((all) => all.map(({ id }) => id)), ['more']);
    await page.click('#sources-close');
    assert.equal(await page.isVisible('#tour'), false);
    assert.equal(await page.textContent('#counter'), '1/6');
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
    await step(page, 3, MAPS);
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
    await step(page, 6, 'choices');
    await page.focus('[data-epoch="e2050"]');
    await page.keyboard.press('Enter');
    await step(page, 7, 'start');
    await context.close();
  });

  test('paso 2: con la rueda, con las flechas o yendo directo a las zonas o a las piezas', async (t) => {
    if (missing) return t.skip(missing);
    const ways = [
      [3, MAPS, (page) => page.mouse.move(720, 450).then(() => page.mouse.wheel(0, -300))],
      [3, MAPS, (page) => page.keyboard.press('ArrowLeft', { delay: 200 })],
      [3, MAPS, (page) => page.click('#see-risk')],
      [4, 'basoa', (page) => page.click('#straight')],
    ];
    const { context, page, loaded } = await visit();
    const home = page.url();
    for (const [next, halo, go] of ways) {
      // Sin terminarla ni saltarla, la guía empieza de nuevo en cada visita.
      await page.goto(home);
      await loaded();
      await page.click('#play');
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
    }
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
