import type { PieceType } from '../sim/config.ts';
import { downhill, type Ground } from '../sim/orient.ts';
import { snapToStream, type Snapped } from '../sim/snap.ts';
import { footprint, type Piece } from '../sim/pieces.ts';

const MIN_GAP_M = 45;

export interface Board extends Ground {
  /** Cotas del DEM sin corregir el lecho. */
  cells: Float32Array;
  urban: Uint8Array;
  /** Cauces y vaguadas que atraen a presas y bosques. */
  streams: Uint8Array;
  /** Casco y calles, sin el cauce: el único sitio del suelo permeable. Null si no se sabe dónde está el casco. */
  soil: Uint8Array | null;
  /** Cota más alta a la que se admite una presa, en metros. */
  damMax: number;
}

const DAM_MIN_M = 0.5;
/** Cuesta máxima del suelo permeable: en el casco vale una calle empinada; sin saber dónde está el casco, solo el llano. */
const STREET_SLOPE = (25 * Math.PI) / 180;
const PLAIN_SLOPE = (15 * Math.PI) / 180;
/** Metros que puede subir una presa sobre el río del encuadre. */
export const DAM_REACH_M = 40;

/** Dónde queda la pieza al soltarla en un punto, con el imán hacia el cauce. */
export const settle = (board: Board, type: PieceType, x: number, y: number): Snapped =>
  snapToStream(board, board.streams, type, x, y, (cell) => {
    const height = board.cells[cell];
    return height >= DAM_MIN_M && (type !== 'presa' || (height <= board.damMax && !board.urban[cell]));
  });

/** Aviso del suelo permeable fuera del casco: ahí la pieza se ve apagada, no en rojo. */
export const OFF_TOWN = 'jokoa.oharra.hirigunea';

/** Motivo por el que la pieza no cabe ahí (clave de texto), o null si se puede colocar. */
export function whyInvalid(board: Board, piece: Piece, placed: readonly Piece[]): string | null {
  const { n, sideM } = board;
  const { x, y, type } = piece;
  const cell = Math.min(n - 1, Math.floor(y * n)) * n + Math.min(n - 1, Math.floor(x * n));
  if (type === 'lurzorua' && board.soil && !board.soil[cell]) return OFF_TOWN;
  const edge = 0.012;
  if (x < edge || y < edge || x > 1 - edge || y > 1 - edge) return hint(type);

  const height = board.cells[cell];
  if (height <= 0) return hint(type);
  if (type === 'presa') {
    if (height < DAM_MIN_M) return hint(type);
    if (height > board.damMax) return settle(board, type, x, y).dry ? 'jokoa.oharra.lehorra' : hint(type);
    if (footprint(piece, board).some((spot) => board.urban[spot])) return hint(type);
  }
  if (type === 'lurzorua') {
    const [gx, gy] = downhill(board, x, y);
    const slope = Math.atan((Math.hypot(gx, gy) * n) / sideM);
    if (slope > (board.soil ? STREET_SLOPE : PLAIN_SLOPE)) return hint(type);
  }
  const near = placed.some((p) => Math.hypot(p.x - x, p.y - y) * sideM < MIN_GAP_M);
  return near ? 'jokoa.oharra.hurbil' : null;
}

/** Hasta dónde busca sitio el imán del dedo, en metros. */
export const MAGNET_M = 120;

/**
 * Imán del dedo: el sitio más próximo donde la pieza cabe, a `MAGNET_M` como mucho. Se miran los centros de celda
 * del más cercano al más lejano; con `only`, solo esas celdas. Null si no hay ninguno.
 */
export function nearestSpot(
  { n, sideM }: Pick<Board, 'n' | 'sideM'>,
  { x, y }: { x: number; y: number },
  fits: (x: number, y: number) => boolean,
  only?: Uint8Array,
): { x: number; y: number } | null {
  const reach = (MAGNET_M * n) / sideM;
  const [cx, cy] = [x * n - 0.5, y * n - 0.5];
  const near: { x: number; y: number; far: number }[] = [];
  for (let row = Math.max(0, Math.ceil(cy - reach)); row <= Math.min(n - 1, cy + reach); row++) {
    for (let col = Math.max(0, Math.ceil(cx - reach)); col <= Math.min(n - 1, cx + reach); col++) {
      const far = Math.hypot(col - cx, row - cy);
      if (far <= reach && (!only || only[row * n + col])) near.push({ x: (col + 0.5) / n, y: (row + 0.5) / n, far });
    }
  }
  const spot = near.sort((a, b) => a.far - b.far).find((at) => fits(at.x, at.y));
  return spot ? { x: spot.x, y: spot.y } : null;
}

const hint = (type: PieceType): string => `jokoa.oharra.${type}`;
