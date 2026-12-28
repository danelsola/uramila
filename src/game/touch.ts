/** Cuentas de la colocación con el dedo, sin DOM: las usa la maqueta y se prueban aparte. */

/** Movimiento máximo, en píxeles, para que un toque con el dedo no cuente como desplazar la cámara. */
export const TOUCH_SLOP_PX = 12;
/** Distancia mínima a la que el dedo agarra la pieza que se está ajustando: un blanco de 88 px. */
export const GRAB_PX = 44;
/** Distancia a la que un toque reabre una pieza puesta; con otra en la mano, menos, para poder ponerla al lado. */
const REOPEN_PX = { free: 32, holding: 18 } as const;

export interface Point {
  x: number;
  y: number;
}

const apart = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);

/** ¿Se ha movido el dedo lo bastante para que el gesto sea de cámara? */
export const isPan = (from: Point, to: Point): boolean => apart(from, to) > TOUCH_SLOP_PX;

/** ¿Agarra el dedo la pieza? De cerca, vale todo lo que ocupa en pantalla (`radius`). */
export const grabs = (finger: Point, piece: Point, radius: number): boolean =>
  apart(finger, piece) <= Math.max(GRAB_PX, radius);

/** Pieza puesta que reabre un toque: la más cercana, si está a mano. Devuelve su lugar en la lista o -1. */
export function reopened(finger: Point, pieces: readonly Point[], holding: boolean): number {
  let nearest = -1;
  let least: number = holding ? REOPEN_PX.holding : REOPEN_PX.free;
  pieces.forEach((piece, k) => {
    const far = apart(finger, piece);
    if (far <= least) [nearest, least] = [k, far];
  });
  return nearest;
}

/** Hueco entre la pieza y sus botones, y entre los botones y el borde. */
const CHIP_GAP = 12;

/**
 * Esquina de los botones de una pieza: encima de ella y centrados; si arriba no caben, debajo. Nunca se salen de
 * `area`, que es lo que dejan libre las barras.
 */
export function chipCorner(
  piece: Point,
  radius: number,
  chip: { width: number; height: number },
  area: { left: number; right: number; top: number; bottom: number },
): Point {
  const reach = Math.max(GRAB_PX, radius) + CHIP_GAP;
  const above = piece.y - reach - chip.height;
  const limit = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value));
  return {
    x: limit(piece.x - chip.width / 2, area.left, area.right - chip.width),
    y: limit(above >= area.top ? above : piece.y + reach, area.top, area.bottom - chip.height),
  };
}
