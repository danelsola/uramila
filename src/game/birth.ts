import type { PieceType } from '../sim/config.ts';

/** Cómo nace cada pieza al colocarla, en segundos y unidades de escena. Sin dependencias del navegador. */

/** El bosque entero; cada árbol tarda `TREE` y salen uno tras otro, del centro hacia fuera. */
const GROVE = 0.35;
const TREE = 0.19;
/** Presa y muro: caen desde `HEIGHT` y se asientan en seco. */
const HEIGHT = 3;
const DROP = 0.22;
/** Parte de la caída en la que tocan el suelo; el resto es el asiento. */
const LANDS = 0.76;
const HOP = 0.035;
/** El suelo permeable, del centro al borde. */
const SPREAD = 0.3;
/** Lo que tarda en irse el polvo, desde que la pieza toca el suelo. */
export const DUST_SECONDS = 0.3;
export const LANDING = DROP * LANDS;

export const BIRTH_SECONDS: Record<PieceType, number> = { basoa: GROVE, presa: DROP, horma: DROP, lurzorua: SPREAD };

const clamp = (t: number): number => Math.min(1, Math.max(0, t));

/** De 0 a 1 pasándose un poco al final: el rebote elástico, ligero. */
export function easeOutBack(t: number): number {
  const c = 1.7;
  return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2;
}

/** Con movimiento reducido (`still`) una pieza está acabada desde el primer instante. */
export const isGrowing = (type: PieceType, age: number, still: boolean): boolean => !still && age < BIRTH_SECONDS[type];

/** Tamaño del árbol `k` de `count`, de 0 a 1 y algo más con el rebote. */
export function treeSize(k: number, count: number, age: number, still: boolean): number {
  if (still) return 1;
  const start = ((GROVE - TREE) * k) / Math.max(1, count - 1);
  return Math.max(0, easeOutBack(clamp((age - start) / TREE)));
}

/** Altura sobre su sitio de una presa o un muro que cae. */
export function dropHeight(age: number, still: boolean): number {
  if (still || age >= DROP) return 0;
  const t = clamp(age / DROP);
  if (t < LANDS) return HEIGHT * (1 - (t / LANDS) ** 2);
  return HOP * Math.sin((Math.PI * (t - LANDS)) / (1 - LANDS));
}

/** Matas de la presa: brotan al tocar suelo. */
export const shrubSize = (age: number, still: boolean): number =>
  still ? 1 : easeOutBack(clamp((age - LANDING) / (DROP - LANDING)));

/** Radio del suelo permeable, de 0 a 1, y fuerza de la onda clara que lleva en el borde. */
export function spread(age: number, still: boolean): { radius: number; wave: number } {
  if (still || age >= SPREAD) return { radius: 1, wave: 0 };
  const t = clamp(age / SPREAD);
  return { radius: 1 - (1 - t) ** 2, wave: 1 - t };
}

/** Vibración breve al confirmar una pieza. Donde no se puede, no pasa nada. */
export function buzz(device: { vibrate?: (ms: number) => boolean } = navigator): void {
  try {
    device.vibrate?.(14);
  } catch {
    // Algún navegador la bloquea: el juego sigue igual.
  }
}
