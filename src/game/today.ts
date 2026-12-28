/** Cómo quedó hoy el pueblo: la partida de Gaur, para compararla en 2100 con las mismas piezas y la misma lluvia. Sin dependencias del navegador. */
import { AFFECTED_DEPTH, type Scenario } from '../sim/config.ts';
import type { Water } from '../sim/wire';

interface Placed {
  type: string;
  x: number;
  y: number;
  turn: number;
}

/** El resultado de Gaur: hasta dónde llegó el agua y qué parte del casco inundó, o null sin mapa urbano. */
export interface Reference {
  peak: Water;
  percent: number | null;
}

const sameAs = (pieces: readonly Placed[]): string => JSON.stringify(pieces.map(({ type, x, y, turn }) => [type, x, y, turn]));

export class Today {
  private kept: (Reference & { pieces: string }) | null = null;

  /** Al acabar una partida: la de Gaur con piezas queda de referencia. La de otra época no toca la que hubiera. */
  keep({ epoch }: Scenario, pieces: readonly Placed[], { peak, percent }: Reference): void {
    if (epoch !== 'gaur') return;
    this.kept = pieces.length > 0 ? { peak, percent, pieces: sameAs(pieces) } : null;
  }

  /** El resultado de hoy, si toca compararlo con el del escenario que se juega. */
  seenFrom({ epoch }: Scenario): Reference | null {
    return epoch === 'e2100' ? this.kept : null;
  }

  /** Con otra lluvia, o al volver a Gaur, ya no hay nada que comparar. */
  followScenario(from: Scenario, to: Scenario): void {
    if (from.rain !== to.rain || (from.epoch !== 'gaur' && to.epoch === 'gaur')) this.forget();
  }

  /** Cualquier pieza puesta, movida, girada o quitada la borra, aunque después se deje como estaba. */
  followPieces(pieces: readonly Placed[]): void {
    if (this.kept && this.kept.pieces !== sameAs(pieces)) this.forget();
  }

  forget(): void {
    this.kept = null;
  }
}

/**
 * Celdas que el agua gana de un resultado a otro: 1 donde solo el segundo llega a los 15 cm con los que cuenta un área
 * inundada. En el mar no cuenta: ahí solo cambia hasta dónde se nota la corriente del río.
 */
export function gainedCells(before: Uint16Array, after: Uint16Array, sea: Uint8Array): Uint8Array {
  const least = AFFECTED_DEPTH * 1000;
  return Uint8Array.from(after, (depth, cell) => (depth >= least && before[cell] < least && !sea[cell] ? 1 : 0));
}

interface Spot {
  x: number;
  y: number;
}

/** Medio lado de la ventana en la que se busca dónde se concentra el cambio, en fracción del mapa: cabe en el plano cercano. */
const FOCUS_REACH = 0.09;
/** Lo que pesa una celda ganada frente a una casa: solo desempata entre sitios con las mismas casas nuevas. */
const CELL_WEIGHT = 0.002;

/**
 * Dónde se nota más el salto de hoy a 2100, en fracción del lado, o null si el agua no gana nada. Mandan las casas que se
 * mojan de nuevas; si no hay, el casco ganado y, si tampoco, cualquier área ganada.
 */
export function gainFocus(gained: Uint8Array, urban: Uint8Array, houses: readonly Spot[]): Spot | null {
  const n = Math.sqrt(gained.length);
  const weights = new Float64Array(n * n);
  if (houses.length > 0) {
    for (const { x, y } of houses) weights[Math.min(n - 1, Math.floor(y * n)) * n + Math.min(n - 1, Math.floor(x * n))] += 1;
    gained.forEach((is, cell) => (weights[cell] += is * CELL_WEIGHT));
  } else {
    const inTown = gained.some((is, cell) => is === 1 && urban[cell] === 1);
    gained.forEach((is, cell) => (weights[cell] = inTown ? is * urban[cell] : is));
  }

  // Sumas acumuladas: el peso de cualquier ventana sale de cuatro restas.
  const sums = new Float64Array((n + 1) ** 2);
  for (let row = 0; row < n; row++) {
    for (let col = 0; col < n; col++) {
      const at = (row + 1) * (n + 1) + col + 1;
      sums[at] = weights[row * n + col] + sums[at - 1] + sums[at - n - 1] - sums[at - n - 2];
    }
  }
  const reach = Math.max(1, Math.round(FOCUS_REACH * n));
  const windowAt = (row: number, col: number) => ({
    top: Math.max(0, row - reach),
    bottom: Math.min(n, row + reach + 1),
    left: Math.max(0, col - reach),
    right: Math.min(n, col + reach + 1),
  });
  let most = 1e-9;
  let best: ReturnType<typeof windowAt> | null = null;
  for (let row = 0; row < n; row++) {
    for (let col = 0; col < n; col++) {
      const area = windowAt(row, col);
      const { top, bottom, left, right } = area;
      const sum = sums[bottom * (n + 1) + right] - sums[top * (n + 1) + right] - sums[bottom * (n + 1) + left] + sums[top * (n + 1) + left];
      // Con margen: las sumas acumuladas arrastran decimales.
      if (sum > most + 1e-9) [most, best] = [sum, area];
    }
  }
  if (!best) return null;

  // Varias ventanas contienen lo mismo: el centro de lo que hay dentro no depende de cuál haya salido.
  let [total, x, y] = [0, 0, 0];
  for (let row = best.top; row < best.bottom; row++) {
    for (let col = best.left; col < best.right; col++) {
      const weight = weights[row * n + col];
      total += weight;
      x += weight * (col + 0.5);
      y += weight * (row + 0.5);
    }
  }
  return { x: x / total / n, y: y / total / n };
}
