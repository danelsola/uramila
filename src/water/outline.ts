/** Contorno de una crecida, listo para dibujarlo como una línea fina en la GPU. Sin dependencias del navegador. */
import { AFFECTED_DEPTH } from '../sim/config.ts';

/** Puntos de la imagen por celda del motor. */
const FINER = 2;
/** Desenfoque, en celdas: redondea los escalones de la rejilla y mueve la orilla menos de una celda. */
const SOFT = 1.15;
/** Hasta dónde se mide la distancia a la línea, en celdas. Más lejos no se dibuja nada. */
export const REACH = 3;
/** Un charco suelto de menos celdas que estas, en la rejilla de 256, no lleva contorno. En el casco, que es lo que cuenta, basta con menos. */
const SPECK = { cells: 32, urban: 8, grid: 256 };

export interface Outline {
  size: number;
  /** Dos valores por punto: distancia con signo a la línea, en celdas (positiva dentro), y cuánta crecida hay al lado, de 0 a 1. */
  field: Float32Array;
}

/** Reparte una rejilla de n x n en otra más fina, con un desenfoque gaussiano. Los bordes se prolongan. */
function soften(values: Float32Array, n: number): Float32Array {
  const size = n * FINER;
  const wide = Math.ceil(3 * SOFT);
  const taps: { cell: number; weight: number }[][] = Array.from({ length: size }, (_, k) => {
    const at = (k + 0.5) / FINER - 0.5;
    const near = Array.from({ length: 2 * wide + 1 }, (_, j) => Math.round(at) - wide + j);
    const weights = near.map((cell) => Math.exp(-((cell - at) ** 2) / (2 * SOFT ** 2)));
    const total = weights.reduce((a, b) => a + b);
    return near.map((cell, j) => ({ cell: Math.min(n - 1, Math.max(0, cell)), weight: weights[j] / total }));
  });
  const across = new Float32Array(n * size);
  for (let row = 0; row < n; row++) {
    for (let x = 0; x < size; x++) {
      let sum = 0;
      for (const { cell, weight } of taps[x]) sum += weight * values[row * n + cell];
      across[row * size + x] = sum;
    }
  }
  const out = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (const { cell, weight } of taps[y]) {
      for (let x = 0; x < size; x++) out[y * size + x] += weight * across[cell * size + x];
    }
  }
  return out;
}

/** Deja solo el contorno exterior: rellena los huecos secos que el agua rodea y quita los charcos sueltos. */
function keepOutside(level: Float32Array, size: number, urban: ArrayLike<number> | null): void {
  const n = size / FINER;
  const small = (patch: readonly number[]): boolean => {
    const cells = patch.length / FINER ** 2 / (n / SPECK.grid) ** 2;
    if (cells >= SPECK.cells || cells < SPECK.urban) return cells < SPECK.urban;
    return !patch.some((at) => urban?.[Math.floor(at / size / FINER) * n + Math.floor((at % size) / FINER)]);
  };
  const seen = new Uint8Array(size * size);
  const stack: number[] = [];
  for (let first = 0; first < seen.length; first++) {
    if (seen[first]) continue;
    const wet = level[first] >= 0.5;
    const patch: number[] = [];
    let open = false;
    seen[first] = 1;
    stack.push(first);
    while (stack.length > 0) {
      const at = stack.pop()!;
      patch.push(at);
      const x = at % size;
      const y = (at - x) / size;
      if (x === 0 || y === 0 || x === size - 1 || y === size - 1) open = true;
      const visit = (next: number): void => {
        if (seen[next] || level[next] >= 0.5 !== wet) return;
        seen[next] = 1;
        stack.push(next);
      };
      if (x > 0) visit(at - 1);
      if (x < size - 1) visit(at + 1);
      if (y > 0) visit(at - size);
      if (y < size - 1) visit(at + size);
    }
    if (wet ? small(patch) : !open) for (const at of patch) level[at] = wet ? 0 : 1;
  }
}

/** Apunta en `away` la distancia de cada punto próximo a un tramo de la línea, en puntos de la imagen. */
function stamp(away: Float32Array, size: number, reach: number, [ax, ay]: number[], [bx, by]: number[]): void {
  const [ux, uy] = [bx - ax, by - ay];
  const long = Math.max(1e-9, ux * ux + uy * uy);
  const [left, right] = [Math.max(0, Math.ceil(Math.min(ax, bx) - reach)), Math.min(size - 1, Math.floor(Math.max(ax, bx) + reach))];
  const [top, bottom] = [Math.max(0, Math.ceil(Math.min(ay, by) - reach)), Math.min(size - 1, Math.floor(Math.max(ay, by) + reach))];
  for (let y = top; y <= bottom; y++) {
    for (let x = left; x <= right; x++) {
      const along = Math.min(1, Math.max(0, ((x - ax) * ux + (y - ay) * uy) / long));
      const far = Math.hypot(ax + along * ux - x, ay + along * uy - y);
      if (far < away[y * size + x]) away[y * size + x] = far;
    }
  }
}

/** Distancia de cada punto a la línea donde `level` vale la mitad, recorriéndola cuadro a cuadro (marching squares). */
function distances(level: Float32Array, size: number, reach: number): { away: Float32Array; found: boolean } {
  const away = new Float32Array(size * size).fill(reach);
  let found = false;
  for (let y = 0; y < size - 1; y++) {
    for (let x = 0; x < size - 1; x++) {
      const at = y * size + x;
      const [a, b, c, d] = [level[at], level[at + 1], level[at + size + 1], level[at + size]];
      const cut = (from: number, to: number): number => (0.5 - from) / (to - from);
      const crossings: number[][] = [];
      if (a >= 0.5 !== b >= 0.5) crossings.push([x + cut(a, b), y]);
      if (b >= 0.5 !== c >= 0.5) crossings.push([x + 1, y + cut(b, c)]);
      if (d >= 0.5 !== c >= 0.5) crossings.push([x + cut(d, c), y + 1]);
      if (a >= 0.5 !== d >= 0.5) crossings.push([x, y + cut(a, d)]);
      if (crossings.length === 0) continue;
      found = true;
      const [p, q, r, s] = crossings;
      if (crossings.length === 2) {
        stamp(away, size, reach, p, q);
        continue;
      }
      // Dos orillas en el mismo cuadro: el centro dice cuáles van juntas.
      const joined = (a + b + c + d) / 4 >= 0.5 === a >= 0.5;
      stamp(away, size, reach, p, joined ? q : s);
      stamp(away, size, reach, r, joined ? s : q);
    }
  }
  return { away, found };
}

/**
 * Hasta dónde llegó el agua: el contorno exterior de lo que pasó de 15 cm. `depths`: calado máximo de cada celda, en
 * milímetros. `sea`: celdas de mar o ría en reposo; por la costa sin crecida no pasa la línea. `urban`: el casco. Null si no se inundó nada.
 */
export function outlineOf(
  depths: Uint16Array,
  n: number,
  sea: ArrayLike<number> | null = null,
  urban: ArrayLike<number> | null = null,
): Outline | null {
  // Vale la mitad justo en el umbral.
  const flooded = Float32Array.from(depths, (mm) => Math.min(1, mm / (AFFECTED_DEPTH * 2000)));
  const beside = soften(flooded, n);
  const level = sea ? soften(flooded.map((wet, cell) => (sea[cell] ? 1 : wet)), n) : beside.slice();
  const size = n * FINER;
  keepOutside(level, size, urban);
  const { away, found } = distances(level, size, REACH * FINER);
  if (!found) return null;
  const field = new Float32Array(size * size * 2);
  let drawn = false;
  for (let at = 0; at < level.length; at++) {
    field[at * 2] = ((level[at] >= 0.5 ? 1 : -1) * away[at]) / FINER;
    field[at * 2 + 1] = beside[at];
    drawn ||= away[at] < 1 && beside[at] > 0.25;
  }
  return drawn ? { size, field } : null;
}
