import { pieceSpec } from '../sim/config.ts';
import { footprint, wallSides, type Grid, type Piece } from '../sim/pieces.ts';

/** Más allá del borde de un bosque o de un suelo, el agua se va enturbiando otra vez poco a poco: parte de su radio. */
const BEYOND = 0.3;

/**
 * Cómo tratan las piezas al agua que se dibuja, celda a celda y en dos bytes: calma (bosque y suelo permeable) y choque
 * (lado mojado del muro y coronación de la presa). Es un acento sobre la corriente del motor, que no se entera.
 */
export function waterMood(pieces: readonly Piece[], grid: Grid): Uint8Array {
  const { n, sideM, wide } = grid;
  const mood = new Uint8Array(n * n * 2);
  const raise = (cell: number, channel: 0 | 1, value: number): void => {
    const k = cell * 2 + channel;
    mood[k] = Math.max(mood[k], Math.round(255 * value));
  };
  for (const piece of pieces) {
    if (piece.type === 'horma') for (const cell of wallSides(piece, grid).wet) raise(cell, 1, 1);
    if (piece.type === 'presa') for (const cell of footprint(piece, grid)) raise(cell, 1, 0.7);
    const { radius } = pieceSpec(piece.type, wide);
    if (radius === undefined) continue;
    const r = (radius * n) / sideM;
    const reach = r * (1 + BEYOND);
    const [cx, cy] = [piece.x * n - 0.5, piece.y * n - 0.5];
    for (let row = Math.max(0, Math.ceil(cy - reach)); row <= Math.min(n - 1, cy + reach); row++) {
      for (let col = Math.max(0, Math.ceil(cx - reach)); col <= Math.min(n - 1, cx + reach); col++) {
        const far = Math.hypot(col - cx, row - cy) / r;
        if (far < 1 + BEYOND) raise(row * n + col, 0, Math.min(1, (1 + BEYOND - far) / (2 * BEYOND)));
      }
    }
  }
  return mood;
}
