/**
 * Asigna a cada municipio su río principal, con el nombre oficial, y los puntos del cauce donde puede ir su rótulo.
 *
 * Sale de la red hidrográfica de URA, la misma que dibuja la capa `has_rios`. El WMS no contesta a
 * `GetFeatureInfo` en esa capa y no hay WFS, así que se usan los ficheros que publica geoEuskadi en
 * https://www.geo.euskadi.eus/cartografia/DatosDescarga/Aguas_Interiores/HIDROGRAFIA/
 *
 *   URA0202LRiosCAPV_ETRS89.zip        ríos y regatas, con nombre
 *   URA0202LMasasRioCAPV_ETRS89.zip    masas de agua: los ríos principales
 *
 * Descomprimidos en una misma carpeta (vale con subcarpetas):
 *
 *   node tools/ibaiak.mjs <carpeta>            # solo enseña el resultado
 *   node tools/ibaiak.mjs <carpeta> --escribir # además actualiza el índice y `src/data/ibai-bideak.json`
 *
 * La huella de los cascos (`WMS_KARTOGRAFIA`) se guarda en `<carpeta>/cascos` para no pedirla dos veces.
 *
 * Qué río se elige, entre los que tienen nombre y pasan por el encuadre:
 *   1. los que tocan el casco (150 m), los que pasan cerca de un núcleo pequeño (300 m) y, a menos de 500 m,
 *      los de 10 km o más y las masas de agua. Gana el más largo y céntrico; entre los dos primeros grupos,
 *      las masas de agua llevan ventaja;
 *   2. si solo hay regatas de menos de 2,5 km, el río de 20 km o más que pase más cerca del casco;
 *   3. si tampoco, la regata. Y si no hay nada de eso, el municipio se queda sin río.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = new URL('../', import.meta.url);
const [dir, flag] = process.argv.slice(2);
if (!dir) throw new Error('Falta la carpeta con los ficheros de URA');

/**
 * Nombres que no salen tal cual de URA: [euskera, castellano si es distinto]. Los pares vienen de la propia
 * capa («IHUDA (AYUDA)»), de los nombres bilingües de sus masas de agua o de la BTA de geoEuskadi.
 */
const NAMES = {
  NERBIOI: ['Nerbioi', 'Nervión'],
  CADAGUA: ['Kadagua', 'Cadagua'],
  BUTROE: ['Butroe', 'Butrón'],
  BAIA: ['Baia', 'Bayas'],
  'IHUDA (AYUDA)': ['Ihuda', 'Ayuda'],
  'JUGALEZ (INGLARES)': ['Jugalez', 'Inglares'],
  'DULANTZI / ALEGRÍA': ['Dulantzi', 'Alegría'],
  'EGA DE AZAZETA': ['Azazetako Ega', 'Ega de Azazeta'],
  'SANTA ENGRACIA / UNDABE': ['Undabe', 'Santa Engracia'],
  'BOSTIBAIETA (ALBINA)': ['Bostibaieta', 'Albina'],
  'CONCHAVAL (YÉCORA)': ['Conchaval'],
  'ARIOLA (AIXOLA)': ['Ariola'],
  AISTORA: ['Aistora', 'Istora'],
  HERRERÍAS: ['Herrerias', 'Herrerías'],
  CALERA: ['Kalera', 'Calera'],
  ZALLA: ['Zalla', 'Zayas'],
  BADILLO: ['Badillo', 'Vadillo'],
  ORDOÑANA: ['Erdoñana', 'Ordoñana'],
};

/** Elegidos a mano. Por Eltziego pasa el Riomayor, pero la crecida de la maqueta entra por el Ebro. */
const CHOSEN = { eltziego: 'EBRO' };

const files = fs.readdirSync(dir, { recursive: true }).map(String);
const find = (name) => {
  const file = files.find((f) => f.endsWith(name));
  if (!file) throw new Error(`No está ${name} en ${dir}`);
  return path.join(dir, file);
};

// 1. Lectura de los ficheros.
const cp1252 = new TextDecoder('windows-1252');
const byteOf = new Map(Array.from({ length: 256 }, (_, i) => [cp1252.decode(Uint8Array.of(i)), i]));
/** La capa de ríos trae las tildes codificadas dos veces en UTF-8. */
const mend = (text) =>
  /[ÃÂ]/.test(text) ? new TextDecoder().decode(Uint8Array.from(text, (ch) => byteOf.get(ch) ?? 63)) : text;

function readTable(file, columns) {
  const b = fs.readFileSync(file);
  const [count, start, size] = [b.readUInt32LE(4), b.readUInt16LE(8), b.readUInt16LE(10)];
  const fields = [];
  for (let p = 32, at = 1; b[p] !== 13; p += 32) {
    const name = b.toString('latin1', p, p + 11).replace(/\0.*$/, '');
    if (columns.includes(name)) fields.push({ name, at, end: at + b[p + 16] });
    at += b[p + 16];
  }
  return Array.from({ length: count }, (_, i) =>
    Object.fromEntries(
      fields.map(({ name, at, end }) => {
        const o = start + i * size;
        return [name, mend(b.toString('utf8', o + at, o + end).replace(/\0/g, '').trim())];
      }),
    ),
  );
}

const R = 6378137;
const RAD = Math.PI / 180;
/** De ETRS89 / UTM 30N a EPSG:3857. */
function toMercator(x, y) {
  const f = 1 / 298.257222101;
  const e2 = f * (2 - f);
  const ep = e2 / (1 - e2);
  const e1 = (1 - Math.sqrt(1 - e2)) / (1 + Math.sqrt(1 - e2));
  const mu = y / 0.9996 / (R * (1 - e2 / 4 - (3 * e2 ** 2) / 64 - (5 * e2 ** 3) / 256));
  const p =
    mu +
    ((3 * e1) / 2 - (27 * e1 ** 3) / 32) * Math.sin(2 * mu) +
    ((21 * e1 ** 2) / 16 - (55 * e1 ** 4) / 32) * Math.sin(4 * mu) +
    ((151 * e1 ** 3) / 96) * Math.sin(6 * mu);
  const s = Math.sin(p);
  const c = ep * Math.cos(p) ** 2;
  const t = Math.tan(p) ** 2;
  const nu = R / Math.sqrt(1 - e2 * s * s);
  const rho = (R * (1 - e2)) / (1 - e2 * s * s) ** 1.5;
  const d = (x - 500000) / (nu * 0.9996);
  const lat =
    p -
    ((nu * Math.tan(p)) / rho) *
      (d ** 2 / 2 -
        ((5 + 3 * t + 10 * c - 4 * c * c - 9 * ep) * d ** 4) / 24 +
        ((61 + 90 * t + 298 * c + 45 * t * t - 252 * ep - 3 * c * c) * d ** 6) / 720);
  const lon =
    -3 * RAD +
    (d - ((1 + 2 * t + c) * d ** 3) / 6 + ((5 - 2 * c + 28 * t - 3 * c * c + 8 * ep + 24 * t * t) * d ** 5) / 120) /
      Math.cos(p);
  return [R * lon, R * Math.log(Math.tan(Math.PI / 4 + lat / 2))];
}

/** Líneas de un .shp, con un vértice cada 15 m como mucho. Las que no hacen falta se dejan vacías. */
function readLines(file, wanted = () => true) {
  const b = fs.readFileSync(file);
  const lines = [];
  for (let p = 100; p < b.length; p += 8 + b.readUInt32BE(p + 4) * 2) {
    const q = p + 8;
    const parts = [];
    if (b.readInt32LE(q) !== 0 && wanted(lines.length)) {
      const [np, nv] = [b.readInt32LE(q + 36), b.readInt32LE(q + 40)];
      for (let k = 0; k < np; k++) {
        const from = b.readInt32LE(q + 44 + 4 * k);
        const to = k + 1 < np ? b.readInt32LE(q + 48 + 4 * k) : nv;
        const line = [];
        let last = null;
        for (let v = from; v < to; v++) {
          const o = q + 44 + 4 * np + 16 * v;
          const spot = [b.readDoubleLE(o), b.readDoubleLE(o + 8)];
          if (last && v < to - 1 && Math.hypot(spot[0] - last[0], spot[1] - last[1]) < 15) continue;
          line.push(toMercator(...spot));
          last = spot;
        }
        parts.push(line);
      }
    }
    lines.push(parts);
  }
  return lines;
}

const table = readTable(find('0202LRiosCAPV_ETRS89.dbf'), ['NOMBRE', 'LONGITU', 'UH']);
/** Sin nombre, con un código en su lugar o con el nombre de un embalse: no valen. */
const named = (name) => /\p{Lu}{2}/u.test(name) && !/^SIN (NOMBRE|DENOM)|EMBALSE/.test(name);
const shapes = readLines(find('0202LRiosCAPV_ETRS89.shp'), (i) => named(table[i].NOMBRE));
/** La ría se dibuja como un tramo aparte. URA llama Nerbioi a la del Ibaizabal. */
const riverOf = (name) =>
  name === 'IBAIZABAL TRANSICIÓN' ? 'NERBIOI' : name.replace(/\s*TRANSICIÓN\s*/, '').trim();

const reaches = [];
table.forEach(({ NOMBRE, LONGITU, UH }, i) => {
  if (!named(NOMBRE) || !shapes[i]?.length) return;
  const all = shapes[i].flat();
  const xs = all.map(([x]) => x);
  const ys = all.map(([, y]) => y);
  const box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  const name = riverOf(NOMBRE);
  const tidal = NOMBRE.includes('TRANSICIÓN');
  reaches.push({ name, key: `${name}|${UH}`, metres: +LONGITU, parts: shapes[i], box, tidal });
});
/** Largo de cada río: la suma de sus tramos si es grande; si no, el tramo mayor, que hay arroyos homónimos. */
const lengths = new Map();
for (const { key, metres } of reaches) lengths.set(key, [...(lengths.get(key) ?? []), metres]);
for (const [key, all] of lengths) {
  const most = Math.max(...all);
  lengths.set(key, most >= 10000 ? all.reduce((a, b) => a + b, 0) : most);
}

const BIN = 100;
const bin = (x, y) => `${Math.floor(x / BIN)},${Math.floor(y / BIN)}`;
const official = new Set();
for (const [x, y] of readLines(find('0202LMasasRioCAPV_ETRS89.shp')).flat(2)) official.add(bin(x, y));

// 2. Casco de cada municipio.
const N = 256;
const items = JSON.parse(fs.readFileSync(new URL('public/data/municipios-euskadi.json', ROOT), 'utf8')).items;
/** Mismos encuadres que `src/town/frame.ts`. */
function frameOf(t) {
  const x = R * t.lon * RAD;
  const y = R * Math.log(Math.tan(Math.PI / 4 + (t.lat * RAD) / 2));
  const half = ((t.sideKm ?? 3.8) * 500) / Math.cos(t.lat * RAD);
  const box =
    t.id === 'ondarroa' ? [-273731, 5358271, -268507, 5363495] : [x - half, y - half, x + half, y + half];
  return { x, y, box, side: box[2] - box[0], scale: Math.cos(t.lat * RAD) };
}

const cache = path.join(dir, 'cascos');
fs.mkdirSync(cache, { recursive: true });
const queue = items.filter(({ id }) => !fs.existsSync(path.join(cache, `${id}.png`)));
async function fetchTowns() {
  for (let t = queue.shift(); t; t = queue.shift()) {
    const url =
      'https://www.geo.euskadi.eus/WMS_KARTOGRAFIA?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap' +
      `&LAYERS=EDI_FONDO_URBANO,EDI_GENERICAS&STYLES=,&CRS=EPSG:3857&BBOX=${frameOf(t).box.map((v) => v.toFixed(1))}` +
      '&WIDTH=1024&HEIGHT=1024&FORMAT=image/png&TRANSPARENT=TRUE';
    const image = Buffer.from(await (await fetch(url, { signal: AbortSignal.timeout(30000) })).arrayBuffer());
    if (image.toString('latin1', 1, 4) !== 'PNG') throw new Error(`Sin huella urbana de ${t.id}`);
    fs.writeFileSync(path.join(cache, `${t.id}.png`), image);
  }
}
await Promise.all(Array.from({ length: 8 }, fetchTowns));

/** Celdas edificadas de un PNG de 1024 px (RGBA, sin entrelazar), en una malla de `N`. */
function readBuilt(file) {
  const b = fs.readFileSync(file);
  const data = [];
  for (let p = 8; p < b.length; p += 12 + b.readUInt32BE(p)) {
    if (b.toString('latin1', p + 4, p + 8) === 'IDAT') data.push(b.subarray(p + 8, p + 8 + b.readUInt32BE(p)));
  }
  const raw = zlib.inflateSync(Buffer.concat(data));
  const [px, row] = [1024, 4096];
  const out = Buffer.alloc(row * px);
  const count = new Uint8Array(N * N);
  for (let y = 0; y < px; y++) {
    const filter = raw[y * (row + 1)];
    for (let x = 0; x < row; x++) {
      const i = y * row + x;
      const a = x > 3 ? out[i - 4] : 0;
      const u = y ? out[i - row] : 0;
      const c = x > 3 && y ? out[i - row - 4] : 0;
      let guess = 0;
      if (filter === 1) guess = a;
      else if (filter === 2) guess = u;
      else if (filter === 3) guess = (a + u) >> 1;
      else if (filter === 4) {
        const [da, du, dc] = [Math.abs(u - c), Math.abs(a - c), Math.abs(a + u - 2 * c)];
        guess = da <= du && da <= dc ? a : du <= dc ? u : c;
      }
      out[i] = raw[y * (row + 1) + 1 + x] + guess;
      if (x % 4 === 3 && out[i] > 40) count[(y >> 2) * N + (x >> 4)]++;
    }
  }
  return count.map((dots) => (dots >= 5 ? 1 : 0));
}

/** Distancia de cada celda a la marcada más próxima, en celdas. La malla lleva un margen para no mirar los bordes. */
function distances(marked) {
  const w = N + 2;
  const d = new Float32Array(w * w).fill(1e9);
  const at = (i) => (Math.floor(i / N) + 1) * w + (i % N) + 1;
  for (let i = 0; i < marked.length; i++) if (marked[i]) d[at(i)] = 0;
  const relax = (i, back) => {
    const straight = Math.min(d[i - back], d[i - back * w]) + 1;
    const slanted = Math.min(d[i - back * (w + 1)], d[i - back * (w - 1)]) + Math.SQRT2;
    d[i] = Math.min(d[i], straight, slanted);
  };
  for (let y = 1; y <= N; y++) for (let x = 1; x <= N; x++) relax(y * w + x, 1);
  for (let y = N; y > 0; y--) for (let x = N; x > 0; x--) relax(y * w + x, -1);
  return Float32Array.from(marked, (_, i) => d[at(i)]);
}

/** Distancia al casco, en metros: el núcleo más céntrico, con edificios a menos de 30 m unos de otros. */
function townDistance(built, cx, cy, cellM) {
  const near = distances(built);
  const seen = new Uint8Array(N * N);
  let [most, town] = [0, []];
  for (let start = 0; start < seen.length; start++) {
    if (seen[start] || near[start] * cellM > 16) continue;
    const cells = [start];
    seen[start] = 1;
    let weight = 0;
    for (const cell of cells) {
      const [x, y] = [cell % N, Math.floor(cell / N)];
      const away = Math.hypot(x - cx, y - cy) * cellM;
      if (built[cell] && away < 1500) weight += Math.exp(-away / 350);
      for (let v = Math.max(0, y - 1); v <= Math.min(N - 1, y + 1); v++) {
        for (let u = Math.max(0, x - 1); u <= Math.min(N - 1, x + 1); u++) {
          const next = v * N + u;
          if (seen[next] || near[next] * cellM > 16) continue;
          seen[next] = 1;
          cells.push(next);
        }
      }
    }
    if (weight > most) [most, town] = [weight, cells];
  }
  const mask = new Uint8Array(N * N);
  for (const cell of town) {
    if (built[cell] && Math.hypot((cell % N) - cx, Math.floor(cell / N) - cy) * cellM < 1700) mask[cell] = 1;
  }
  return distances(mask).map((cells) => cells * cellM);
}

// 3. Río de cada municipio.
function riversOf(t) {
  const { x, y, box, side, scale } = frameOf(t);
  const cellM = (side * scale) / N;
  const toTown = townDistance(
    readBuilt(path.join(cache, `${t.id}.png`)),
    ((x - box[0]) / side) * N,
    ((box[3] - y) / side) * N,
    cellM,
  );
  const rivers = new Map();
  for (const reach of reaches) {
    if (reach.box[2] < box[0] || reach.box[0] > box[2] || reach.box[3] < box[1] || reach.box[1] > box[3]) continue;
    const river = rivers.get(reach.key) ?? {
      name: reach.name, length: lengths.get(reach.key), inside: 0, main: 0, centre: Infinity, town: Infinity, points: [],
    };
    for (const line of reach.parts) {
      line.forEach(([a, b], k) => {
        if (a <= box[0] || a >= box[2] || b <= box[1] || b >= box[3]) return;
        const at = [(a - box[0]) / side, (box[3] - b) / side];
        const next = line[k + 1];
        const metres = next ? Math.hypot(next[0] - a, next[1] - b) * scale : 0;
        river.inside += metres;
        if (reach.tidal || official.has(bin(a, b))) river.main += metres;
        river.centre = Math.min(river.centre, Math.hypot(a - x, b - y) * scale);
        river.town = Math.min(river.town, toTown[Math.floor(at[1] * N) * N + Math.floor(at[0] * N)]);
        river.points.push(at);
      });
    }
    if (river.points.length) rivers.set(reach.key, river);
  }
  return [...rivers.values()].filter(({ inside }) => inside >= 300);
}

const isOfficial = ({ main, inside }) => main > inside / 2;
/** Toca el casco o pasa cerca de un núcleo pequeño. */
const isNear = ({ town, centre }) => town <= 150 || (town <= 300 && centre <= 500);
const weigh = (river) =>
  (Math.sqrt(river.length) / (river.centre + 300)) * (isNear(river) && isOfficial(river) ? 3 : 1);

function mainRiver(rivers) {
  const close = rivers
    .filter(
      (river) => isNear(river) || (river.town <= 500 && (river.length >= 10000 || isOfficial(river))),
    )
    .toSorted((a, b) => weigh(b) - weigh(a));
  const large = rivers.filter(({ length, town }) => length >= 20000 && town <= 1700).toSorted((a, b) => a.town - b.town);
  return close.find(({ length }) => length >= 2500) ?? large[0] ?? close[0];
}

const title = (name) => name.toLocaleLowerCase('es').replace(/(^|[\s-])\p{L}/gu, (ch) => ch.toLocaleUpperCase('es'));
const properName = (name) => NAMES[name] ?? [title(name).replace(/ (De|Del|La|El|Los|Las) /g, (w) => w.toLowerCase())];

/** Hasta 16 puntos repartidos por el cauce y separados del borde de la maqueta. */
function spots(points) {
  const inner = points.filter((p) => p.every((v) => v > 0.07 && v < 0.93));
  const pool = inner.length ? inner : points;
  const chosen = [pool[0]];
  while (chosen.length < 16) {
    let [far, next] = [0.04, null];
    for (const p of pool) {
      const gap = Math.min(...chosen.map((q) => Math.hypot(p[0] - q[0], p[1] - q[1])));
      if (gap > far) [far, next] = [gap, p];
    }
    if (!next) break;
    chosen.push(next);
  }
  return chosen.map((p) => p.map((v) => +v.toFixed(3)));
}

const paths = {};
const report = [];
for (const t of items) {
  const rivers = riversOf(t);
  const river = rivers.find(({ name }) => name === CHOSEN[t.id]) ?? mainRiver(rivers);
  const [name, nameEs] = river ? properName(river.name) : [];
  const was = [t.river, t.riverEs].filter(Boolean).join(' / ');
  delete t.river;
  delete t.riverEs;
  if (name) t.river = name;
  if (nameEs) t.riverEs = nameEs;
  if (river) paths[t.id] = spots(river.points);
  const others = rivers.filter((r) => r !== river).toSorted((a, b) => weigh(b) - weigh(a));
  report.push({ id: t.id, name, nameEs, was, river, others });
}

for (const { id, name, nameEs, was, river, others } of report) {
  const describe = (r) => `${r.name} ${Math.round(r.centre)}/${Math.round(r.town)} m, ${Math.round(r.length / 1000)} km`;
  console.log(
    `${id}: ${name ?? '—'}${nameEs ? ` / ${nameEs}` : ''}${river ? ` [${describe(river)}]` : ''}` +
      `${was ? ` (antes ${was})` : ''} · ${others.slice(0, 2).map(describe).join(' · ')}`,
  );
}
console.log(`${Object.keys(paths).length} municipios con río, de ${items.length}`);

if (flag === '--escribir') {
  const file = new URL('public/data/municipios-euskadi.json', ROOT);
  const index = JSON.parse(fs.readFileSync(file, 'utf8'));
  const rivers = new Map(items.map((t) => [t.id, t]));
  index.sources.rios =
    'URA, Uraren Euskal Agentzia: red hidrográfica y masas de agua de la CAPV (geoEuskadi); río principal según tools/ibaiak.mjs';
  for (const t of index.items) {
    const { river, riverEs } = rivers.get(t.id);
    delete t.river;
    delete t.riverEs;
    Object.assign(t, river && { river }, riverEs && { riverEs });
  }
  fs.writeFileSync(file, `${JSON.stringify(index)}\n`);
  const lines = Object.keys(paths).sort().map((id) => `${JSON.stringify(id)}:${JSON.stringify(paths[id])}`);
  fs.writeFileSync(new URL('src/data/ibai-bideak.json', ROOT), `{\n${lines.join(',\n')}\n}\n`);
}
