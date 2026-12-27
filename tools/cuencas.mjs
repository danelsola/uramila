/**
 * Calcula por dónde entran los ríos en el encuadre de cada municipio y cuánta cuenca traen.
 *
 * Desde dentro de una maqueta de 3,8 km no se puede saber: la cuenca del Oria o del Nerbioi queda
 * fuera, y en el borde la acumulación de flujo es casi cero. Por eso se calcula una sola vez, aquí,
 * con el relieve de toda Euskadi (Mapterhorn, z=10), y el juego solo lee el resultado.
 *
 * Solo hace falta repetirlo si cambian las coordenadas o el encuadre de `municipios-euskadi.json`:
 *
 *   npm i --no-save sharp
 *   node tools/cuencas.mjs
 *
 * Escribe `src/data/ibai-sarrerak.json`: por municipio, hasta tres entradas de mayor a menor cuenca,
 * como [x, y, km2, x de salida, y de salida], con x e y en fracción del encuadre desde el noroeste.
 * Con `null` en la salida, el río acaba en el mar o dentro del encuadre.
 */
import fs from 'node:fs';
import sharp from 'sharp';

const ROOT = new URL('../', import.meta.url);

// 1. Relieve amplio.
const z = 10,
  O = 20037508.342789244,
  R = 6378137,
  ts = (2 * O) / 2 ** z;
const X = (lon) => (R * lon * Math.PI) / 180,
  Y = (lat) => R * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
const x0 = Math.floor((X(-4.35) + O) / ts),
  x1 = Math.floor((X(-1.45) + O) / ts),
  y0 = Math.floor((O - Y(43.62)) / ts),
  y1 = Math.floor((O - Y(42.25)) / ts);
const W = (x1 - x0 + 1) * 512,
  H = (y1 - y0 + 1) * 512,
  dem = new Float32Array(W * H);
const jobs = [];
for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) jobs.push([x, y]);
async function one([x, y]) {
  const r = await fetch(`https://tiles.mapterhorn.com/${z}/${x}/${y}.webp`);
  if (!r.ok) throw new Error(`Tesela ${x}/${y}: ${r.status}`);
  const b = Buffer.from(await r.arrayBuffer());
  const { data, info } = await sharp(b).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let j = 0; j < 512; j++)
    for (let i = 0; i < 512; i++) {
      const p = (j * 512 + i) * info.channels;
      dem[((y - y0) * 512 + j) * W + (x - x0) * 512 + i] =
        data[p] * 256 + data[p + 1] + data[p + 2] / 256 - 32768;
    }
}
while (jobs.length) await Promise.all(jobs.splice(0, 6).map(one));
const mpp = ts / 512,
  left = -O + x0 * ts,
  top = O - y0 * ts;

// 2. Relleno de depresiones, dirección de flujo y cuenca acumulada.
const N = W * H;
// montículo binario por cota
const fill = new Float64Array(N),
  recv = new Int32Array(N).fill(-1),
  state = new Uint8Array(N);
let hk = new Float64Array(1 << 20),
  hv = new Int32Array(1 << 20),
  hn = 0;
const push = (k, v) => {
  if (hn === hk.length) {
    const a = new Float64Array(hn * 2),
      b = new Int32Array(hn * 2);
    a.set(hk);
    b.set(hv);
    hk = a;
    hv = b;
  }
  let i = hn++;
  while (i > 0) {
    const p = (i - 1) >> 1;
    if (hk[p] <= k) break;
    hk[i] = hk[p];
    hv[i] = hv[p];
    i = p;
  }
  hk[i] = k;
  hv[i] = v;
};
const pop = () => {
  const v = hv[0];
  const k = hk[--hn],
    w = hv[hn];
  let i = 0;
  for (;;) {
    let c = 2 * i + 1;
    if (c >= hn) break;
    if (c + 1 < hn && hk[c + 1] < hk[c]) c++;
    if (hk[c] >= k) break;
    hk[i] = hk[c];
    hv[i] = hv[c];
    i = c;
  }
  hk[i] = k;
  hv[i] = w;
  return v;
};
// el mar: cotas <=0 conectadas con el borde norte
const sea = new Uint8Array(N);
const q = [];
for (let i = 0; i < W; i++)
  if (dem[i] <= 0) {
    sea[i] = 1;
    q.push(i);
  }
while (q.length) {
  const c = q.pop(),
    x = c % W;
  for (const d of [x ? c - 1 : -1, x < W - 1 ? c + 1 : -1, c - W, c + W])
    if (d >= 0 && d < N && !sea[d] && dem[d] <= 0) {
      sea[d] = 1;
      q.push(d);
    }
}
const seed = (c) => {
  if (!state[c]) {
    state[c] = 1;
    fill[c] = dem[c];
    push(dem[c], c);
  }
};
for (let c = 0; c < N; c++) if (sea[c]) state[c] = 2;
for (let c = 0; c < N; c++) {
  const x = c % W,
    y = (c - x) / W;
  if (state[c]) continue;
  if (x === 0 || y === 0 || x === W - 1 || y === H - 1) {
    seed(c);
    continue;
  }
  for (const d of [c - 1, c + 1, c - W, c + W])
    if (sea[d]) {
      seed(c);
      recv[c] = d;
      break;
    }
}
const order = new Int32Array(N);
let on = 0;
while (hn) {
  const c = pop();
  order[on++] = c;
  const x = c % W,
    y = (c - x) / W;
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const u = x + dx,
        v = y + dy;
      if (u < 0 || v < 0 || u >= W || v >= H) continue;
      const d = v * W + u;
      if (state[d]) continue;
      state[d] = 1;
      recv[d] = c;
      fill[d] = Math.max(dem[d], fill[c] + 1e-4);
      push(fill[d], d);
    }
}
const acc = new Float64Array(N);
for (let c = 0; c < N; c++) {
  const y = Math.floor(c / W);
  const lat = 2 * Math.atan(Math.exp((top - (y + 0.5) * mpp) / R)) - Math.PI / 2;
  acc[c] = (mpp * Math.cos(lat)) ** 2 / 1e6;
}
// descenso más pronunciado donde lo hay
for (let k = 0; k < on; k++) {
  const c = order[k];
  if (recv[c] < 0 || sea[recv[c]]) continue;
  const x = c % W,
    y = (c - x) / W;
  let best = recv[c],
    s = 0;
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++) {
      const u = x + dx,
        v = y + dy;
      if ((!dx && !dy) || u < 0 || v < 0 || u >= W || v >= H) continue;
      const d = v * W + u;
      if (sea[d]) continue;
      const g = (fill[c] - fill[d]) / Math.hypot(dx, dy);
      if (g > s) {
        s = g;
        best = d;
      }
    }
  recv[c] = best;
}
for (let k = on - 1; k >= 0; k--) {
  const c = order[k];
  if (recv[c] >= 0) acc[recv[c]] += acc[c];
}
const items = JSON.parse(fs.readFileSync(new URL('public/data/municipios-euskadi.json', ROOT), 'utf8')).items;
/**
 * Ríos que no cuentan como entrada. En Hondarribia el Bidasoa pasa por el borde, ya convertido en estuario:
 * su nivel es el del mar y no inunda el casco. Allí entra la regata Jaizubia, que sin esto se descartaría
 * por pequeña al lado del Bidasoa.
 */
const ESTUARY_KM2 = { hondarribia: 100 };
/**
 * Aquí el río sale del encuadre y vuelve a entrar más abajo. Contado en los dos pasos, al de arriba solo le
 * llegaba la mitad del caudal; la segunda entrada se queda solo con la cuenca que recoge por fuera. Pasa en
 * otros 14 municipios, donde corregirlo no mejoraba la partida (véase el README).
 */
const COUNT_ONCE = new Set(['basauri', 'legorreta']);
const out = {};
const r3 = (v) => +v.toFixed(3);
for (const t of items) {
  const cx = (R * t.lon * Math.PI) / 180,
    cy = R * Math.log(Math.tan(Math.PI / 4 + (t.lat * Math.PI) / 360)),
    S = ((t.sideKm ?? 3.8) * 1000) / Math.cos((t.lat * Math.PI) / 180);
  const X0 = (cx - S / 2 - left) / mpp,
    Y0 = (top - cy - S / 2) / mpp,
    sz = S / mpp;
  const inside = (c) => {
    const x = c % W,
      y = (c - x) / W;
    return x + 0.5 >= X0 && x + 0.5 < X0 + sz && y + 0.5 >= Y0 && y + 0.5 < Y0 + sz;
  };
  const frac = (c) => {
    const x = c % W,
      y = (c - x) / W;
    return [Math.min(1, Math.max(0, (x + 0.5 - X0) / sz)), Math.min(1, Math.max(0, (y + 0.5 - Y0) / sz))];
  };
  const ents = [];
  const a = Math.floor(X0) - 1,
    b = Math.ceil(X0 + sz) + 1,
    e = Math.floor(Y0) - 1,
    f = Math.ceil(Y0 + sz) + 1;
  let maxIn = 0,
    seaN = 0,
    tot = 0;
  for (let y = e; y <= f; y++)
    for (let x = a; x <= b; x++) {
      const c = y * W + x;
      if (inside(c)) {
        maxIn = Math.max(maxIn, acc[c]);
        tot++;
        if (sea[c]) seaN++;
      }
      if (inside(c) || sea[c] || recv[c] < 0 || sea[recv[c]] || !inside(recv[c])) continue;
      let p = recv[c],
        len = 0;
      const start = p;
      while (p >= 0 && !sea[p] && inside(p)) {
        len += mpp * Math.cos((t.lat * Math.PI) / 180);
        p = recv[p];
      }
      const toSea = p >= 0 && sea[p] === 1 && inside(p);
      ents.push({ start, end: p, km2: acc[c], in: frac(start), out: p < 0 || toSea ? null : frac(p), len, z: dem[start] });
    }
  ents.sort((u, v) => v.km2 - u.km2);
  const rivers = ents.filter((u) => u.km2 < (ESTUARY_KM2[t.id] ?? Infinity));
  const long = rivers.filter((u) => u.len >= 500 || (!u.out && u.len > 200));
  const big = long[0]?.km2 ?? 0;
  const keep = [];
  for (const u of long) {
    if (keep.length === 3) break;
    if (u.km2 < 1.5 || u.km2 < big * 0.06) break;
    if (keep.some((k) => Math.hypot(k.in[0] - u.in[0], k.in[1] - u.in[1]) < 0.08)) continue;
    keep.push(u);
  }
  if (COUNT_ONCE.has(t.id)) {
    const whole = keep.map((k) => +k.km2.toFixed(1));
    keep.forEach((k, i) => {
      if (!k.out) return;
      let p = k.end;
      while (p >= 0 && !sea[p] && !inside(p)) p = recv[p];
      const again = keep.find((other) => other !== k && other.start === p);
      if (again) again.km2 -= whole[i];
    });
    keep.sort((u, v) => v.km2 - u.km2);
  }
  if (keep.length)
    out[t.id] = keep.map((k) => [
      r3(k.in[0]),
      r3(k.in[1]),
      +k.km2.toFixed(1),
      ...(k.out ? k.out.map(r3) : [null, null]),
    ]);
}
const file = new URL(process.argv[2] ?? 'src/data/ibai-sarrerak.json', ROOT);
const lines = Object.keys(out)
  .sort()
  .map((id) => JSON.stringify(id) + ':' + JSON.stringify(out[id]));
fs.writeFileSync(file, '{\n' + lines.join(',\n') + '\n}\n');
console.log(lines.length + ' municipios con río entrante, de ' + items.length);
