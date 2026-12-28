import type { Phase, PrepStep } from '../ui/hud';

/** Pasos de la primera partida guiada. */
export type TourStep = 1 | 2 | 3 | 4 | 5 | 6;

/** Lo que hay que saber de la partida para decir por qué paso va. */
export interface TourFacts {
  /** Ya ha pasado por el selector: ha elegido un pueblo o se ha quedado con el que había. */
  chosen: boolean;
  phase: Phase;
  step: PrepStep;
  /** Lleva una pieza en la mano. */
  holding: boolean;
  pieces: number;
}

export const TOUR_START: TourFacts = { chosen: false, phase: 'loading', step: 'frame', holding: false, pieces: 0 };

/**
 * Paso que toca, o null si ahora no hay nada que decir: mientras carga otro pueblo, mientras llueve o si se ha
 * llegado al resultado sin piezas que comparar. Sale siempre del estado de la partida, así que avanza con los
 * controles del juego y, si se deshace algo, vuelve al paso que corresponda.
 */
export function tourStep({ chosen, phase, step, holding, pieces }: TourFacts): TourStep | null {
  if (phase === 'rain') return null;
  if (phase === 'result') return pieces > 0 ? 6 : null;
  // El pueblo se puede elegir también mientras se carga el primero.
  if (phase === 'loading') return chosen ? null : 1;
  if (step === 'place') return pieces > 0 ? 5 : holding ? 4 : 3;
  return chosen || step === 'risk' ? 2 : 1;
}

/** Con el resultado ya comparado, volver a jugar, cambiar de escenario o de pueblo termina la guía. */
export const tourEnds = (shown: TourStep | null, { phase }: TourFacts): boolean => shown === 6 && phase !== 'result';
