/** La tarjeta final en el Chrome instalado (véase `browser.mjs`): río abajo, 2100 de un toque y «Gehiago jakin». */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, describe, test } from 'node:test';
import { launch, PC, PHONE } from './browser.mjs';

const TEXTS = JSON.parse(readFileSync(new URL('../src/i18n/UI-TEXTOS-EU-ES.json', import.meta.url), 'utf8'));
const LAPTOP = { viewport: { width: 1280, height: 800 } };

let chrome;
let missing = false;
before(async () => {
  chrome = await launch();
  if (!chrome) missing = 'No hay Chrome instalado';
});
after(() => chrome?.close());

/**
 * El valle simulado apenas se inunda: aquí el casco pasa del 20 al 14 %. Con muros, además, el agua corre deprisa por
 * todas partes, como si la empujaran. Con `&cifras=con,sin` en la dirección, esos son los porcentajes. Y apunta con qué piezas y escenario empieza cada tormenta.
 */
const rig = () => {
  const [withPieces, without] = (new URLSearchParams(location.search).get('cifras') ?? '14,20').split(',').map(Number);
  window.starts = [];
  window.Worker = class extends Worker {
    constructor(...from) {
      super(...from);
      this.addEventListener('message', ({ data }) => {
        if (data.type !== 'done' && data.type !== 'baseline') return;
        const cells = data.peak.byteLength / 4;
        const pushed = data.type === 'done' && window.starts.at(-1).pieces.some(({ type }) => type === 'horma');
        data.percent = data.type === 'done' && window.starts.at(-1).pieces.length > 0 ? withPieces : without;
        new Uint16Array(data.peak, 0, cells).fill(900);
        // Un byte por eje: 128 es agua parada.
        new Uint8Array(data.peak, cells * 2).fill(128).forEach((_, k, bytes) => k % 2 === 0 && pushed && (bytes[k] = 250));
      });
    }
    postMessage(message, transfer) {
      if (message.type === 'start') window.starts.push(structuredClone({ scenario: message.scenario, pieces: message.pieces }));
      super.postMessage(message, transfer);
    }
  };
};
const SOFT = [['basoa', 'goikoIbilgua'], ['basoa', 'lautada'], ['lurzorua', 'hirigunea']];
const WALL = [['horma', 'lautada'], ['basoa', 'goikoIbilgua']];

/** Juega una tormenta entera y espera a la comparación. */
async function played(options, town, plan, { lang = 'eu', epoch = 'gaur' } = {}) {
  const visit = await chrome.visit(options, `?herria=${town}`, true, rig);
  const { page } = visit;
  await page.waitForFunction(() => !document.querySelector('#start').disabled);
  await page.evaluate(([lang, epoch]) => {
    for (const choice of [`[data-lang="${lang}"]`, `[data-epoch="${epoch}"]`, '#straight']) document.querySelector(choice).click();
  }, [lang, epoch]);
  await page.waitForTimeout(700); // Recién cambiado de paso, el botón de la lluvia aún no responde.
  await page.evaluate((plan) => {
    for (const [type, zone] of plan) {
      const button = document.querySelector(`.bar [data-piece="${type}"]`);
      button.click();
      document.querySelector(`[data-zone="${zone}"]`).click();
      if (button.getAttribute('aria-pressed') === 'true') button.click();
    }
    document.querySelector('#start').click();
    document.querySelector('#rain-sheet[open] #rain-go')?.click(); // En el móvil, la cápsula.
  }, plan);
  await finish(page);
  return visit;
}
async function finish(page) {
  await page.waitForSelector('#app[data-phase="rain"]', { state: 'attached' });
  await page.evaluate(() => document.querySelector('#skip').click());
  await page.waitForSelector('#app[data-phase="result"]', { state: 'attached', timeout: 60000 });
  // Sin piezas no hay nada que comparar y el conmutador no se ve.
  await page.waitForSelector('#views [data-view="without"]:not(:disabled)', { state: 'attached', timeout: 60000 });
}
const surging = (page) =>
  page.evaluate(() => {
    let seen = false;
    window.ibaiari.scene.traverse((mesh) => (seen ||= mesh.isInstancedMesh && mesh.visible && mesh.count > 0 && mesh.instanceMatrix.count === 40));
    return seen;
  });
/** La tarjeta entera en pantalla, sin desplazarse por dentro ni pisar los botones de arriba. */
const fits = (page) =>
  page.evaluate(() => {
    const card = document.querySelector('#result');
    const { left, right, top, bottom } = card.getBoundingClientRect();
    const pill = document.querySelector('#town-pill').getBoundingClientRect();
    return {
      inside: left >= 0 && right <= innerWidth && bottom <= innerHeight && top >= pill.bottom,
      scrolls: card.scrollHeight > card.clientHeight + 1 || card.scrollWidth > card.clientWidth,
      wide: document.documentElement.scrollWidth > innerWidth,
      height: bottom - top,
    };
  });
/** La cifra, una sola vez bajo su etiqueta; una frase como mucho; y el mapa oficial y compartir, por debajo y más discretos. */
const checkSober = async (page, lang) => {
  const { seen, figure, below, boxes, quiet, main } = await page.evaluate(() => {
    const shown = (element) => element.checkVisibility();
    const top = (id) => document.querySelector(id).getBoundingClientRect().top;
    return {
      seen: document.querySelector('.seen').textContent,
      figure: document.querySelector('#score-to').textContent,
      below: document.querySelector('#figures').innerText,
      boxes: [...document.querySelectorAll('#figures > p')].filter(shown).filter((line) => getComputedStyle(line).backgroundColor !== 'rgba(0, 0, 0, 0)').length,
      quiet: ['#ura', '#share'].map((id) => {
        const { backgroundColor, boxShadow, fontSize } = getComputedStyle(document.querySelector(id));
        return { plain: backgroundColor === 'rgba(0, 0, 0, 0)' && boxShadow === 'none', small: parseFloat(fontSize) < 15, high: document.querySelector(id).offsetHeight, top: top(id) };
      }),
      main: Math.max(top('#replay'), top('#hook')),
    };
  });
  assert.equal(seen, TEXTS[lang].jokoa.emaitza.azalera);
  assert.equal(figure.replace('\u00a0', ' '), lang === 'eu' ? '% 14,0' : '14,0 %');
  assert.equal(below.includes(figure), false, 'la cifra no se repite');
  assert.ok(boxes <= 1, `${boxes} cajas`);
  for (const { plain, small, high, top } of quiet) assert.ok(plain && small && high >= 44 && top > main, JSON.stringify(quiet));
};
const FITS = { inside: true, scrolls: false, wide: false };
const checkFit = async (page) => {
  const { height, ...rest } = await fits(page);
  assert.deepEqual(rest, FITS, `alto ${height}`);
};

describe('la tarjeta final', { concurrency: 3 }, () => {
  for (const [name, options, lang] of [['PC', LAPTOP, 'es'], ['móvil', PHONE, 'eu']]) {
    test(`en ${name}, un muro que empuja el agua lo dice en el interior y se ve en la maqueta unos 3 s`, async (t) => {
      if (missing) return t.skip(missing);
      const { context, page, errors } = await played(options, 'tolosa', WALL, { lang });
      assert.equal(await surging(page), true);
      assert.equal(await page.textContent('#feedback'), TEXTS[lang].jokoa.emaitza.ondorioa.behera);
      assert.ok(await page.isVisible('#feedback'));
      await checkFit(page);
      await checkSober(page, lang);
      await page.waitForTimeout(4200);
      assert.equal(await surging(page), false);
      assert.deepEqual(errors, []);
      await context.close();
    });
  }

  test('en la costa no se habla del pueblo de abajo', async (t) => {
    if (missing) return t.skip(missing);
    const { context, page } = await played(PC, 'bakio', WALL);
    assert.notEqual(await page.getAttribute('#feedback', 'data-kind'), 'effect');
    assert.equal((await page.textContent('#result')).includes('beheko herrira'), false);
    await context.close();
  });

  test('bosque y suelo permeable que llegan al objetivo: efecto esponja, sin empuje', async (t) => {
    if (missing) return t.skip(missing);
    const { context, page } = await played(PHONE, 'tolosa', SOFT, { lang: 'es' });
    assert.match(await page.textContent('#feedback'), /^Efecto esponja/);
    assert.equal(await surging(page), false);
    // Dos líneas como mucho, y la tarjeta sigue cabiendo entera.
    const lines = await page.evaluate(() => {
      const range = document.createRange();
      range.selectNodeContents(document.querySelector('#feedback'));
      return new Set([...range.getClientRects()].map(({ top }) => Math.round(top))).size;
    });
    assert.ok(lines <= 2, `${lines} líneas`);
    await checkFit(page);
    await checkSober(page, 'es');
    // La misma jugada otra vez: ni repite la marca ni propone otro reto que compita con «Probar en 2100».
    await page.click('#replay');
    await page.waitForTimeout(700);
    await page.evaluate(() => {
      document.querySelector('#start').click();
      document.querySelector('#rain-sheet[open] #rain-go')?.click();
    });
    await finish(page);
    assert.equal(await page.isVisible('#challenge'), false);
    assert.ok(await page.isVisible('#to-2100'));
    assert.deepEqual(
      await page.evaluate(() => [...document.querySelectorAll('#result-body button, #result-actions button')].filter((button) => button.checkVisibility()).map(({ id }) => id)),
      ['replay', 'to-2100', 'ura', 'share'],
    );
    await checkFit(page);
    await context.close();
  });

  /** Lo que dice la tarjeta en cada idioma. */
  const said = async (page) => {
    const cards = {};
    for (const lang of ['eu', 'es']) {
      await page.evaluate((lang) => document.querySelector(`[data-lang="${lang}"]`).click(), lang);
      cards[lang] = await page.evaluate(() => {
        const text = (id) => (document.querySelector(id).checkVisibility() ? document.querySelector(id).textContent : null);
        return { headline: text('#headline'), comparison: text('#comparison'), feedback: text('#feedback') };
      });
      await checkFit(page);
    }
    return cards;
  };

  for (const [name, options, plan, closed] of [['PC, con piezas', LAPTOP, SOFT, 'ispaster'], ['móvil, sin piezas', PHONE, [], 'bidania-goiatz']]) {
    test(`en ${name}, un pueblo que nunca se moja queda seco y propone otro`, async (t) => {
      if (missing) return t.skip(missing);
      const { context, page, errors } = await played(options, 'elgeta&cifras=0,0', plan);
      const cards = await said(page);
      for (const lang of ['eu', 'es']) {
        const { titulua, testua } = TEXTS[lang].jokoa.emaitza.lehorDago;
        assert.deepEqual(cards[lang], { headline: titulua, comparison: testua, feedback: null });
      }
      assert.deepEqual(errors, []);
      await context.close();
    });

    test(`en ${name}, un valle cerrado (${closed}) explica por qué se acumula el agua, en la caja de siempre`, async (t) => {
      if (missing) return t.skip(missing);
      const { context, page, errors } = await played(options, `${closed}&cifras=70,77.4`, plan);
      const cards = await said(page);
      for (const lang of ['eu', 'es']) assert.equal(cards[lang].feedback, TEXTS[lang].jokoa.emaitza.haranItxia);
      assert.deepEqual(errors, []);
      await context.close();
    });
  }

  test('con un poco de agua por encima de 0 sigue «casi seco»; y si las piezas mojan un pueblo seco, se dice', async (t) => {
    if (missing) return t.skip(missing);
    const almost = await played(PHONE, 'elgeta&cifras=0,0.04', []);
    const cards = await said(almost.page);
    for (const lang of ['eu', 'es']) {
      const { lehor, probatu } = TEXTS[lang].jokoa.emaitza;
      assert.deepEqual(cards[lang], { headline: lehor, comparison: probatu, feedback: null });
    }
    await almost.context.close();
    const worse = await played(LAPTOP, 'elgeta&cifras=0.5,0', WALL);
    assert.notEqual(await worse.page.textContent('#headline'), TEXTS.eu.jokoa.emaitza.lehorDago.titulua);
    assert.match(await worse.page.textContent('#comparison'), /okertu/);
    await worse.context.close();
  });

  for (const [kind, town] of [['valle abierto', 'tolosa'], ['pueblo de costa', 'bakio']]) {
    test(`un ${kind} muy inundado no lleva el aviso de valle cerrado`, async (t) => {
      if (missing) return t.skip(missing);
      const { context, page } = await played(PHONE, `${town}&cifras=70,77.4`, SOFT);
      assert.notEqual(await page.textContent('#feedback'), TEXTS.eu.jokoa.emaitza.haranItxia);
      await context.close();
    });
  }

  for (const [name, options] of [['PC', PC], ['móvil', PHONE]]) {
    test(`en ${name}, «Probatu 2100ean» hace llover de un toque sobre las mismas piezas`, async (t) => {
      if (missing) return t.skip(missing);
      const { context, page, errors } = await played(options, 'tolosa', SOFT);
      const button = page.locator('#to-2100');
      assert.equal(await button.textContent(), 'Probatu 2100ean');
      assert.ok((await button.boundingBox()).height >= 40);
      await button.click();
      // Directo también en el móvil: sin pasar por la cápsula del año y la lluvia.
      await page.waitForFunction(() => window.starts.length === 2);
      assert.equal(await page.isVisible('#rain-sheet'), false);
      assert.equal(await page.getAttribute('#app', 'data-phase'), 'rain');
      const [first, second] = await page.evaluate(() => window.starts);
      assert.equal(first.pieces.length, 3);
      assert.deepEqual(second.pieces, first.pieces);
      // Solo cambia la época: la lluvia es la misma que la de la primera partida.
      assert.equal(first.scenario.epoch, 'gaur');
      assert.deepEqual(second.scenario, { ...first.scenario, epoch: 'e2100' });
      await finish(page);
      // Ya se está en 2100: no se vuelve a ofrecer.
      assert.equal(await button.isVisible(), false);
      // Y al volver a las piezas, ahí siguen, con 2100 elegido.
      await page.click('#replay');
      assert.equal(await page.textContent('#counter'), '3/6');
      assert.equal(await page.getAttribute('[data-epoch="e2100"]', 'aria-pressed'), 'true');
      assert.deepEqual(errors, []);
      await context.close();
    });
  }

  for (const [town, plan, epoch, id] of [
    ['bakio', SOFT, 'gaur', 'bakio'],
    ['bergara', WALL, 'e2050', 'deba'],
    ['tolosa', [['presa', 'goikoIbilgua']], 'gaur', 'oztopoak'],
    ['tolosa', SOFT, 'e2050', 'bilbo'],
  ]) {
    test(`una sola tarjeta de «Gehiago jakin» en ${town}, ${epoch}: ${id}; y todos, en la «i»`, async (t) => {
      if (missing) return t.skip(missing);
      const { context, page, errors } = await played(town === 'bergara' ? LAPTOP : PHONE, town, plan, { epoch });
      const link = TEXTS.eu.fitxak.estekak.find((one) => one.id === id);
      assert.equal(await page.locator('#result a:visible').count(), 1);
      assert.deepEqual(
        await page.evaluate(() => {
          const { href, target, rel } = document.querySelector('#hook');
          return { href, target, rel };
        }),
        { href: link.url, target: '_blank', rel: 'noopener noreferrer' },
      );
      assert.equal(await page.textContent('#hook-question'), link.galdera);
      await checkFit(page);
      assert.equal(await page.locator('#result #more').count(), 0);
      await page.click('#info');
      assert.equal(await page.textContent('#more'), 'Gehiago jakin');
      await page.click('#more');
      const all = await page.evaluate(() => [...document.querySelectorAll('#learn[open] .articles a')].map(({ href }) => href));
      assert.deepEqual(all, TEXTS.eu.fitxak.estekak.map(({ url }) => url));
      await page.click('#learn-close');
      assert.equal(await page.evaluate(() => document.activeElement.id), 'more');
      assert.deepEqual(errors, []);
      await context.close();
    });
  }
});
