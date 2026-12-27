import { AFFECTED_DEPTH, FLOODED_DEPTH } from '../sim/config';
import type { MapPoint } from './ground';

/** Puntos de cada edificio que deben tener agua: no basta una esquina ni un lado. */
const ENOUGH_POINTS = 3;

/** Celda del motor que contiene un punto: la fila 0 es el norte y la columna 0, el oeste. */
const cellAt = ({ x, y }: MapPoint, n: number): number => Math.floor(y * n) * n + Math.floor(x * n);

/** Calado en metros que se ve en un punto: se interpola igual que lo hace la GPU con la mancha de agua. */
function visibleDepth(depths: Uint16Array, n: number, { x, y }: MapPoint): number {
  const px = Math.min(n - 1, Math.max(0, x * n - 0.5));
  const py = Math.min(n - 1, Math.max(0, y * n - 0.5));
  const col = Math.min(n - 2, Math.floor(px));
  const row = Math.min(n - 2, Math.floor(py));
  const fx = px - col;
  const fy = py - row;
  const i = row * n + col;
  const above = depths[i] * (1 - fx) + depths[i + 1] * fx;
  const below = depths[i + n] * (1 - fx) + depths[i + n + 1] * fx;
  return (above * (1 - fy) + below * fy) / 1000;
}

/**
 * Al suavizar la mancha, el río se dibuja media celda más ancho y parece mojar los muelles secos.
 * Por eso cuenta el menor de los dos: el calado de la celda y el que se ve.
 */
const depthAt = (depths: Uint16Array, n: number, point: MapPoint): number =>
  Math.min(depths[cellAt(point, n)] / 1000, visibleDepth(depths, n, point));

/**
 * Celdas a las que llega el agua del cauce, la ría o el mar, de vecina en vecina. Deja fuera los
 * charcos que la lluvia forma en las hondonadas de las laderas.
 */
function reachedFrom(source: Uint8Array, depths: Uint16Array, n: number): Uint8Array {
  const least = AFFECTED_DEPTH * 1000;
  const reached = source.slice();
  const queue: number[] = [];
  reached.forEach((is, cell) => is && queue.push(cell));
  while (queue.length > 0) {
    const cell = queue.pop()!;
    const col = cell % n;
    const row = (cell - col) / n;
    for (let y = Math.max(0, row - 1); y <= Math.min(n - 1, row + 1); y++) {
      for (let x = Math.max(0, col - 1); x <= Math.min(n - 1, col + 1); x++) {
        const next = y * n + x;
        if (reached[next] || depths[next] < least) continue;
        reached[next] = 1;
        queue.push(next);
      }
    }
  }
  return reached;
}

/**
 * Dice qué edificios están inundados. Cada uno trae su centro y sus cuatro esquinas: cuentan el
 * calado medio, que no sea cosa de una esquina suelta y que el agua venga del cauce o del mar.
 * Sin capa de ríos (`source` nulo) no se puede saber de dónde viene, y basta con lo demás.
 */
export function floodedBuildings(
  buildings: readonly (readonly MapPoint[])[],
  depths: Uint16Array,
  n: number,
  source: Uint8Array | null,
): boolean[] {
  const deep = buildings.map((points) => {
    const metres = points.map((point) => depthAt(depths, n, point));
    const mean = metres.reduce((sum, h) => sum + h, 0) / metres.length;
    return mean >= FLOODED_DEPTH && metres.filter((h) => h >= FLOODED_DEPTH).length >= ENOUGH_POINTS;
  });
  if (!source || !deep.includes(true)) return deep;
  const reached = reachedFrom(source, depths, n);
  return deep.map((is, k) => is && buildings[k].some((point) => reached[cellAt(point, n)] === 1));
}
