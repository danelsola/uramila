import { pop, push, type Heap } from './heap.ts';
import type { Inlet } from './hydrology.ts';
import { neighbours } from './riverbed.ts';

/** Por dónde cruza el río principal el borde de la maqueta y hacia dónde va ahí el agua. */
export interface Crossing {
  /** Punto del borde, en fracción del lado. */
  x: number;
  y: number;
  /** Sentido de la corriente en ese punto, de largo 1: x hacia el este, y hacia el sur. */
  dx: number;
  dy: number;
  kind: 'in' | 'out';
}

export interface MainRiver {
  n: number;
  sideM: number;
  /** Cotas del DEM, sin corregir el lecho. */
  cells: Float32Array;
  /** Cauces oficiales. */
  river: Uint8Array;
  /** Puntos del cauce del río que da nombre al rótulo (`ibai-bideak.json`), en cualquier orden. */
  named: readonly (readonly [number, number])[];
  inlets: readonly Inlet[];
}

/** Lo que cuesta avanzar una celda fuera del cauce oficial; dentro cuesta 1. Salva los cortes de la capa. */
const OFF_RIVER = 12;
/**
 * Hasta dónde se sigue el río desde su último punto conocido, en fracción del lado: esos puntos no llegan al borde.
 * Aguas abajo no hay duda posible. Aguas arriba podría ser un afluente, así que lejos solo vale el paso que
 * señala la red hidrográfica, a menos de `SAME_DOOR`.
 */
const TO_EDGE = 0.16;
const TO_FAR_EDGE = 0.45;
const SAME_DOOR = 0.08;
/** Error que se le admite al DEM al comparar la cota del borde con la del último punto conocido, en metros. */
const SLACK_M = 0.3;
/** Lado del recuadro en el que se mide la cota del agua y tramo final que da el rumbo, en metros. */
const LEVEL_M = 60;
const HEADING_M = 220;
/** Con menos desnivel que este entre extremos, en metros, el DEM no dice nada y manda la red hidrográfica. */
const FLAT_M = 1;
/** Lo que puede torcerse la flecha respecto a la perpendicular del borde. */
const MAX_TILT = (50 * Math.PI) / 180;

const isEdge = (cell: number, n: number): boolean =>
  cell < n || cell >= n * (n - 1) || cell % n === 0 || cell % n === n - 1;

/** Recorridos más cortos desde una celda, prefiriendo el cauce. Para en la primera que cumple `goal`. */
function walk(start: number, river: Uint8Array, n: number, limit: number, goal?: (cell: number) => boolean) {
  const cost = new Float64Array(n * n).fill(Infinity);
  const from = new Int32Array(n * n).fill(-1);
  const heap: Heap = [[0, start]];
  cost[start] = 0;
  let end = -1;
  while (heap.length > 0) {
    const [c, cell] = pop(heap);
    if (c > cost[cell]) continue;
    if (goal?.(cell)) {
      end = cell;
      break;
    }
    for (const next of neighbours(cell, n)) {
      const total = c + (river[next] ? 1 : OFF_RIVER);
      if (total >= cost[next] || total > limit) continue;
      cost[next] = total;
      from[next] = cell;
      push(heap, [total, next]);
    }
  }
  const path = (to: number): number[] => {
    const out: number[] = [];
    for (let cell = to; cell >= 0; cell = from[cell]) out.push(cell);
    return out.reverse();
  };
  return { cost, end, path };
}

/** Cota del agua junto a una celda: lo más bajo que hay alrededor, para no leer la orilla. */
function levelAt(cell: number, cells: Float32Array, n: number, cellM: number): number {
  const reach = Math.max(1, Math.round(LEVEL_M / cellM / 2));
  let low = Infinity;
  for (let row = Math.max(0, Math.floor(cell / n) - reach); row <= Math.min(n - 1, Math.floor(cell / n) + reach); row++) {
    for (let col = Math.max(0, (cell % n) - reach); col <= Math.min(n - 1, (cell % n) + reach); col++) {
      low = Math.min(low, cells[row * n + col]);
    }
  }
  return low;
}

/** Marca en el primer punto de un cauce, que está en el borde; los demás van hacia dentro y dan el rumbo. */
function crossing(border: readonly number[], kind: Crossing['kind'], n: number, cellM: number): Crossing {
  const [cell] = border;
  const inside = border[Math.min(border.length - 1, Math.round(HEADING_M / cellM))];
  const col = cell % n;
  const row = Math.floor(cell / n);
  // Hacia fuera del bloque, perpendicular al borde.
  const normal = row === 0 ? -Math.PI / 2 : row === n - 1 ? Math.PI / 2 : col === 0 ? Math.PI : 0;
  // Un lecho de una sola celda, de los que entran directos a la ría, no da rumbo: va recta.
  const way = inside === cell ? normal : Math.atan2(row - Math.floor(inside / n), col - (inside % n));
  const tilt = Math.atan2(Math.sin(way - normal), Math.cos(way - normal));
  const angle = normal + Math.max(-MAX_TILT, Math.min(MAX_TILT, tilt));
  const sign = kind === 'out' ? 1 : -1;
  return { x: (col + 0.5) / n, y: (row + 0.5) / n, dx: sign * Math.cos(angle), dy: sign * Math.sin(angle), kind };
}

/**
 * Entrada y salida del río principal, el del rótulo. El sentido lo da el DEM: del extremo más alto al más
 * bajo. Si el río nace o acaba dentro del encuadre, solo cruza el borde una vez. Nunca mira los afluentes.
 */
export function riverCrossings({ n, sideM, cells, river, named, inlets }: MainRiver): Crossing[] {
  if (named.length < 2 || !river.includes(1)) return [];
  const cellM = sideM / n;
  const at = (k: number): number => Math.min(n - 1, Math.max(0, Math.floor(k * n)));
  const spots = named.map(([x, y]) => at(y) * n + at(x));
  // Los dos puntos más alejados entre sí a lo largo del cauce son los extremos del río en el encuadre.
  const farthest = (start: number): number => {
    const { cost } = walk(start, river, n, Infinity);
    return spots.reduce((most, cell) => (cost[cell] > cost[most] ? cell : most), start);
  };
  const first = farthest(spots[0]);
  const second = farthest(first);
  if (first === second) return [];
  let main = walk(first, river, n, Infinity, (cell) => cell === second).path(second);

  const gap = (cell: number, x: number, y: number): number =>
    Math.hypot(((cell % n) + 0.5) / n - x, (Math.floor(cell / n) + 0.5) / n - y);
  const level = (cell: number): number => levelAt(cell, cells, n, cellM);
  const drop = level(main[0]) - level(main[main.length - 1]);
  if (Math.abs(drop) < FLAT_M) {
    // Casi llano: decide por cuál de los dos extremos entra un río, según la red hidrográfica.
    const [a, b] = [main[0], main[main.length - 1]].map((end) => Math.min(...inlets.map(([x, y]) => gap(end, x, y))));
    if (!(Math.min(a, b) < TO_EDGE) || Math.max(a, b) < 2 * TO_EDGE) return [];
    if (b < a) main = main.reverse();
  } else if (drop < 0) main = main.reverse();

  /** Pasos por el borde que da la red hidrográfica: por dónde entra cada río. */
  const isDoor = (cell: number): boolean => inlets.some(([x, y]) => gap(cell, x, y) < SAME_DOOR);
  const isExit = (cell: number): boolean =>
    inlets.some(([, , , x, y]) => x !== null && y !== null && gap(cell, x, y) < SAME_DOOR);
  /** ¿Baja el agua hasta ahí? Al ras solo vale si por ese paso no entra otro río. */
  const sinks = (cell: number, from: number): boolean =>
    level(cell) <= from || (level(cell) <= from + SLACK_M && !isDoor(cell));
  /** Alarga el río desde un extremo hasta el borde, sin volver por donde viene ni remontar otro río. */
  const extend = (own: readonly number[], downhill: boolean): number[] => {
    const [end] = own;
    const from = level(end);
    const open = river.slice();
    for (const cell of own.slice(1)) open[cell] = 0;
    const fits = (cell: number): boolean =>
      isEdge(cell, n) && (downhill ? sinks(cell, from) : level(cell) >= from - SLACK_M);
    const near = walk(end, open, n, (downhill ? TO_FAR_EDGE : TO_EDGE) * n, fits);
    // Si el río muere en otro justo donde ese otro entra, el sentido es dudoso: mejor no marcar nada.
    if (near.end >= 0) return downhill && isDoor(near.end) && !isExit(near.end) ? [] : near.path(near.end);
    if (downhill) return [];
    const far = walk(end, open, n, TO_FAR_EDGE * n, (cell) => fits(cell) && isDoor(cell));
    return far.end < 0 ? [] : far.path(far.end);
  };
  const reversed = [...main].reverse();
  const up = extend(main, false);
  const down = extend(reversed, true);

  const out: Crossing[] = [];
  if (up.length > 0) out.push(crossing([...up.slice(1).reverse(), ...main], 'in', n, cellM));
  if (down.length > 0) out.push(crossing([...down.slice(1).reverse(), ...reversed], 'out', n, cellM));
  return out;
}

/**
 * Entradas de agua cuando no se sabe por dónde llega el río principal, o no lo hay, como en Abaltzisketa. Van justo
 * donde el motor mete el caudal: `beds` son los lechos que ha preparado, de aguas arriba a aguas abajo.
 * Los que empiezan dentro son la continuación de otro después de juntarse, no una entrada.
 */
export function inletCrossings(beds: readonly (readonly number[])[], n: number, sideM: number): Crossing[] {
  const doors = new Map(beds.filter(([first]) => first !== undefined && isEdge(first, n)).map((bed) => [bed[0], bed]));
  return [...doors.values()].map((bed) => crossing(bed, 'in', n, sideM / n));
}

/** Cauces con flecha de salida en una divisoria, contando el principal. */
const MAX_EXITS = 3;
/** Lo que tiene que sumar una red de regatas respecto a la mayor de las que salen para llevar también su flecha. */
const COMPARABLE = 0.5;
/** Desnivel mínimo entre la cabecera y el borde para dar por seguro que el agua sale por ahí, en metros. */
const SURE_DROP_M = 10;

/**
 * Salidas de los demás cauces en un pueblo de divisoria de aguas, como Elgeta: no le entra ningún río de fuera y de
 * él salen varios parecidos hacia bordes distintos. Cada red de regatas sale por su punto más bajo del borde, y solo
 * cuentan las que suman un largo comparable, con sus ramales. Si el río principal viene de fuera, manda él y no hay más flechas.
 */
export function otherExits({ n, sideM, cells, river, inlets }: MainRiver, main: readonly Crossing[]): Crossing[] {
  if (inlets.length > 0 || main.length !== 1 || main[0].kind !== 'out') return [];
  const cellM = sideM / n;
  const level = (cell: number): number => levelAt(cell, cells, n, cellM);
  const gap = (cell: number, { x, y }: Crossing): number =>
    Math.hypot(((cell % n) + 0.5) / n - x, (Math.floor(cell / n) + 0.5) / n - y);
  const inRow = (cell: number, side: number): boolean => (cell % n) + side >= 0 && (cell % n) + side < n;
  /** Cauce más largo que llega a una celda sin salir de la red, desde ella hacia arriba. */
  const stem = (start: number): { net: number[]; path: number[] } => {
    const from = new Map([[start, -1]]);
    const net = [start];
    for (const cell of net) {
      // También en diagonal: las regatas tienen una sola celda de ancho.
      for (const next of [-1, 0, 1].flatMap((side) => (inRow(cell, side) ? [cell + side - n, cell + side, cell + side + n] : []))) {
        if (!river[next] || from.has(next)) continue;
        from.set(next, cell);
        net.push(next);
      }
    }
    const path: number[] = [];
    for (let cell = net[net.length - 1]; cell >= 0; cell = from.get(cell)!) path.push(cell);
    return { net, path: path.reverse() };
  };

  const seen = new Uint8Array(n * n);
  const exits: { path: number[]; own: boolean; size: number }[] = [];
  for (let cell = 0; cell < river.length; cell++) {
    if (!river[cell] || seen[cell] || !isEdge(cell, n)) continue;
    const { net } = stem(cell);
    for (const wet of net) seen[wet] = 1;
    const border = net.filter((wet) => isEdge(wet, n));
    const own = border.some((wet) => gap(wet, main[0]) < SAME_DOOR);
    const lowest = Math.min(...border.map(level));
    const door = border.filter((wet) => level(wet) <= lowest);
    const { path } = stem(door[Math.floor(door.length / 2)]);
    if (own || level(path[path.length - 1]) - lowest >= SURE_DROP_M) exits.push({ path, own, size: net.length });
  }
  const largest = Math.max(0, ...exits.map(({ size }) => size));
  return exits
    .filter(({ size, own }) => !own && size >= COMPARABLE * largest)
    .sort((a, b) => b.size - a.size)
    .slice(0, MAX_EXITS - 1)
    .map(({ path }) => crossing(path, 'out', n, cellM));
}

/** Salidas de esos mismos lechos, donde llegan al borde. Si acaban junto a una entrada, el sentido es dudoso y no se marcan. */
export function outletCrossings(beds: readonly (readonly number[])[], n: number, sideM: number): Crossing[] {
  const inlets = inletCrossings(beds, n, sideM);
  const exits = new Map(
    beds.filter((bed) => bed.length > 1 && isEdge(bed[bed.length - 1], n)).map((bed) => [bed[bed.length - 1], [...bed].reverse()]),
  );
  return [...exits.values()]
    .map((bed) => crossing(bed, 'out', n, sideM / n))
    .filter((exit) => inlets.every(({ x, y }) => Math.hypot(x - exit.x, y - exit.y) >= SAME_DOOR));
}

/** Lo que puede separarse un cruce de costa del que da la red hidrográfica, en fracción del lado: una ría es ancha. */
const SAME_ESTUARY = 0.2;

export interface TownRivers extends Omit<MainRiver, 'named'> {
  /** Sin él, el municipio no tiene río con nombre. */
  named: MainRiver['named'] | undefined;
  /** Lechos que ha preparado el motor, de aguas arriba a aguas abajo. */
  beds: readonly (readonly number[])[];
  /** Hay mar o ría en el encuadre. */
  coastal: boolean;
}

/**
 * Todas las flechas de un municipio. Manda el río con nombre; si no se sabe por dónde entra, van las entradas del motor
 * y, si tampoco se sabe por dónde sale, las salidas de esos lechos.
 *
 * En la costa el relieve no basta, porque el agua está toda a la misma cota: solo vale lo que confirma la red
 * hidrográfica. Así Usurbil enseña por dónde sigue el Oria hacia Orio, y Orio no lleva una flecha mar adentro.
 */
export function flowCrossings({ named, beds, coastal, ...site }: TownRivers): Crossing[] {
  const { n, sideM, inlets } = site;
  const confirmed = ({ x, y, kind }: Crossing): boolean =>
    !coastal ||
    inlets.some(([inX, inY, , outX, outY]) => {
      const [doorX, doorY] = kind === 'in' ? [inX, inY] : [outX, outY];
      return doorX !== null && doorY !== null && Math.hypot(x - doorX, y - doorY) < SAME_ESTUARY;
    });
  const entries = inletCrossings(beds, n, sideM);
  if (!named) return entries;
  const river = { ...site, named };
  const main = riverCrossings(river).filter(confirmed);
  if (main.some(({ kind }) => kind === 'in')) return main;
  if (main.length === 0) return [...entries, ...outletCrossings(beds, n, sideM).filter(confirmed)];
  // En las divisorias de aguas no entra nada: llevan también la salida de los demás cauces parecidos.
  return [...entries, ...main, ...otherExits(river, main)];
}
