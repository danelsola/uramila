import { flowScale, HOLLOW, PAVED } from './config.ts';
import { drainLand, streamsFrom } from './drainage.ts';
import type { Terrain } from './engine.ts';
import { conditionRiverbed, connectedSea, lowerAlong, neighbours, type Reluctance } from './riverbed.ts';

/** Río que entra en el encuadre: [x, y, km² de cuenca, x de salida, y de salida]; sin salida si acaba en el mar. */
export type Inlet = readonly [number, number, number, number | null, number | null];

/** Por dónde entra y sale el agua del encuadre. Todo son celdas del borde. */
interface Edges {
  /** Fijadas al nivel del mar. */
  sea: Uint8Array;
  /** Cerradas: por ahí llega el valle, así que el agua no puede escapar. */
  closed: Uint8Array;
  /** Entradas de caudal, de mayor a menor cuenca, con la parte que trae cada una. */
  inlets: { cells: number[]; share: number }[];
  /** Salidas de los ríos de interior. */
  exits: number[];
}

export interface Hydrology extends Pick<Terrain, 'zBase' | 'channel' | 'rough' | 'sea' | 'closed' | 'sources' | 'flowScale'> {
  /** Cauces oficiales o, si faltan, los deducidos del relieve. */
  river: Uint8Array;
  /** Recorrido del río que más cuenta, por cuenca y longitud, de aguas arriba a aguas abajo. */
  course: number[];
  /** Recorrido de cada río y la cuenca que lleva; un afluente termina en el principal, que suma la suya. */
  routes: { path: number[]; km2: number }[];
  /** Celdas de borde por las que se ve pasar el río, entre o salga. */
  gates: Uint8Array;
  /** Salida al mar de la ría, en fracción del lado. */
  mouth: { x: number; y: number } | null;
}

/** Entrada del Artibai en Ondarroa, calibrada a mano en el Paso 3: filas de las dos primeras columnas del oeste. */
const ONDARROA_ROWS: Record<number, { rows: [number, number]; share: number }[]> = {
  256: [
    { rows: [193, 195], share: 0.8 },
    { rows: [207, 209], share: 0.2 },
  ],
  192: [
    { rows: [145, 146], share: 0.8 },
    { rows: [155, 157], share: 0.2 },
  ],
};
const ONDARROA_MOUTH = { x: 0.8, y: 0.4 };
const ONDARROA_BED: Reluctance = { offRiver: 4, climb: 40, climbInRiver: 40 };
/** En las demás manda el cauce oficial: si no, el lecho atajaría los meandros por mitad del pueblo. */
const AUTO_BED: Reluctance = { offRiver: 40, climb: 40, climbInRiver: 2 };
/** Lo que se cierra a cada lado de una entrada, en fracción del lado. */
const CLOSED = 1 / 16;
/** Cota hasta la que un borde de costa se considera agua. */
const WET = 0.2;

function ondarroaEdges(z: Float32Array, n: number): Edges {
  const sea = new Uint8Array(n * n);
  const closed = new Uint8Array(n * n);
  for (let k = 0; k < n; k++) {
    if (z[k] <= WET) sea[k] = 1;
    if (k <= 0.47 * n && z[k * n + n - 1] <= WET) sea[k * n + n - 1] = 1;
    if (k <= 0.05 * n && z[k * n] <= WET) sea[k * n] = 1;
  }
  const margin = Math.round(n * CLOSED);
  const inlets = ONDARROA_ROWS[n].map(({ rows: [first, last], share }) => {
    for (let row = first - margin; row <= last + margin; row++) closed[row * n] = 1;
    const cells: number[] = [];
    for (let row = first; row <= last; row++) cells.push(row * n, row * n + 1);
    return { cells, share };
  });
  return { sea, closed, inlets, exits: [] };
}

/** Celdas del borde, en el sentido de las agujas del reloj desde la esquina noroeste. */
export function perimeter(n: number): number[] {
  const last = n - 1;
  const cells: number[] = [];
  for (let k = 0; k < last; k++) cells.push(k);
  for (let k = 0; k < last; k++) cells.push(k * n + last);
  for (let k = last; k > 0; k--) cells.push(last * n + k);
  for (let k = last; k > 0; k--) cells.push(k * n);
  return cells;
}

/** Celda contigua hacia dentro de una celda de borde. */
function inward(cell: number, n: number): number {
  const row = Math.floor(cell / n);
  const col = cell % n;
  const limit = (v: number): number => Math.min(n - 2, Math.max(1, v));
  return limit(row) * n + limit(col);
}

/** Deduce los bordes de cualquier localidad a partir de sus ríos, del relieve y de los cauces oficiales. */
function autoEdges(z: Float32Array, river: Uint8Array | null, n: number, rivers: readonly Inlet[], coastal: boolean): Edges {
  const ring = perimeter(n);
  const size = ring.length;
  const at = (k: number): number => ring[((k % size) + size) % size];
  const apart = (a: number, b: number): number => Math.min((a - b + size) % size, (b - a + size) % size);
  const reach = Math.round(n * 0.06);
  /** El mínimo del borde junto a un punto: por ahí cruza de verdad el río. */
  const crossing = (x: number, y: number): number => {
    let nearest = 0;
    let far = Infinity;
    ring.forEach((cell, k) => {
      const d = Math.hypot((cell % n) + 0.5 - x * n, Math.floor(cell / n) + 0.5 - y * n);
      if (d < far) [far, nearest] = [d, k];
    });
    let best = nearest;
    let least = Infinity;
    for (let d = -reach; d <= reach; d++) {
      const cell = at(nearest + d);
      const cost = z[cell] + 0.15 * Math.abs(d) - (river?.[cell] ? 3 : 0);
      if (cost < least) [least, best] = [cost, (nearest + d + size) % size];
    }
    return best;
  };

  const doors = rivers.map(([x, y]) => crossing(x, y));
  const ways = rivers.flatMap(([, , , x, y]) => (x === null || y === null ? [] : [crossing(x, y)]));
  const total = rivers.reduce((sum, [, , km2]) => sum + km2, 0);
  const inlets = doors.map((k, i) => {
    const edge = [at(k - 1), at(k), at(k + 1)];
    return { cells: [...new Set([...edge, ...edge.map((cell) => inward(cell, n))])], share: rivers[i][2] / total };
  });

  const margin = Math.round(n * CLOSED);
  const closed = new Uint8Array(n * n);
  for (const door of doors) {
    for (let d = -margin; d <= margin; d++) {
      const k = (door + d + size) % size;
      // Si el río sale cerca de donde entra, cada orilla queda para el paso que tenga más próximo.
      if (ways.every((way) => apart(k, way) > Math.abs(d))) closed[at(k)] = 1;
    }
  }

  const sea = new Uint8Array(n * n);
  if (coastal) {
    // Tramos de borde bajo el agua. Por los que entra un río es la ría aguas arriba, no el mar.
    const runs: number[][] = [];
    const first = ring.findIndex((cell) => z[cell] > WET);
    for (let k = 0; k < size; k++) {
      if (z[at(first + k)] > WET) continue;
      if (k === 0 || z[at(first + k - 1)] > WET) runs.push([]);
      runs.at(-1)!.push((first + k + size) % size);
    }
    const longest = runs.reduce((most, run) => Math.max(most, run.length), 0);
    for (const run of runs) {
      if (run.length < longest && run.some((k) => doors.some((door) => apart(k, door) <= 2))) continue;
      for (const k of run) if (!closed[at(k)]) sea[at(k)] = 1;
    }
  }
  return { sea, closed, inlets, exits: [...new Set(ways.map(at))] };
}

/** La celda más baja del borde por la que el agua puede salir. */
function lowestExit(z: Float32Array, closed: Uint8Array, n: number): number {
  return perimeter(n).reduce((best, cell) => (!closed[cell] && (closed[best] || z[cell] < z[best]) ? cell : best));
}

/** Por dónde sale al mar abierto la ría en la que acaba un río. */
function findMouth(from: number, sea: Uint8Array, edge: Uint8Array, n: number): Hydrology['mouth'] {
  const queue = [from];
  const seen = new Set(queue);
  for (let k = 0; k < queue.length; k++) {
    const cell = queue[k];
    if (edge[cell]) return { x: ((cell % n) + 0.5) / n, y: (Math.floor(cell / n) + 0.5) / n };
    for (const next of neighbours(cell, n)) {
      if (!sea[next] || seen.has(next)) continue;
      seen.add(next);
      queue.push(next);
    }
  }
  return null;
}

export interface Site {
  n: number;
  sideM: number;
  /** Cotas por celda. En el interior van contadas desde el fondo del valle y siempre son positivas. */
  cells: Float32Array;
  river: Uint8Array | null;
  /** Edificios y calles: ahí se respetan las hondonadas del relieve. */
  paved: Uint8Array;
  coastal: boolean;
  inlets: readonly Inlet[];
  /** Usa los bordes de Ondarroa calibrados a mano. */
  manual: boolean;
}

/** Desnivel a partir del cual una celda está hundida: por debajo es la caída mínima que añade el relleno. */
const SUNKEN_M = 0.05;

/**
 * Hondonadas del casco que se dejan como están: manchas de celdas hundidas que tocan suelo pavimentado y
 * no pasan de la hondura ni de la superficie de `HOLLOW`.
 */
export function townHollows(z: Float32Array, filled: Float64Array, paved: Uint8Array, n: number, cellM2: number): Uint8Array {
  const out = new Uint8Array(n * n);
  const seen = new Uint8Array(n * n);
  for (let start = 0; start < z.length; start++) {
    if (seen[start] || filled[start] - z[start] < SUNKEN_M) continue;
    const pool = [start];
    let depth = 0;
    let town = false;
    seen[start] = 1;
    for (let k = 0; k < pool.length; k++) {
      depth = Math.max(depth, filled[pool[k]] - z[pool[k]]);
      town ||= paved[pool[k]] === 1;
      for (const next of neighbours(pool[k], n)) {
        if (seen[next] || filled[next] - z[next] < SUNKEN_M) continue;
        seen[next] = 1;
        pool.push(next);
      }
    }
    if (town && depth <= HOLLOW.depth && pool.length * cellM2 <= HOLLOW.area) for (const cell of pool) out[cell] = 1;
  }
  return out;
}

/** Pendiente media del entorno de cada celda, en metros por metro. */
function slopeAround(z: Float32Array, n: number, sideM: number): Float32Array {
  const cellM = sideM / n;
  // Sumas acumuladas: la media de cualquier recuadro sale de cuatro lecturas.
  const sums = new Float64Array((n + 1) ** 2);
  for (let row = 0; row < n; row++) {
    let line = 0;
    for (let col = 0; col < n; col++) {
      const i = row * n + col;
      line += Math.hypot(z[i] - z[col > 0 ? i - 1 : i + 1], z[i] - z[row > 0 ? i - n : i + n]) / cellM;
      sums[(row + 1) * (n + 1) + col + 1] = sums[row * (n + 1) + col + 1] + line;
    }
  }
  const reach = Math.round(PAVED.aroundM / cellM);
  return Float32Array.from(z, (_, i) => {
    const col = i % n;
    const row = (i - col) / n;
    const [top, bottom] = [Math.max(0, row - reach), Math.min(n, row + reach + 1)];
    const [left, right] = [Math.max(0, col - reach), Math.min(n, col + reach + 1)];
    const at = (r: number, c: number): number => sums[r * (n + 1) + c];
    return (at(bottom, right) - at(top, right) - at(bottom, left) + at(top, left)) / ((bottom - top) * (right - left));
  });
}

/** Prepara el terreno para el motor: lecho sin escalones, entradas de caudal, salidas y mar. */
export function planHydrology({ n, sideM, cells, river, paved, coastal, inlets, manual }: Site): Hydrology {
  const zBase = cells.slice();
  const edges = manual ? ondarroaEdges(zBase, n) : autoEdges(zBase, river, n, inlets, coastal);
  const seaCells = connectedSea(zBase, edges.sea, n);

  // Cada río baja hasta el mar, hasta su salida o hasta el río principal.
  const target = seaCells.slice();
  if (!seaCells.includes(1)) for (const cell of edges.exits) target[cell] = 1;
  if (!target.includes(1)) target[lowestExit(zBase, edges.closed, n)] = 1;
  const guide = river ?? new Uint8Array(n * n);
  let main: number[] = [];
  let course: number[] = [];
  let weight = 0;
  const beds: number[] = [];
  const routes: Hydrology['routes'] = [];
  const km2 = inlets.reduce((sum, inlet) => sum + inlet[2], 0);
  for (const { cells: door, share } of manual ? edges.inlets.slice(0, 1) : edges.inlets) {
    const start = door
      .filter((cell) => cell % n === 0 || cell % n === n - 1 || cell < n || cell >= n * (n - 1))
      .reduce((low, cell) => (zBase[cell] < zBase[low] ? cell : low));
    const path = conditionRiverbed(zBase, guide, n, start, target, manual ? ONDARROA_BED : AUTO_BED);
    if (path.length === 0) continue;
    // Un afluente termina en el río principal: desde ahí comparten lecho.
    const join = main.indexOf(path[path.length - 1]);
    const route = join >= 0 ? [...path, ...main.slice(join + 1)] : path;
    if (join >= 0) lowerAlong(zBase, route);
    if (main.length === 0) main = path;
    routes.push({ path, km2: share * km2 });
    if (join >= 0) routes.push({ path: main.slice(join), km2: share * km2 + routes[0].km2 });
    if (route.length * share > weight) [weight, course] = [route.length * share, route];
    for (const cell of path) {
      beds.push(cell);
      target[cell] = 1;
    }
  }

  const channel = Uint8Array.from(zBase, (z) => (z <= 0 ? 1 : 0));
  for (const cell of beds) channel[cell] = 1;

  // Ríos que entran y arroyos con cuenca propia: junto a ellos el casco no frena el agua.
  const currents = beds.slice();
  let streams = river;
  if (!streams || !manual) {
    const cellKm2 = (sideM / n) ** 2 / 1e6;
    const carried = new Map(edges.inlets.map(({ cells: door, share }) => [door[0], (share * km2) / cellKm2]));
    const border = (cell: number): boolean =>
      cell < n || cell >= n * (n - 1) || cell % n === 0 || cell % n === n - 1;
    const { filled, area } = drainLand(
      zBase,
      n,
      carried,
      (cell) => channel[cell] === 1 || (border(cell) && !edges.closed[cell]),
    );
    if (!streams) {
      streams = streamsFrom(area);
      for (const cell of beds) streams[cell] = 1;
    }
    // Los hoyos del relieve (pasos inferiores, patios) se llenarían de lluvia y ninguna pieza podría
    // evitarlo: se rellenan. Las hondonadas del casco se respetan: ahí es donde el agua se acumula de verdad
    // y donde el suelo permeable sirve de algo. Ondarroa se queda como se calibró, sin rellenar nada.
    if (!manual) {
      for (let cell = 0; cell < area.length; cell++) if (!channel[cell] && area[cell] * cellKm2 >= PAVED.streamKm2) currents.push(cell);
      const hollow = townHollows(zBase, filled, paved, n, cellKm2 * 1e6);
      for (let cell = 0; cell < zBase.length; cell++) if (!hollow[cell]) zBase[cell] = filled[cell];
    }
  }

  const steep = slopeAround(zBase, n, sideM);
  // Hasta dónde llega la influencia de esos ríos y arroyos, celda a celda.
  const reach = Math.round((PAVED.riverM * n) / sideM);
  const nearRiver = new Uint8Array(n * n);
  let front = currents;
  for (const cell of front) nearRiver[cell] = 1;
  for (let step = 0; step < reach; step++) {
    const next: number[] = [];
    for (const cell of front) {
      for (const near of neighbours(cell, n)) {
        if (nearRiver[near]) continue;
        nearRiver[near] = 1;
        next.push(near);
      }
    }
    front = next;
  }

  const gates = new Uint8Array(n * n);
  for (const cell of [...edges.inlets.flatMap((inlet) => inlet.cells), ...(coastal ? [] : edges.exits)]) {
    for (const near of [cell, ...neighbours(cell, n)]) gates[near] = 1;
  }

  const end = course.at(-1);
  return {
    zBase,
    channel,
    rough: paved.map((is, cell) => (is && !manual && !nearRiver[cell] && !channel[cell] && steep[cell] >= PAVED.slope ? 1 : 0)),
    sea: edges.sea,
    closed: edges.closed,
    sources: edges.inlets.flatMap(({ cells: door, share }) =>
      door.map((cell) => ({ cell, weight: share / door.length })),
    ),
    flowScale: manual ? 1 : flowScale(km2),
    river: streams,
    course,
    routes,
    gates,
    mouth: manual ? ONDARROA_MOUTH : end === undefined ? null : findMouth(end, seaCells, edges.sea, n),
  };
}
