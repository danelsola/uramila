import type { Phase, PrepStep } from '../ui/hud';

/** Pasos de la primera partida guiada. */
export type TourStep = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

/** Lo que hay que saber de la partida para decir por qué paso va. */
export interface TourFacts {
  /** Ya ha pasado por el selector: ha elegido un pueblo o se ha quedado con el que había. */
  chosen: boolean;
  /** Ya sabe mover la maqueta: la ha movido, ha pulsado «Jarraitu» o ha ido directamente a lo siguiente. Con el dedo, siempre. */
  explored: boolean;
  phase: Phase;
  step: PrepStep;
  /** Lleva una pieza en la mano. */
  holding: boolean;
  pieces: number;
  /** Ya ha tocado el selector de año y lluvia. En el móvil, siempre: se elige al hacer llover. */
  weather: boolean;
}

export const TOUR_START: TourFacts = {
  chosen: false,
  explored: false,
  phase: 'loading',
  step: 'frame',
  holding: false,
  pieces: 0,
  weather: false,
};

/**
 * Paso que toca, o null si ahora no hay nada que decir: mientras carga otro pueblo, mientras llueve o si se ha
 * llegado al resultado sin piezas que comparar. Sale siempre del estado de la partida, así que avanza con los
 * controles del juego y, si se deshace algo, vuelve al paso que corresponda.
 */
export function tourStep({ chosen, explored, phase, step, holding, pieces, weather }: TourFacts): TourStep | null {
  if (phase === 'rain') return null;
  if (phase === 'result') return pieces > 0 ? 8 : null;
  // El pueblo se puede elegir también mientras se carga el primero.
  if (phase === 'loading') return chosen ? null : 1;
  // Con la primera pieza puesta, el año y la lluvia; en cuanto los toca, a llover.
  if (step === 'place') return pieces > 0 ? (weather ? 7 : 6) : holding ? 5 : 4;
  if (step === 'risk') return 3;
  if (!chosen) return 1;
  return explored ? 3 : 2;
}

/** Con el resultado ya comparado, volver a jugar, cambiar de escenario o de pueblo termina la guía. */
export const tourEnds = (shown: TourStep | null, { phase }: TourFacts): boolean => shown === 8 && phase !== 'result';
