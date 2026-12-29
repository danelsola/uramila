/** Dónde va cada árbol de un bosque de ribera. Sin dependencias del navegador. */

export const TREES = 15;

interface Point {
  x: number;
  y: number;
}

export interface GroveSpot {
  dx: number;
  dy: number;
  size: number;
  turn: number;
}

/** Árboles repartidos en espiral, con tamaños algo distintos. */
export function grove(radius: number): GroveSpot[] {
  return Array.from({ length: TREES }, (_, k) => {
    const r = radius * Math.sqrt((k + 0.4) / TREES);
    const angle = k * 2.39996;
    return {
      dx: r * Math.cos(angle),
      dy: r * Math.sin(angle),
      size: 0.85 + 0.35 * ((k * 0.618) % 1),
      turn: k,
    };
  });
}

/** Lo que se aparta un árbol, en radios del bosque, para no caer en una casa o en el agua. */
const STEPS = [0.12, 0.22];
const SIDES = 8;

/** El sitio de un árbol: el suyo o, si no está libre, el más próximo a la redonda. Null si no hay: ahí no crece. */
export function plantAt(spot: Point, radius: number, isFree: (at: Point) => boolean): Point | null {
  if (isFree(spot)) return spot;
  for (const step of STEPS) {
    for (let k = 0; k < SIDES; k++) {
      const angle = (k * 2 * Math.PI) / SIDES;
      const at = { x: spot.x + radius * step * Math.cos(angle), y: spot.y + radius * step * Math.sin(angle) };
      if (isFree(at)) return at;
    }
  }
  return null;
}
