import {
  BASE_DRAG,
  GROUND_CAPACITY,
  PAVED,
  SOIL_INFILTRATION,
  URBAN_INFILTRATION,
  WALL_CHANNEL_DRAG,
  pieceSpec,
  type PieceType,
} from './config.ts';

export interface Piece {
  type: PieceType;
  /** Centro en fracción del lado de la maqueta: x hacia el este, y hacia el sur. */
  x: number;
  y: number;
  /** Ángulo del eje largo, en radianes, en el plano x-y. */
  angle: number;
  /** Lado del cauce respecto al eje largo: +1 o -1. Solo lo usa el muro. */
  side: number;
}

/** Rejilla del motor: celdas por lado y lado en metros. */
export interface Grid {
  n: number;
  sideM: number;
  /** Fuera de Ondarroa, las piezas alcanzan más (`WIDE_PIECES`). */
  wide: boolean;
}

/** Celdas que ocupa una pieza en la rejilla. */
export function footprint(piece: Piece, { n, sideM, wide }: Grid): number[] {
  const spec = pieceSpec(piece.type, wide);
  const cx = piece.x * n - 0.5;
  const cy = piece.y * n - 0.5;
  const cells: number[] = [];
  let reach: number;
  let inside: (dx: number, dy: number) => boolean;

  if (spec.radius !== undefined) {
    const r = (spec.radius * n) / sideM;
    reach = Math.ceil(r);
    inside = (dx, dy) => dx * dx + dy * dy <= r * r;
  } else {
    const [length, width] = spec.cells![n];
    const cos = Math.cos(piece.angle);
    const sin = Math.sin(piece.angle);
    // En diagonal la banda se ensancha lo justo para que el agua no se cuele entre celdas.
    const half = Math.max(width / 2, 0.5 * (Math.abs(cos) + Math.abs(sin)));
    reach = Math.ceil(length / 2 + 1);
    inside = (dx, dy) =>
      Math.abs(dx * cos + dy * sin) <= length / 2 && Math.abs(-dx * sin + dy * cos) <= half - 1e-6;
  }

  for (let row = Math.round(cy) - reach; row <= Math.round(cy) + reach; row++) {
    for (let col = Math.round(cx) - reach; col <= Math.round(cx) + reach; col++) {
      if (row < 0 || col < 0 || row >= n || col >= n) continue;
      if (inside(col - cx, row - cy)) cells.push(row * n + col);
    }
  }
  return cells;
}

/** Banda de `width` celdas junto a un muro o una presa: en el lado del cauce o, con `away`, en el contrario. */
function sideBand(piece: Piece, grid: Grid, away = false, width = 2): number[] {
  const { n } = grid;
  const side = away ? -piece.side : piece.side;
  const nx = -Math.sin(piece.angle) * side;
  const ny = Math.cos(piece.angle) * side;
  const own = new Set(footprint(piece, grid));
  const cells = new Set<number>();
  for (let step = 1; step <= width; step++) {
    const shifted = { ...piece, x: piece.x + (nx * step) / n, y: piece.y + (ny * step) / n };
    for (const cell of footprint(shifted, grid)) if (!own.has(cell)) cells.add(cell);
  }
  return [...cells];
}

export const wallSides = (piece: Piece, grid: Grid): { wet: number[]; dry: number[] } => ({
  wet: sideBand(piece, grid),
  dry: sideBand(piece, grid, true),
});

/** Ancho del remanso a cada lado de la presa, en metros: así retiene parecido en PC y en móvil. */
const POOL_M = 40;
const poolCells = ({ n, sideM, wide }: Grid): number => (wide ? Math.max(2, Math.round((POOL_M * n) / sideM)) : 2);

/** Lo que hay en cada celda y limita a las piezas naturales: el lecho, las casas y lo pavimentado. */
export type Land = Pick<Soil, 'channel' | 'urban' | 'paved'>;

/** Fuera de Ondarroa, el suelo permeable solo actúa en lo sellado. Si falló la capa y no hay nada sellado, en todas partes. */
const onlySealed = ({ paved }: Land, { wide }: Grid): boolean => wide && paved.includes(1);

/** Celdas donde actúa el suelo permeable, para dibujarlo solo ahí; null si no tiene ese límite. */
export const sealedCells = (land: Land, grid: Grid): Uint8Array | null =>
  onlySealed(land, grid) ? land.paved.map((is, cell) => (is && !land.channel[cell] ? 1 : 0)) : null;

/**
 * Celdas donde una pieza natural guarda agua. El bosque y el suelo, en las suyas, fuera del lecho; el bosque,
 * además, solo donde no hay casas, que es donde crecen sus árboles, y el suelo, fuera de Ondarroa, solo en
 * edificios y calles: en un prado no hay asfalto que quitar. La presa, en el remanso que se forma junto a ella,
 * también dentro del cauce. El muro no guarda nada.
 */
export function storeCells(piece: Piece, land: Land, grid: Grid): number[] {
  if (piece.type === 'horma') return [];
  if (piece.type === 'presa') {
    const width = poolCells(grid);
    return [...sideBand(piece, grid, false, width), ...sideBand(piece, grid, true, width)];
  }
  const { channel, urban, paved } = land;
  const cells = footprint(piece, grid).filter((cell) => !channel[cell]);
  if (piece.type === 'basoa') return cells.filter((cell) => !urban[cell]);
  return onlySealed(land, grid) ? cells.filter((cell) => paved[cell]) : cells;
}

/** Suelo de partida de cada celda. */
export interface Soil {
  urban: Uint8Array;
  /** Edificios y calles. */
  paved: Uint8Array;
  /** Casco en ladera y lejos de los ríos que entran en el encuadre: ahí las manzanas frenan el agua. */
  rough: Uint8Array;
  channel: Uint8Array;
}

export interface PieceFields {
  zPiece: Float32Array;
  drag: Float32Array;
  /** m/s */
  infilRate: Float32Array;
  /** m */
  infilCap: Float32Array;
}

/**
 * Coeficientes por celda. El bosque y el suelo permeable ocupan las orillas, no el lecho: en las
 * celdas de `channel` (cauce y ría) no actúan, para que no hagan de tapón dentro del río. Con `burst`
 * (lluvia corta e intensa), lo pavimentado no absorbe y frena el paso del agua.
 */
export function buildFields(
  pieces: readonly Piece[],
  soil: Soil,
  grid: Grid,
  burst: boolean,
): PieceFields {
  const { urban, paved, rough } = soil;
  const size = grid.n ** 2;
  const zPiece = new Float32Array(size);
  const drag = new Float32Array(size).fill(BASE_DRAG);
  const infilRate = new Float32Array(size);
  const infilCap = new Float32Array(size).fill(GROUND_CAPACITY);
  for (let i = 0; i < size; i++) {
    const sealed = burst && paved[i] === 1;
    infilRate[i] = (sealed ? PAVED.infiltration : urban[i] ? URBAN_INFILTRATION : SOIL_INFILTRATION) / 3.6e6;
    if (burst && rough[i]) drag[i] = PAVED.drag;
  }
  for (const piece of pieces) {
    if (piece.type === 'horma') {
      for (const cell of sideBand(piece, grid)) drag[cell] = Math.min(drag[cell], WALL_CHANNEL_DRAG);
    }
  }
  for (const piece of pieces) {
    const spec = pieceSpec(piece.type, grid.wide);
    for (const cell of storeCells(piece, soil, grid)) {
      if (spec.raise === 0) drag[cell] = Math.max(drag[cell], spec.drag);
      infilRate[cell] = Math.max(infilRate[cell], spec.infiltration / 3.6e6);
      infilCap[cell] = spec.capacity;
    }
  }
  // La obra va al final: sobre la cresta de una presa o de un muro no se guarda agua.
  for (const piece of pieces) {
    const spec = pieceSpec(piece.type, grid.wide);
    if (spec.raise === 0) continue;
    for (const cell of footprint(piece, grid)) {
      zPiece[cell] = Math.max(zPiece[cell], spec.raise);
      drag[cell] = spec.drag;
      infilRate[cell] = 0;
      infilCap[cell] = 0;
    }
  }
  return { zPiece, drag, infilRate, infilCap };
}
