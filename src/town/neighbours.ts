import { spotIn, type Frame, type Town } from './frame.ts';

/** Pueblo vecino cuyo centro cae dentro de la maqueta, en fracción del lado: x hacia el este, y hacia el sur. */
export interface Neighbour {
  town: Town;
  x: number;
  y: number;
}

/** Margen interior, en fracción del lado: más cerca del corte, el rótulo colgaría fuera de la maqueta. */
const MARGIN = 0.03;
/** Dos rótulos más juntos que esto sobre el terreno, en fracción del lado, no aclaran cuál es cada pueblo. */
const APART = 0.08;

/**
 * Municipios vecinos que se rotulan, del más próximo al más lejano de `centre`, que es donde va el rótulo principal.
 * Sale del índice ya cargado. Donde dos caen casi juntos se queda el más próximo, y ninguno se acerca al principal.
 */
export function neighboursIn(
  towns: readonly Town[],
  town: Town,
  frame: Frame,
  centre: { x: number; y: number },
): Neighbour[] {
  const gap = (a: { x: number; y: number }, b: { x: number; y: number }): number => Math.hypot(a.x - b.x, a.y - b.y);
  const within = (k: number): boolean => k >= MARGIN && k <= 1 - MARGIN;
  const kept: Neighbour[] = [];
  const found = towns
    .filter(({ id }) => id !== town.id)
    .map((other) => ({ town: other, ...spotIn(frame.bbox, ...(other.core ?? [other.lat, other.lon] as const)) }))
    .filter(({ x, y }) => within(x) && within(y))
    .sort((a, b) => gap(a, centre) - gap(b, centre));
  for (const spot of found) if ([centre, ...kept].every((other) => gap(spot, other) >= APART)) kept.push(spot);
  return kept;
}
