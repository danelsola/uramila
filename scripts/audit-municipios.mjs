/**
 * Auditoría de los 252 municipios. No forma parte de la web.
 *
 *   npm run build && npm run audit            # todo: costa, capturas y URA (alrededor de un minuto)
 *   npm run audit -- --solo=costa,ura         # solo esas partes (relieve, costa, fallos, capturas, ura)
 *   npm run audit -- --capturas=zarautz,ea    # otras localidades para las capturas
 *
 * Usa el Chrome instalado. Las partes de costa y URA ejecutan en el navegador los mismos módulos de `src/`
 * que el juego, así que miran lo que de verdad se dibuja; las capturas abren `dist/`, lo que se publica.
 * Deja las capturas y `informe.json` en `auditoria/`. Termina con código 1 si algo falla.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { createServer, preview } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));
const out = `${root}auditoria/`;
const read = (path) => JSON.parse(readFileSync(root + path, 'utf8'));
const option = (name) => process.argv.find((arg) => arg.startsWith(`--${name}=`))?.split('=')[1].split(',');

const parts = option('solo') ?? ['relieve', 'costa', 'fallos', 'capturas', 'ura'];
const shots = option('capturas') ?? ['mutriku', 'ondarroa', 'getaria', 'bermeo', 'lekeitio', 'elantxobe', 'gasteiz', 'orozko'];
const towns = read('public/data/municipios-euskadi.json').items;
const inlets = read('src/data/ibai-sarrerak.json');
/** Cuenca a partir de la que un río es grande, en km² (`BIG_BASIN_KM2` en `src/sim/config.ts`). */
const BIG_KM2 = 80;
/** Parte de la malla, en %, que puede quedar como tierra donde el mapa de usos del suelo da agua. */
const BEIGE_MAX = 0.05;
/** Comprobado a mano: ese mapa termina en la frontera, y lo que señala en Irun es la orilla baja de Hendaia. */
const BEIGE_KNOWN = { irun: 0.6 };

/** Reparte la lista entre varias pestañas y devuelve los resultados en orden. */
async function spread(list, tabs, open, work) {
  const results = new Array(list.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(tabs, list.length) }, async () => {
      const page = await open();
      while (next < list.length) {
        const k = next++;
        results[k] = await work(page, list[k]).catch((error) => ({ id: list[k].id, fallo: String(error.message).split('\n')[0] }));
      }
      await page?.context().close();
    }),
  );
  return results;
}

/** En la página: monta el relieve de un municipio como lo hace el juego y mide la malla que se dibuja. */
async function inspectCoast(town) {
  const { frameOf, layerUrls } = await import('/src/town/frame.ts');
  const { loadTown } = await import('/src/town/loader.ts');
  const { loadHeights } = await import('/src/terrain/tiles.ts');
  const { planTiles, resample } = await import('/src/terrain/raster.ts');
  const { loadBaseLayers } = await import('/src/overlays/overlays.ts');
  const { TILE_URL } = await import('/src/config/app.ts');
  const { signal } = new AbortController();
  const frame = frameOf(town);
  const { tiles } = planTiles(frame.bbox, 14);
  const statuses = await Promise.all(
    tiles.map(({ x, y }) =>
      fetch(TILE_URL.replace('{z}', 14).replace('{x}', x).replace('{y}', y)).then((r) => r.status, () => 0),
    ),
  );
  const [raster, { relief }, shores] = await Promise.all([
    loadHeights(frame.bbox, 14, signal),
    loadTown(town, false, signal),
    loadBaseLayers(frame, 256, true, signal).shores,
  ]);
  const { heights } = relief;
  const size = Math.sqrt(heights.length);
  const raw = resample(raster, size);
  const { water, sea, urban } = shores.vertices;

  // Contraste con una capa ajena al arreglo: donde el mapa de usos del suelo no tiene suelo, es agua.
  const landUrl = layerUrls(frame).urban.replace('EDI_FONDO_URBANO', 'CUB_TER_USOS_SUELO');
  const image = await createImageBitmap(await (await fetch(landUrl)).blob());
  const canvas = new OffscreenCanvas(size, size).getContext('2d');
  canvas.drawImage(image, 0, 0, size, size);
  const land = canvas.getImageData(0, 0, size, size).data;

  const count = { mar: 0, alRas: 0, sinDato: 0, antesAlRas: 0, antesBeis: 0, beis: 0 };
  const beige = new Uint8Array(heights.length);
  heights.forEach((z, i) => {
    const official = water?.[i] || sea?.[i];
    if (z <= 0) count.mar++;
    // El plano del mar está en 0: a menos de 10 cm la tarjeta gráfica ya no sabe qué cara va delante.
    if (Math.abs(z) < 0.1) count.alRas++;
    if (!(z > -500)) count.sinDato++;
    if (Math.abs(raw[i]) < 0.1) count.antesAlRas++;
    if (official && !urban?.[i] && raw[i] > 0 && raw[i] <= 3.5) count.antesBeis++;
    if (z > 0 && raw[i] <= 3.5 && land[i * 4 + 3] < 128 && !urban?.[i]) beige[i] = 1;
  });
  // Un bloque es una mancha compacta: se descarta la franja de orilla, donde los dos mapas no calzan al metro.
  beige.forEach((is, i) => {
    if (is && [1, -1, size, -size, size + 1, size - 1, -size + 1, -size - 1].every((d) => beige[i + d])) count.beis++;
  });
  const share = (k) => Math.round((1e4 * k) / heights.length) / 100;
  return {
    id: town.id,
    teselas: statuses.length,
    fallidas: statuses.filter((status) => status !== 200).length,
    capas: { ria: water !== null, mar: sea !== null },
    huecos: raster.data.reduce((sum, z) => sum + (Number.isNaN(z) ? 1 : 0), 0),
    ...Object.fromEntries(Object.entries(count).map(([key, k]) => [key, share(k)])),
    sinDato: count.sinDato,
  };
}

/** Cota más alta que cabe esperar en un encuadre, en metros: el Aitxuri mide 1551. */
const TOP_M = 1600;

/** En la página: el relieve de un municipio llega entero y con cotas creíbles, con detalle de PC y de móvil. */
async function inspectRelief(town) {
  const { frameOf } = await import('/src/town/frame.ts');
  const { loadHeights } = await import('/src/terrain/tiles.ts');
  const { resample } = await import('/src/terrain/raster.ts');
  const rows = [];
  for (const [zoom, size] of [[14, 257], [13, 193]]) {
    const raster = await loadHeights(frameOf(town).bbox, zoom, new AbortController().signal);
    const grid = resample(raster, size);
    rows.push({ zoom, huecos: raster.data.filter(Number.isNaN).length, bajo: Math.min(...grid), alto: Math.max(...grid) });
  }
  return { id: town.id, detalles: rows };
}

/** En la página: mide las zonas inundables del casco con el mismo código que decide el aviso. */
async function inspectUra(town) {
  const { frameOf, layerUrls } = await import('/src/town/frame.ts');
  const { areasOf, classifyLevels, isBlank } = await import('/src/overlays/levels.ts');
  const { townArea } = await import('/src/overlays/masks.ts');
  const { loadBaseLayers } = await import('/src/overlays/overlays.ts');
  const frame = frameOf(town);
  const footprint = await loadBaseLayers(frame, 256, false, new AbortController().signal).footprint;
  if (!footprint) throw new Error('sin huella urbana');
  const response = await fetch(layerUrls(frame).ura);
  if (!response.ok || !response.headers.get('content-type')?.includes('image/png')) throw new Error(`URA: HTTP ${response.status}`);
  const image = await createImageBitmap(await response.blob());
  const canvas = new OffscreenCanvas(image.width, image.height).getContext('2d');
  canvas.drawImage(image, 0, 0);
  const { data, width, height } = canvas.getImageData(0, 0, image.width, image.height);
  const levels = classifyLevels(data, width, height);
  const areas = areasOf(levels, width, height, townArea(footprint, frame.sideM), frame.sideM);
  const all = areasOf(levels, width, height, new Uint8Array(1).fill(1), frame.sideM);
  return { id: town.id, cascoM2: areas.map(Math.round), maquetaM2: all.map(Math.round), aviso: [1, 2, 3].map((step) => isBlank(areas, step)) };
}

const report = { fecha: new Date().toISOString() };
const problems = [];
mkdirSync(`${out}capturas`, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', args: ['--ignore-gpu-blocklist'] });

const dev = await createServer({ root, server: { port: 0, host: '127.0.0.1' }, logLevel: 'error' });
await dev.listen();
const lab = `http://127.0.0.1:${dev.httpServer.address().port}/auditoria-lab`;
const openLab = async () => {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  await page.route(lab, (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
  await page.goto(lab);
  return page;
};

async function coast() {
  const list = towns.filter((town) => town.isCoastal);
  const rows = (report.costa = await spread(list, 6, openLab, (page, town) => page.evaluate(inspectCoast, town)));
  for (const row of rows) {
    const why = [
      row.fallo,
      row.fallidas && `${row.fallidas} teselas fallidas`,
      row.sinDato && 'alturas sin dato',
      row.alRas && `${row.alRas} % de la malla al ras del mar`,
      row.beis > (BEIGE_KNOWN[row.id] ?? BEIGE_MAX) && `${row.beis} % de agua dibujada como tierra`,
      row.capas && !(row.capas.ria && row.capas.mar) && 'falta una lámina oficial de agua',
    ].filter(Boolean);
    if (why.length) problems.push(`Costa · ${row.id}: ${why.join('; ')}`);
  }
  const sum = (key) => rows.reduce((total, row) => total + (row[key] ?? 0), 0);
  console.log(`\nCOSTA · ${rows.length} municipios, ${sum('teselas')} teselas, ${sum('fallidas')} fallidas, ${sum('huecos')} píxeles sin dato`);
  console.log(`  Con malla al ras del mar: ${rows.filter((r) => r.antesAlRas > 0.05).length} en el relieve de origen, ${rows.filter((r) => r.alRas > 0).length} en la maqueta`);
  console.log(`  Con agua por encima de cota 0: ${rows.filter((r) => r.antesBeis > 0.05).length} en el relieve de origen, ${rows.filter((r) => r.beis > (BEIGE_KNOWN[r.id] ?? BEIGE_MAX)).length} en la maqueta`);
  console.table(Object.fromEntries(rows.filter((r) => r.mar > 0 || r.fallo).map(({ id, teselas, mar, antesAlRas, alRas, antesBeis, beis }) => [id, { teselas, mar, antesAlRas, alRas, antesBeis, beis }])));
}

async function relief() {
  const rows = (report.relieve = await spread(towns, 8, openLab, (page, town) => page.evaluate(inspectRelief, town)));
  const bad = rows.filter((row) => row.fallo || row.detalles.some(({ huecos, bajo, alto }) => huecos > 0 || !(bajo > -100) || !(alto < TOP_M)));
  for (const row of bad) problems.push(`Relieve · ${row.id}: ${row.fallo ?? JSON.stringify(row.detalles)}`);
  console.log(`\nRELIEVE · ${rows.length - bad.length} de ${rows.length} municipios enteros y con cotas creíbles, en los dos niveles de detalle`);
}

/** Fallos provocados en Mutriku: qué se corta, y si la maqueta tiene que salir limpia o avisar de que falta relieve. */
const SEA_TILE = '**/14/8084/6000.webp';
const FAILURES = [
  { name: 'tesela de mar abierto en 404', block: [SEA_TILE], status: 404, clean: true },
  { name: 'tesela de mar abierto con error 500', block: [SEA_TILE], status: 500, clean: true },
  { name: 'sin capa oficial de mar', block: ['**/*eema_costeras*'], status: 404, clean: true },
  { name: 'sin capa oficial de mar ni tesela', block: [SEA_TILE, '**/*eema_costeras*'], status: 404, clean: true },
  { name: 'tesela de tierra en 404 con detalle alto', block: ['**/14/8082/6002.webp'], status: 404, clean: true },
  { name: 'tesela de tierra en 404 con los dos detalles', block: ['**/14/8082/6002.webp', '**/13/4041/3001.webp'], status: 404, clean: false },
];

async function failures() {
  const town = towns.find(({ id }) => id === 'mutriku');
  const rows = (report.fallos = await spread(FAILURES, 3, async () => null, async (_, { name, block, status, clean }) => {
    const page = await openLab();
    for (const pattern of block) await page.route(pattern, (route) => route.fulfill({ status, headers: { 'access-control-allow-origin': '*' } }));
    const result = await page.evaluate(inspectCoast, town).catch((error) => ({ aviso: /Relieve incompleto/.test(error.message), error: error.message }));
    await page.context().close();
    const good = clean ? result.sinDato === 0 && result.alRas === 0 && result.beis <= BEIGE_MAX : result.aviso === true;
    if (!good) problems.push(`Fallo provocado · ${name}: ${JSON.stringify(result)}`);
    return { name, bien: good, ...result };
  }));
  console.log(`\nFALLOS PROVOCADOS EN MUTRIKU`);
  for (const { name, bien, aviso, mar, beis } of rows) console.log(`  ${bien ? 'bien' : 'MAL '}  ${name}: ${aviso ? 'aviso de relieve incompleto' : `mar ${mar} %, tierra falsa ${beis} %`}`);
}

async function captures() {
  if (!existsSync(`${root}dist/index.html`)) throw new Error('Falta dist/: ejecuta antes «npm run build».');
  const site = await preview({ root, preview: { port: 0, host: '127.0.0.1' }, logLevel: 'error' });
  const base = `http://127.0.0.1:${site.httpServer.address().port}/`;
  const open = async () => (await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1.5 })).newPage();
  const list = shots.map((id) => towns.find((town) => town.id === id) ?? { id });
  const rows = (report.capturas = await spread(list, 3, open, async (page, { id }) => {
    const errors = [];
    const onConsole = (message) => message.type() === 'error' && errors.push(message.text());
    const onError = (error) => errors.push(error.message);
    const onResponse = (response) => response.status() >= 400 && errors.push(`HTTP ${response.status()} ${response.url()}`);
    page.on('console', onConsole).on('pageerror', onError).on('response', onResponse);
    await page.goto(`${base}?herria=${id}`);
    await page.waitForSelector('#app[data-phase="prep"] #see-risk:visible', { timeout: 45000 });
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `${out}capturas/${id}.png` });
    await page.click('#see-risk');
    const notices = [];
    for (const step of [1, 2, 3]) {
      if (step > 1) await page.click(`#guided [data-ura]:nth-child(${step})`);
      await page.waitForSelector(`#guided [data-ura]:nth-child(${step})[aria-pressed="true"]`);
      await page.waitForTimeout(step === 1 ? 1000 : 150);
      notices.push(await page.isVisible('#guided-blank'));
      if (step === 1) await page.screenshot({ path: `${out}capturas/${id}-ura10.png` });
    }
    page.off('console', onConsole).off('pageerror', onError).off('response', onResponse);
    return { id, errores: errors, aviso: notices };
  }));
  await site.close();
  for (const row of rows) {
    if (row.fallo) problems.push(`Captura · ${row.id}: ${row.fallo}`);
    for (const error of row.errores ?? []) problems.push(`Captura · ${row.id}: ${error}`);
  }
  console.log(`\nCAPTURAS · ${rows.length} localidades en auditoria/capturas/, ${rows.reduce((sum, r) => sum + (r.errores?.length ?? 1), 0)} errores de consola o de red`);
}

async function ura() {
  const rows = (report.ura = await spread(towns, 6, openLab, (page, town) =>
    page.evaluate(inspectUra, town).catch(() => page.evaluate(inspectUra, town)),
  ));
  for (const row of rows) if (row.fallo) problems.push(`URA · ${row.id}: ${row.fallo}`);
  const good = rows.filter((row) => !row.fallo);
  const bigRiver = (id) => (inlets[id] ?? []).reduce((sum, [, , km2]) => sum + km2, 0) >= BIG_KM2;
  console.log(`\nURA · ${good.length} municipios leídos de ${towns.length}`);
  ['% 10 (T=10)', '% 1 (T=100)', '% 0,2 (T=500)'].forEach((name, k) => {
    const blank = good.filter((row) => row.aviso[k]);
    console.log(`  ${name}: ${good.length - blank.length} con zonas inundables en el casco, ${blank.length} con aviso: ${blank.map(({ id }) => id + (bigRiver(id) ? ' (río grande)' : '')).join(', ')}`);
  });
}

const run = { relieve: relief, costa: coast, fallos: failures, capturas: captures, ura };
for (const part of parts) await run[part]();
await browser.close();
await dev.close();

// Lo que promete cada parte tiene que coincidir: el aviso que se ve en la web publicada y el recuento.
for (const { id, aviso } of report.capturas ?? []) {
  const counted = report.ura?.find((row) => row.id === id)?.aviso;
  if (aviso && counted && String(aviso) !== String(counted)) problems.push(`Aviso de URA · ${id}: la web enseña ${aviso} y el recuento da ${counted}`);
}
report.problemas = problems;
writeFileSync(`${out}informe.json`, `${JSON.stringify(report, null, 1)}\n`);
console.log(problems.length ? `\n${problems.length} PROBLEMAS\n  ${problems.join('\n  ')}` : '\nSin problemas.');
process.exit(problems.length ? 1 : 0);
