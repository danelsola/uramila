import { MAX_DAMS, MAX_PIECES, type PieceType } from '../sim/config.ts';
import { downhill, type Ground } from '../sim/orient.ts';
import { snapToStream, type Snapped } from '../sim/snap.ts';
import { footprint, storeCells, type Land, type Piece } from '../sim/pieces.ts';

const MIN_GAP_M = 45;

export interface Board extends Ground, Land {
  /** Cotas del DEM sin corregir el lecho. */
  cells: Float32Array;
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

/** Parte de un bosque que puede quedar entre casas, donde ni crece ni absorbe nada. Con más, no cabe. */
const BUILT_SHARE = 0.5;

const cellAt = (n: number, x: number, y: number): number =>
  Math.min(n - 1, Math.floor(y * n)) * n + Math.min(n - 1, Math.floor(x * n));

/** Dónde queda la pieza al soltarla en un punto, con el imán hacia el cauce. */
export function settle(board: Board, type: PieceType, x: number, y: number): Snapped {
  const spot = snapToStream(board, board.streams, type, x, y, (cell) => {
    const height = board.cells[cell];
    return height >= DAM_MIN_M && (type !== 'presa' || (height <= board.damMax && !board.urban[cell]));
  });
  // El imán arrima el bosque a la orilla, pero no lo sube a una casa si ya estaba en sitio libre.
  const { n, urban } = board;
  const ontoHouse = type === 'basoa' && urban[cellAt(n, spot.x, spot.y)] && !urban[cellAt(n, x, y)];
  return ontoHouse ? { ...spot, x, y } : spot;
}

/** ¿Caería el bosque encima de las casas? Mira dónde se planta y cuántas hay a su alrededor. */
function onHouses(board: Board, piece: Piece): boolean {
  if (board.urban[cellAt(board.n, piece.x, piece.y)]) return true;
  const cells = footprint(piece, board);
  return cells.reduce((sum, cell) => sum + board.urban[cell], 0) > cells.length * BUILT_SHARE;
}

/** Aviso al pedir otra presa de madera con la única de la partida ya puesta. */
export const ONE_DAM = 'jokoa.oharra.presaBakarra';
/** ¿Se ha gastado ya este tipo de pieza? Solo la presa de madera tiene tope propio; las demás, el total. */
export const isSpent = (type: PieceType, placed: readonly Pick<Piece, 'type'>[]): boolean =>
  type === 'presa' && placed.filter((piece) => piece.type === 'presa').length >= MAX_DAMS;
/** Por qué no se puede poner otra pieza de este tipo, sea donde sea (clave de texto), o null si se puede. */
export const whyNoMore = (type: PieceType, placed: readonly Pick<Piece, 'type'>[]): string | null =>
  placed.length >= MAX_PIECES ? 'jokoa.oharra.beteta' : isSpent(type, placed) ? ONE_DAM : null;

/** Aviso del suelo permeable fuera del casco: ahí la pieza se ve apagada, no en rojo. */
export const OFF_TOWN = 'jokoa.oharra.hirigunea';
/** Aviso del bosque sobre las casas. */
export const ON_HOUSES = 'jokoa.oharra.etxeak';
/** Aviso de la presa de madera lejos de un cauce, o donde no cabe. */
export const OFF_STREAM = 'jokoa.oharra.presa';
/** Los que salen en cuanto la pieza pasa por ahí, sin esperar a que se intente poner. */
export const AT_ONCE: readonly string[] = [OFF_TOWN, ON_HOUSES, OFF_STREAM];

/** Motivo por el que la pieza no cabe ahí (clave de texto), o null si se puede colocar. */
export function whyInvalid(board: Board, piece: Piece, placed: readonly Piece[]): string | null {
  const { n, sideM } = board;
  const { x, y, type } = piece;
  const cell = cellAt(n, x, y);
  if (isSpent(type, placed)) return ONE_DAM;
  if (type === 'lurzorua' && board.soil && !board.soil[cell]) return OFF_TOWN;
  const edge = 0.012;
  if (x < edge || y < edge || x > 1 - edge || y > 1 - edge) return hint(type);

  const height = board.cells[cell];
  if (height <= 0) return hint(type);
  if (type === 'basoa' && onHouses(board, piece)) return ON_HOUSES;
  if (type === 'presa') {
    if (height < DAM_MIN_M || height > board.damMax) return OFF_STREAM;
    if (footprint(piece, board).some((spot) => board.urban[spot])) return OFF_STREAM;
    // En una ladera sin cauce cerca no haría nada.
    if (settle(board, type, x, y).dry) return OFF_STREAM;
  }
  if (type === 'lurzorua') {
    // Sin una sola calle ni edificio debajo no absorbería nada.
    if (storeCells(piece, board, board).length === 0) return OFF_TOWN;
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
