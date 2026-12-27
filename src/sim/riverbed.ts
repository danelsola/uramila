import { pop, push, type Heap } from './heap.ts';

/** Vecinas por los cuatro lados. */
export function neighbours(cell: number, n: number): number[] {
  const col = cell % n;
  const out: number[] = [];
  if (col > 0) out.push(cell - 1);
  if (col < n - 1) out.push(cell + 1);
  if (cell >= n) out.push(cell - n);
  if (cell < n * (n - 1)) out.push(cell + n);
  return out;
}

/** Celdas bajo cota 0 conectadas con las de borde que dan al mar. */
export function connectedSea(z: Float32Array, edge: Uint8Array, n: number): Uint8Array {
  const sea = new Uint8Array(n * n);
  const queue: number[] = [];
  const visit = (cell: number): void => {
    if (!sea[cell] && z[cell] <= 0) {
      sea[cell] = 1;
      queue.push(cell);
    }
  };
  edge.forEach((is, cell) => is && visit(cell));
  for (let k = 0; k < queue.length; k++) for (const next of neighbours(queue[k], n)) visit(next);
  return sea;
}

/** Lo que cuesta avanzar una celda fuera del cauce oficial (dentro cuesta 1) y subir un metro. */
export interface Reluctance {
  offRiver: number;
  climb: number;
  climbInRiver: number;
}

/**
 * Asegura que el lecho de un río baje siempre hasta `target`. A 15-20 m por celda, el DEM mezcla
 * cauce y orillas y deja escalones cuesta arriba que embalsarían el agua. Busca el camino más
 * natural desde la entrada (prefiere el cauce oficial y evita subir) y rebaja solo esos escalones.
 * Devuelve las celdas del recorrido, de aguas arriba a aguas abajo.
 */
export function conditionRiverbed(
  zBase: Float32Array,
  river: Uint8Array,
  n: number,
  start: number,
  target: Uint8Array,
  { offRiver, climb, climbInRiver }: Reluctance,
): number[] {
  // Dijkstra. En Float32 el redondeo volvería a encolar celdas ya resueltas.
  const cost = new Float64Array(n * n).fill(Infinity);
  const from = new Int32Array(n * n).fill(-1);
  const heap: Heap = [[0, start]];
  cost[start] = 0;
  let end = -1;
  while (heap.length > 0) {
    const [c, cell] = pop(heap);
    if (c > cost[cell]) continue;
    if (target[cell]) {
      end = cell;
      break;
    }
    for (const next of neighbours(cell, n)) {
      const rise = Math.max(0, zBase[next] - zBase[cell]);
      const total = c + (river[next] ? 1 + climbInRiver * rise : offRiver + climb * rise);
      if (total < cost[next]) {
        cost[next] = total;
        from[next] = cell;
        push(heap, [total, next]);
      }
    }
  }
  if (end < 0) return [];

  const path: number[] = [];
  for (let cell = end; cell >= 0; cell = from[cell]) path.push(cell);
  path.reverse();
  lowerAlong(zBase, path);
  return path;
}

/** Rebaja un recorrido para que nunca suba. */
export function lowerAlong(z: Float32Array, path: readonly number[]): void {
  let bed = Infinity;
  for (const cell of path) {
    bed = Math.min(bed, z[cell]);
    z[cell] = bed;
  }
}
