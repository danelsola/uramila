/** La huella del agua de hoy: hasta dónde llegó en Gaur, para verla en 2100 con las mismas piezas y la misma lluvia. Sin dependencias del navegador. */
import type { Scenario } from '../sim/config';

interface Placed {
  type: string;
  x: number;
  y: number;
  turn: number;
}

const sameAs = (pieces: readonly Placed[]): string => JSON.stringify(pieces.map(({ type, x, y, turn }) => [type, x, y, turn]));

export class Today {
  private kept: { depths: Uint16Array; pieces: string; told: boolean } | null = null;

  /** Al acabar una partida: la de Gaur con piezas deja su huella. La de otra época no toca la que hubiera. */
  keep({ epoch }: Scenario, pieces: readonly Placed[], depths: Uint16Array): void {
    if (epoch !== 'gaur') return;
    this.kept = pieces.length > 0 ? { depths, pieces: sameAs(pieces), told: false } : null;
  }

  /** Calados máximos de hoy, en milímetros, si toca compararlos con los del escenario que se juega. */
  seenFrom({ epoch }: Scenario): Uint16Array | null {
    return epoch === 'e2100' ? (this.kept?.depths ?? null) : null;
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

  /** ¿Hay que explicar la línea? Una sola vez por huella. */
  tell(): boolean {
    if (!this.kept || this.kept.told) return false;
    return (this.kept.told = true);
  }
}
