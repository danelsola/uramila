import { isBigRiver } from './config.ts';
import type { Hydrology } from './hydrology.ts';
import { neighbours } from './riverbed.ts';

/** Hasta esta distancia del recorrido, un cauce oficial es el mismo río y no una regata vecina. */
const SAME_RIVER_M = 60;
/** Media anchura a partir de la cual el agua es un estuario o el mar, y no un río encajonado. */
const OPEN_WATER_M = 90;

/** Distancia en celdas desde un conjunto de celdas, avanzando solo por donde se permite. */
function spread(from: Iterable<number>, n: number, allowed: (cell: number) => boolean): Int32Array {
  const far = new Int32Array(n * n).fill(-1);
  const queue = [...from];
  for (const cell of queue) far[cell] = 0;
  for (let k = 0; k < queue.length; k++) {
    for (const next of neighbours(queue[k], n)) {
      if (far[next] >= 0 || !allowed(next)) continue;
      far[next] = far[queue[k]] + 1;
      queue.push(next);
    }
  }
  return far;
}

/**
 * Celdas que dependen de un río grande y encajonado: su cauce más próximo es ese río, y no una regata,
 * un estuario ancho ni el mar. Ahí tiene sentido hablar de devolver espacio al río aguas arriba.
 */
export function bigRiverLand({ routes, river, channel }: Hydrology, n: number, sideM: number): Uint8Array {
  const out = new Uint8Array(n * n);
  const big = routes.filter(({ km2 }) => isBigRiver(km2)).flatMap(({ path }) => path);
  if (big.length === 0) return out;

  const cells = (metres: number): number => Math.round((metres * n) / sideM);
  const every = Array.from(out, (_, cell) => cell);
  // Agua abierta: lo que queda a más de media anchura de la orilla, y su propia franja hasta ella.
  const fromLand = spread(every.filter((cell) => !channel[cell]), n, () => true);
  const core = every.filter((cell) => fromLand[cell] > cells(OPEN_WATER_M));
  const toCore = spread(core, n, (cell) => channel[cell] === 1);
  const open = (cell: number): boolean => toCore[cell] >= 0 && toCore[cell] <= cells(OPEN_WATER_M) + 2;

  const toBig = spread(big, n, () => true);
  const isBig = (cell: number): boolean => toBig[cell] <= cells(SAME_RIVER_M) && !open(cell);
  const sources = every.filter((cell) => river[cell] || toBig[cell] === 0 || open(cell));
  // Cada celda hereda lo que sea el cauce más próximo.
  const queue = sources.slice();
  const seen = new Uint8Array(n * n);
  for (const cell of queue) {
    seen[cell] = 1;
    out[cell] = isBig(cell) ? 1 : 0;
  }
  for (let k = 0; k < queue.length; k++) {
    for (const next of neighbours(queue[k], n)) {
      if (seen[next]) continue;
      seen[next] = 1;
      out[next] = out[queue[k]];
      queue.push(next);
    }
  }
  return out;
}

/** Hasta aquí se considera que la crecida de un río alcanza al casco. */
const RIVERSIDE_M = 200;

/** Celdas próximas a un río que entra en el encuadre; ninguna si solo llega lluvia. */
export function riverLand({ routes, sources }: Hydrology, n: number, sideM: number): Uint8Array {
  if (sources.length === 0) return new Uint8Array(n * n);
  const far = spread(routes.flatMap(({ path }) => path), n, () => true);
  const reach = Math.round((RIVERSIDE_M * n) / sideM);
  return Uint8Array.from(far, (d) => (d >= 0 && d <= reach ? 1 : 0));
}

/** ¿Pasa de `share` la parte del casco afectado que está en estas celdas, junto al río? `peak` va en milímetros. */
export function floodedByRiver(peak: Uint16Array, urban: Uint8Array, land: Uint8Array, affectedM: number, share: number): boolean {
  let affected = 0;
  let theirs = 0;
  for (let i = 0; i < peak.length; i++) {
    if (!urban[i] || peak[i] < affectedM * 1000) continue;
    affected++;
    theirs += land[i];
  }
  return theirs > affected * share;
}
