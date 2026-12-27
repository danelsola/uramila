import type { PieceType } from './config.ts';
import type { Grid } from './pieces.ts';

export interface Ground extends Grid {
  /** Cotas suavizadas en ventanas de 3x3 celdas (véase `surveyGround`). */
  relief: Float32Array;
  /** Celdas por donde pasa un cauce; vacío si la capa no está disponible. */
  river: Uint8Array;
  /** Dirección del cauce en cada celda, como (cos 2a, sen 2a): así 179° y 1° son casi lo mismo. */
  along: Float32Array;
}

/** Media de cada celda con sus ocho vecinas: sin ella, un solo escalón del DEM decide el ángulo. */
function smoothed(cells: Float32Array, n: number): Float32Array {
  const out = new Float32Array(cells.length);
  for (let row = 0; row < n; row++) {
    for (let col = 0; col < n; col++) {
      let sum = 0;
      let count = 0;
      for (let r = Math.max(0, row - 1); r <= Math.min(n - 1, row + 1); r++) {
        for (let c = Math.max(0, col - 1); c <= Math.min(n - 1, col + 1); c++) {
          sum += cells[r * n + c];
          count++;
        }
      }
      out[row * n + col] = sum / count;
    }
  }
  return out;
}

/** Pendiente alrededor de un punto: vector cuesta abajo, en m por celda. */
export function downhill({ n, relief }: Ground, x: number, y: number): [number, number] {
  const limit = (v: number): number => Math.min(n - 1.001, Math.max(0, v));
  // Interpolado entre celdas, para que el ángulo cambie poco a poco al mover la pieza.
  const at = (px: number, py: number): number => {
    const cx = limit(px);
    const cy = limit(py);
    const col = Math.floor(cx);
    const row = Math.floor(cy);
    const fx = cx - col;
    const fy = cy - row;
    const i = row * n + col;
    return (
      (relief[i] * (1 - fx) + relief[i + 1] * fx) * (1 - fy) +
      (relief[i + n] * (1 - fx) + relief[i + n + 1] * fx) * fy
    );
  };
  const px = x * n - 0.5;
  const py = y * n - 0.5;
  return [(at(px - 1.5, py) - at(px + 1.5, py)) / 3, (at(px, py - 1.5) - at(px, py + 1.5)) / 3];
}

/** Prepara lo que hace falta para orientar piezas; solo se calcula una vez. */
export function surveyGround(cells: Float32Array, river: Uint8Array, { n, sideM, wide }: Grid): Ground {
  const ground: Ground = { n, sideM, wide, relief: smoothed(cells, n), river, along: new Float32Array(n * n * 2) };
  const span = n / 40; // unos 95 m
  for (let i = 0; i < river.length; i++) {
    if (!river[i]) continue;
    let weight = 0;
    let mx = 0;
    let my = 0;
    let xx = 0;
    let yy = 0;
    let xy = 0;
    eachRiverCell(ground, i % n, Math.floor(i / n), span, (dx, dy, far2) => {
      const w = (1 - far2 / (span * span)) ** 2;
      weight += w;
      mx += w * dx;
      my += w * dy;
      xx += w * dx * dx;
      yy += w * dy * dy;
      xy += w * dx * dy;
    });
    // Eje principal del tramo: diferencia y covarianza dan el ángulo doble.
    const vx = xx / weight - (mx / weight) ** 2;
    const vy = yy / weight - (my / weight) ** 2;
    const vxy = xy / weight - (mx * my) / (weight * weight);
    ground.along[i * 2] = (vx - vy) / (vx + vy + 0.3);
    ground.along[i * 2 + 1] = (2 * vxy) / (vx + vy + 0.3);
  }
  return ground;
}

/** Recorre los cauces a menos de `reach` celdas de un punto, con su distancia al cuadrado. */
function eachRiverCell(
  { n, river }: Ground,
  cx: number,
  cy: number,
  reach: number,
  visit: (dx: number, dy: number, far2: number, cell: number) => void,
): void {
  for (let row = Math.max(0, Math.ceil(cy - reach)); row <= Math.min(n - 1, cy + reach); row++) {
    for (let col = Math.max(0, Math.ceil(cx - reach)); col <= Math.min(n - 1, cx + reach); col++) {
      const cell = row * n + col;
      if (!river[cell]) continue;
      const far2 = (col - cx) ** 2 + (row - cy) ** 2;
      if (far2 < reach * reach) visit(col - cx, row - cy, far2, cell);
    }
  }
}

/**
 * Dirección del valle en un punto y lado en que queda el río. Manda el tramo de cauce más cercano y
 * ayuda la curva de nivel, que decide sola cuando no hay ningún río a la vista.
 */
function valley(
  ground: Ground,
  x: number,
  y: number,
): { angle: number; towards: [number, number] } {
  const { n, along } = ground;
  const cx = x * n - 0.5;
  const cy = y * n - 0.5;
  const reach = n / 11; // unos 345 m

  const [gx, gy] = downhill(ground, x, y);
  // Perpendicular a la cuesta, en ángulo doble: (cos 2a, sen 2a) = -(gx² - gy², 2 gx gy) / |g|².
  const trust = 0.25 / (gx * gx + gy * gy + 0.02);
  let cos2 = -(gx * gx - gy * gy) * trust;
  let sin2 = -2 * gx * gy * trust;

  let nearest = Infinity;
  eachRiverCell(ground, cx, cy, reach, (_dx, _dy, far2) => {
    nearest = Math.min(nearest, far2);
  });
  let towards: [number, number] = [gx, gy];
  if (nearest < Infinity) {
    // Media de los tramos más próximos. De lejos se mezclan más, para que el paso de un brazo del
    // río a otro sea un giro y no un salto.
    const blur = 2 * (1.6 + 0.16 * Math.sqrt(nearest)) ** 2;
    let weight = 0;
    let c = 0;
    let s = 0;
    towards = [0, 0];
    eachRiverCell(ground, cx, cy, reach, (dx, dy, far2, cell) => {
      const w = Math.exp((nearest - far2) / blur);
      weight += w;
      c += w * along[cell * 2];
      s += w * along[cell * 2 + 1];
      towards[0] += w * dx;
      towards[1] += w * dy;
    });
    const pull = (2.5 * (1 - nearest / (reach * reach)) ** 2) / weight;
    cos2 += c * pull;
    sin2 += s * pull;
  }
  return { angle: 0.5 * Math.atan2(sin2, cos2), towards };
}

/**
 * Orientación de una pieza: la presa cruza el cauce y el muro acompaña a la orilla. `turn` es el
 * giro que añade el jugador, en radianes.
 */
export function orient(
  ground: Ground,
  type: PieceType,
  x: number,
  y: number,
  turn = 0,
): { angle: number; side: number } {
  if (type !== 'presa' && type !== 'horma') return { angle: 0, side: 1 };
  const { angle: along, towards } = valley(ground, x, y);
  const angle = along + (type === 'presa' ? Math.PI / 2 : 0) + turn;
  const side = -Math.sin(angle) * towards[0] + Math.cos(angle) * towards[1] >= 0 ? 1 : -1;
  return { angle, side };
}
