import { footprint, storeCells, wallSides, type Grid } from '../sim/pieces.ts';
import type { Piece } from '../sim/pieces.ts';
import { speedOf, type Water } from '../sim/wire.ts';

/** Qué le hace el agua a cada pieza, para que se vea en ella. Sin dependencias del navegador. */

export interface Life {
  /** De 0 a 1: agua que cruza el bosque, que rebosa la presa, que choca con el muro o que ha empapado el suelo. */
  force: number;
  /** Hacia dónde empuja, hacia el este y hacia el sur; largo 1 como mucho. */
  east: number;
  south: number;
}
export const AT_REST: Life = { force: 0, east: 0, south: 0 };

/** Calado, en metros, para que un punto del bosque cuente como mojado. */
const WET = 0.06;
/** Parte del bosque con agua que ya lo mueve entero. */
const REACHED = 0.3;
/** Velocidad, en m/s, a la que las copas llegan a su tope. */
const PUSH = 0.6;
/** Calado del remanso de la presa y del agua contra el muro, en metros, entre los que la espuma va a más. */
const POOL = { from: 0.15, to: 1.2 };
const AGAINST = { from: 0.1, to: 0.7 };
/** Lámina absorbida, en metros, con la que el suelo está ya casi en su tono más oscuro. */
const SOAKED = 0.35;

const ramp = (value: number, { from, to }: { from: number; to: number }): number =>
  Math.min(1, Math.max(0, (value - from) / (to - from)));

/** Prepara las celdas de una pieza una sola vez. `soak` son los metros de agua que ha absorbido, según el motor. */
export function watchPiece(piece: Piece, channel: Uint8Array, grid: Grid): (water: Water, soak: number) => Life {
  const cells =
    piece.type === 'horma' ? wallSides(piece, grid).wet
    : piece.type === 'presa' ? [...footprint(piece, grid), ...storeCells(piece, channel, grid)]
    : footprint(piece, grid);
  return ({ depths, current }, soak) => {
    if (piece.type === 'lurzorua') return { ...AT_REST, force: 1 - Math.exp(-Math.max(0, soak) / SOAKED) };
    let [deepest, wet, east, south] = [0, 0, 0, 0];
    for (const cell of cells) {
      const depth = depths[cell] / 1000;
      deepest = Math.max(deepest, depth);
      if (depth < WET) continue;
      wet++;
      east += speedOf(current[cell * 2]);
      south += speedOf(current[cell * 2 + 1]);
    }
    if (wet === 0) return AT_REST;
    [east, south] = [east / wet / PUSH, south / wet / PUSH];
    const over = Math.max(1, Math.hypot(east, south));
    const force =
      piece.type === 'basoa' ? Math.min(1, wet / cells.length / REACHED) : ramp(deepest, piece.type === 'presa' ? POOL : AGAINST);
    return { force, east: east / over, south: south / over };
  };
}

/** Se acerca poco a poco a lo que toca: el agua llega de golpe a las celdas, pero las piezas no dan tirones. */
export function easeLife(from: Life, to: Life, dt: number): Life {
  const part = 1 - Math.exp(-dt * 3);
  const mix = (a: number, b: number): number => a + (b - a) * part;
  return { force: mix(from.force, to.force), east: mix(from.east, to.east), south: mix(from.south, to.south) };
}
