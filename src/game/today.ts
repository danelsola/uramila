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

/** Celdas que el agua gana de un resultado a otro: 1 donde solo el segundo llega a los 15 cm con los que cuenta un área inundada. */
export function gainedCells(before: Uint16Array, after: Uint16Array): Uint8Array {
  const least = AFFECTED_DEPTH * 1000;
  return Uint8Array.from(after, (depth, cell) => (depth >= least && before[cell] < least ? 1 : 0));
}
