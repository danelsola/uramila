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
  /** Cota del agua junto a una celda: lo más bajo que hay alrededor, para no leer la orilla. */
  const reach = Math.max(1, Math.round(LEVEL_M / cellM / 2));
  const level = (cell: number): number => {
    let low = Infinity;
    for (let row = Math.max(0, Math.floor(cell / n) - reach); row <= Math.min(n - 1, Math.floor(cell / n) + reach); row++) {
      for (let col = Math.max(0, (cell % n) - reach); col <= Math.min(n - 1, (cell % n) + reach); col++) {
        low = Math.min(low, cells[row * n + col]);
      }
    }
    return low;
  };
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

  const crossing = (border: readonly number[], kind: Crossing['kind']): Crossing => {
    const [cell] = border;
    const inside = border[Math.min(border.length - 1, Math.round(HEADING_M / cellM))];
    const col = cell % n;
    const row = Math.floor(cell / n);
    // Hacia fuera del bloque, perpendicular al borde.
    const normal =
      row === 0 ? -Math.PI / 2 : row === n - 1 ? Math.PI / 2 : col === 0 ? Math.PI : 0;
    const way = Math.atan2(row - Math.floor(inside / n), col - (inside % n));
    const tilt = Math.atan2(Math.sin(way - normal), Math.cos(way - normal));
    const angle = normal + Math.max(-MAX_TILT, Math.min(MAX_TILT, tilt));
    const sign = kind === 'out' ? 1 : -1;
    return { x: (col + 0.5) / n, y: (row + 0.5) / n, dx: sign * Math.cos(angle), dy: sign * Math.sin(angle), kind };
  };
  const out: Crossing[] = [];
  if (up.length > 0) out.push(crossing([...up.slice(1).reverse(), ...main], 'in'));
  if (down.length > 0) out.push(crossing([...down.slice(1).reverse(), ...reversed], 'out'));
  return out;
}
