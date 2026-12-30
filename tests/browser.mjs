/**
 * Lo común a las pruebas en el Chrome instalado. La red va simulada (un valle liso con su río y su casco), así que no
 * depende de los servicios de mapas. Sin Chrome, estas pruebas se saltan.
 */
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
/** Lo mismo, con una franja de mar en cada tesela. */
const COAST = png(512, (x) => [128, x < 0.3 ? 0 : 30, 0, 255]);
const RIVER = png(256, (_, y) => (Math.abs(y - 0.42) < 0.008 ? [0, 92, 230, 255] : CLEAR));
const TOWN = png(256, (x, y) => (inTown(x, y) ? INK : CLEAR));
const FLOOD = png(256, (_, y) => (Math.abs(y - 0.42) < 0.04 ? [255, 85, 0, 255] : CLEAR));
const NOTHING = png(256, () => CLEAR);

/** El Oria en Usurbil, de oeste a este: un meandro en una vega llana, con la ría en el tramo final. */
const ORIA = [
  [0, 0.54], [0.075, 0.513], [0.176, 0.468], [0.147, 0.354], [0.205, 0.255], [0.315, 0.287], [0.331, 0.39], [0.362, 0.493], [0.4, 0.619], [0.433, 0.684],
  [0.5, 0.722], [0.605, 0.63], [0.662, 0.517], [0.714, 0.454], [0.776, 0.402], [0.863, 0.37], [0.928, 0.438], [1, 0.48],
];
const onOria = (x, y) =>
  ORIA.slice(1).some(([bx, by], k) => {
    const [ax, ay] = ORIA[k];
    const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)));
    return Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay)) < 0.008;
  });
/** Las capas que cambian en esa ría; el terreno, a 3 m. */
const ESTUARY = {
  mapterhorn: png(512, () => [128, 3, 0, 255]),
  'LAYERS=has_rios': png(256, (x, y) => (onOria(x, y) ? [0, 92, 230, 255] : CLEAR)),
  has_masas_agua_transicion: png(256, (x, y) => (x < 0.2 && y > 0.35 && onOria(x, y) ? [0, 92, 230, 255] : CLEAR)),
};

const layer = (url, flooded, coast) => {
  if (coast === 'oria') for (const [name, image] of Object.entries(ESTUARY)) if (url.includes(name)) return image;
  if (url.includes('mapterhorn')) return coast ? COAST : TILE;
  if (url.includes('inundabilidad')) return flooded ? FLOOD : NOTHING;
  if (url.includes('LAYERS=has_rios')) return RIVER;
  if (url.includes('EDI_') || url.includes('RED_TRANS')) return TOWN;
  return NOTHING;
};

export const PC = { viewport: { width: 1440, height: 900 } };
export const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
export const SMALL = { ...PHONE, viewport: { width: 360, height: 800 } };
export const NARROW = { ...PHONE, viewport: { width: 320, height: 568 } };
export const SIDEWAYS = { ...PHONE, viewport: { width: 844, height: 390 } };

/** Chrome y el servidor de desarrollo; null si no hay Chrome. */
export async function launch() {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu'] }).catch(() => null);
  if (!browser) return null;
  const root = fileURLToPath(new URL('..', import.meta.url));
  const dev = await createServer({ root, server: { port: 0, host: '127.0.0.1', hmr: false }, logLevel: 'error' });
  await dev.listen();
  return {
    /**
     * `flooded: false`: el mapa oficial no señala nada, como en Elgeta. `script` se ejecuta antes que la página. `late`: lo que
     * tarda en llegar una capa, como `{ layer: 'RED_TRANS', ms: 1500 }`. `coast`: con mar; `'oria'`, la ría llana
     * de Usurbil. En `options`, `firstDam: true` es un
     * navegador donde aún no ha salido la ventanita de la presa de madera; en los demás ya se ha visto.
     */
    visit: (options = PC, query = '', flooded = true, script = null, late = null, coast = false) =>
      visit(browser, dev, options, query, flooded, script, late, coast),
    close: async () => {
      await browser.close();
      await dev.close();
    },
  };
}

async function visit(browser, dev, options, query, flooded, script, late, coast) {
  const { firstDam = false, ...device } = options;
  const context = await browser.newContext(device);
  if (!firstDam) await context.addInitScript(() => localStorage.setItem('ibaiari-presa', '1'));
  // Con la malla ligera la tormenta se calcula en una fracción del tiempo; la guía es la misma.
  await context.addInitScript(() => Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 2 }));
  if (script) await context.addInitScript(script);
  await context.route(/^https:/, async (route) => {
    const url = route.request().url();
    if (late && url.includes(late.layer)) await new Promise((resolve) => setTimeout(resolve, late.ms));
    // La página puede haberse cerrado mientras tanto.
    await route
      .fulfill({ body: layer(url, flooded, coast), contentType: 'image/png', headers: { 'access-control-allow-origin': '*' } })
      .catch(() => {});
  });
  const page = await context.newPage();
  page.setDefaultTimeout(40000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${dev.httpServer.address().port}/${query}`);
  const loaded = () => page.waitForSelector('#app[data-phase="prep"]:not(.switching)', { state: 'attached' });
  await loaded();
  return { context, page, errors, loaded };
}
