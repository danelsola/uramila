import { pop, push, type Heap } from './heap.ts';

export interface Drainage {
  /** Relieve sin hoyos: desde cualquier celda se baja hasta un desagüe. */
  filled: Float64Array;
  /** Celdas que recoge cada punto, contando lo que traen los ríos que entran por el borde. */
  area: Float64Array;
}

/**
 * Rellena las depresiones del relieve con el método de inundación por prioridad, que de paso da la
 * dirección de drenaje (D8), y acumula desde lo más alto. El agua sale por las celdas de `drains`.
 * `inflow` es lo que ya traen los ríos que entran en el encuadre, en celdas de cuenca.
 */
export function drainLand(
  z: Float32Array,
  n: number,
  inflow: ReadonlyMap<number, number>,
  drains: (cell: number) => boolean,
): Drainage {
  const size = n * n;
  const filled = new Float64Array(size);
  const receiver = new Int32Array(size).fill(-1);
  const seen = new Uint8Array(size);
  const heap: Heap = [];
  for (let cell = 0; cell < size; cell++) {
    if (!drains(cell)) continue;
    seen[cell] = 1;
    filled[cell] = z[cell];
    push(heap, [z[cell], cell]);
  }
  const order: number[] = [];
  while (heap.length > 0) {
    const [, cell] = pop(heap);
    order.push(cell);
    const row = Math.floor(cell / n);
    const col = cell % n;
    for (let r = Math.max(0, row - 1); r <= Math.min(n - 1, row + 1); r++) {
      for (let c = Math.max(0, col - 1); c <= Math.min(n - 1, col + 1); c++) {
        const next = r * n + c;
        if (seen[next]) continue;
        seen[next] = 1;
        receiver[next] = cell;
        // Un desnivel mínimo basta para que los llanos también tengan sentido.
        filled[next] = Math.max(z[next], filled[cell] + 1e-4);
        push(heap, [filled[next], next]);
      }
    }
  }
  const area = new Float64Array(size).fill(1);
  for (const [cell, cells] of inflow) area[cell] += cells;
  for (let k = order.length - 1; k >= 0; k--) {
    const to = receiver[order[k]];
    if (to >= 0) area[to] += area[order[k]];
  }
  return { filled, area };
}

/** Parte del encuadre que debe recoger una celda para contar como cauce. */
const STREAM_SHARE = 0.02;

/** Cauces deducidos del relieve, para cuando la capa oficial de ríos no llega. */
export const streamsFrom = (area: Float64Array): Uint8Array =>
  Uint8Array.from(area, (cells) => (cells >= area.length * STREAM_SHARE ? 1 : 0));
