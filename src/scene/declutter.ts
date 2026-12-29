/** Qué rótulos secundarios caben en pantalla. Sin dependencias del navegador. */

/** Rótulo en pantalla, en píxeles: su centro y su tamaño. */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Aire con el borde de la pantalla, en píxeles. Entre rótulos basta con el margen que ya lleva cada uno. */
const EDGE_PX = 4;
/** Aire de más que necesita para volver uno que se había quitado: sin él, parpadearía al girar la cámara. */
const RETURN_PX = 4;

const overlap = (a: Box, b: Box, air: number): boolean =>
  Math.abs(a.x - b.x) < (a.w + b.w) / 2 + air && Math.abs(a.y - b.y) < (a.h + b.h) / 2 + air;

/**
 * Los secundarios que se ven, por orden de preferencia: enteros en la pantalla y sin pisar ni los `fixed` (el pueblo y su
 * río, que mandan siempre) ni los secundarios que van antes. `seen` dice cuáles se veían ya. Un `null` no se puede ver.
 */
export function fitting(
  fixed: readonly Box[],
  others: readonly (Box | null)[],
  seen: readonly boolean[],
  view: { width: number; height: number },
): boolean[] {
  const taken = [...fixed];
  return others.map((box, k) => {
    if (!box) return false;
    const air = seen[k] ? 0 : RETURN_PX;
    const edge = EDGE_PX + air;
    const whole =
      box.x - box.w / 2 >= edge && box.x + box.w / 2 <= view.width - edge &&
      box.y - box.h / 2 >= edge && box.y + box.h / 2 <= view.height - edge;
    if (!whole || taken.some((other) => overlap(box, other, air))) return false;
    taken.push(box);
    return true;
  });
}
