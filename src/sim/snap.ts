import type { PieceType } from './config.ts';
import type { Ground } from './orient.ts';
import type { Grid } from './pieces.ts';

/** Hasta dónde tira el imán, en metros. */
const REACH_M: Partial<Record<PieceType, number>> = { presa: 110, basoa: 130 };
/** El bosque se queda en la orilla: a esta distancia del eje del cauce, como mucho. */
const BANK_M = 35;
/** Cuenca mínima para que una vaguada sin cauce oficial cuente como tal, en m². */
const GULLY_M2 = 150000;

/**
 * Cauces oficiales y, donde no los hay, las vaguadas del relieve: celdas a las que baja el agua de
 * una cuenca suficiente. Así el imán funciona en cualquier valle, también si falta la capa de ríos.
 */
export function findStreams({ n, sideM, relief, river }: Ground): Uint8Array {
  const streams = river.slice();
  const area = new Float32Array(n * n).fill((sideM / n) ** 2);
  const order = Uint32Array.from(relief, (_, i) => i).sort((a, b) => relief[b] - relief[a]);
  const near = Math.round(n / 40);
  const hasRiver = (cell: number): boolean => {
    const row = Math.floor(cell / n);
    const col = cell % n;
    for (let r = Math.max(0, row - near); r <= Math.min(n - 1, row + near); r++) {
      for (let c = Math.max(0, col - near); c <= Math.min(n - 1, col + near); c++) {
        if (river[r * n + c]) return true;
      }
    }
    return false;
  };
  for (const cell of order) {
    const row = Math.floor(cell / n);
    const col = cell % n;
    let lowest = cell;
    for (let r = Math.max(0, row - 1); r <= Math.min(n - 1, row + 1); r++) {
      for (let c = Math.max(0, col - 1); c <= Math.min(n - 1, col + 1); c++) {
        if (relief[r * n + c] < relief[lowest]) lowest = r * n + c;
      }
    }
    if (lowest !== cell) area[lowest] += area[cell];
    if (area[cell] >= GULLY_M2 && relief[cell] > 0 && !hasRiver(cell)) streams[cell] = 1;
  }
  return streams;
}

export interface Snapped {
  x: number;
  y: number;
  /** No hay ningún cauce cerca: ahí apenas baja agua. */
  dry: boolean;
}

/**
 * Imán suave: lleva la presa al eje del cauce más próximo y arrima el bosque a la orilla. Solo cuenta
 * las celdas donde la pieza puede ir (`allowed`). Lejos de todo cauce, la pieza se queda donde está.
 */
export function snapToStream(
  { n, sideM }: Grid,
  streams: Uint8Array,
  type: PieceType,
  x: number,
  y: number,
  allowed: (cell: number) => boolean,
): Snapped {
  const reachM = REACH_M[type];
  if (reachM === undefined) return { x, y, dry: false };
  const reach = (reachM * n) / sideM;
  const cx = x * n - 0.5;
  const cy = y * n - 0.5;
  const found: { dx: number; dy: number; far2: number }[] = [];
  let nearest = Infinity;
  for (let row = Math.max(0, Math.ceil(cy - reach)); row <= Math.min(n - 1, cy + reach); row++) {
    for (let col = Math.max(0, Math.ceil(cx - reach)); col <= Math.min(n - 1, cx + reach); col++) {
      const far2 = (col - cx) ** 2 + (row - cy) ** 2;
      if (!streams[row * n + col] || far2 > reach * reach || !allowed(row * n + col)) continue;
      found.push({ dx: col - cx, dy: row - cy, far2 });
      nearest = Math.min(nearest, far2);
    }
  }
  if (found.length === 0) return { x, y, dry: true };

  // Media de las celdas más próximas: la pieza se desliza por el cauce sin saltar de celda en celda.
  let weight = 0;
  let dx = 0;
  let dy = 0;
  for (const spot of found) {
    const w = Math.exp((nearest - spot.far2) / 3);
    weight += w;
    dx += w * spot.dx;
    dy += w * spot.dy;
  }
  dx /= weight;
  dy /= weight;
  const far = Math.hypot(dx, dy);
  const keep = type === 'basoa' ? Math.min(far, (BANK_M * n) / sideM) : 0;
  const pull = far > 0 ? (far - keep) / far : 0;
  return { x: x + (dx * pull) / n, y: y + (dy * pull) / n, dry: false };
}
