import type { Rain } from '../sim/config.ts';

/** Cielo y luz de la escena según la lluvia. Sin dependencias del navegador. */

export interface Mood {
  /** Fondo de la escena. */
  studio: string;
  /** Luz ambiental: la del cielo y la que rebota en el suelo. */
  sky: string;
  ground: string;
  skyPower: number;
  sun: string;
  sunPower: number;
  fillPower: number;
}

/** Sin lluvia: la luz clara de maqueta. */
export const CLEAR_SKY: Mood = {
  studio: '#F4EDE0',
  sky: '#FBF9F5',
  ground: '#CBBEAA',
  skyPower: 1.9,
  sun: '#FFF0DC',
  sunPower: 2.4,
  fillPower: 1.2,
};

/** De más calma a más tormenta. El fondo se cierra más que la luz, para que el agua y las casas se sigan leyendo. */
export const MOODS: Record<Rain, Mood> = {
  zirimiriLuzea: {
    studio: '#DDE4E8',
    sky: '#F1F5F8',
    ground: '#BFC0BC',
    skyPower: 1.88,
    sun: '#F6F1E8',
    sunPower: 1.85,
    fillPower: 1.25,
  },
  zaparrada: {
    studio: '#C6CFD5',
    sky: '#E8EFF4',
    ground: '#B1B5B5',
    skyPower: 1.85,
    sun: '#F0EDE6',
    sunPower: 1.6,
    fillPower: 1.25,
  },
  euriJasa: {
    studio: '#9DABB6',
    sky: '#DCE7F0',
    ground: '#A0A7AC',
    skyPower: 1.75,
    sun: '#E9ECEE',
    sunPower: 1.4,
    fillPower: 1.3,
  },
};

/** Lo que tarda en cambiar el cielo, en segundos. */
export const SKY_SECONDS = 2.2;
/** Lo que tarda en volver el sol al acabar la tormenta. */
export const CLEAR_SECONDS = 2;
/** Por el camino, el sol sale algo más cálido y más fuerte que la luz de siempre, y se queda en ella. */
export const SUNBREAK = { sun: '#FFD9A0', tint: 0.65, power: 0.22 };
/** Fuerza de ese sol, de 0 a 1, según lo que lleva despejado: nada al empezar y nada al acabar. */
export const sunbreakAt = (cleared: number): number => (cleared <= 0 || cleared >= 1 ? 0 : Math.sin(Math.PI * cleared ** 1.4));

/**
 * Relámpagos, por parte de la tormenta ya vista: dos en toda la Euri-jasa y ninguno en las demás. A velocidad doble
 * quedan a unos cinco segundos: muy lejos de los tres por segundo que pone como tope la pauta 2.3.1 de las WCAG.
 */
export const LIGHTNING: Record<Rain, readonly number[]> = { zirimiriLuzea: [], zaparrada: [], euriJasa: [0.26, 0.6] };
/** Aunque algo fallara, nunca dos destellos en menos de estos segundos. */
export const FLASH_GAP = 2;
/** Un destello: sube sin golpe y se apaga despacio. */
const FLASH = { rise: 0.14, fade: 0.75 };
export const FLASH_SECONDS = FLASH.rise + FLASH.fade;
/** Cuánto aclara la luz ambiental y el fondo en el punto más alto. */
export const FLASH_POWER = { sky: 0.4, studio: 0.22 };

/** Fuerza de un destello, de 0 a 1, según los segundos que lleva. */
export function flashAt(age: number): number {
  if (age <= 0 || age >= FLASH_SECONDS) return 0;
  const t = age < FLASH.rise ? age / FLASH.rise : 1 - (age - FLASH.rise) / FLASH.fade;
  return t * t * (3 - 2 * t);
}

/** Relámpagos que caen entre dos momentos de la tormenta. */
export const strikes = (rain: Rain, before: number, now: number): boolean =>
  LIGHTNING[rain].some((at) => before < at && now >= at);
