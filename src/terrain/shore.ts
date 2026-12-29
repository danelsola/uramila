/** Dónde hay mar y a qué hondura se dibuja. Sin dependencias del navegador. */
import type { Alpha } from '../overlays/masks.ts';
import type { HeightRaster } from './raster.ts';

/** Cota de una tesela que falta en el mar, y del fondo dibujado lejos de la orilla, en metros. */
export const SEA_BED = -5;
/** Cota dibujada del agua junto a la orilla y en el borde de la maqueta, y lo que baja cada paso mar adentro. */
const SHORE_BED = -1;
const DROP = -2;
/** La tierra se dibuja al menos a esta altura: así ninguna cara queda al ras del plano del mar. */
const DRY = 0.15;

/**
 * El relieve no sirve para saber dónde acaba el mar: donde no hubo vuelo LiDAR da 0,00 m exactos y donde
 * lo hubo mide las olas, a veces a más de 1 m. Con la capa oficial solo se añade lo que ya está a cero o
 * por debajo; sin ella hay que aceptar también esa agua medida por encima.
 */
const LEVEL = 0;
const LEVEL_UNMAPPED = 1.5;

/** Las celdas que tocan a otra por los cuatro lados. */
function eachNeighbour(cell: number, size: number, visit: (next: number) => void): void {
  const col = cell % size;
  if (col > 0) visit(cell - 1);
  if (col < size - 1) visit(cell + 1);
  if (cell >= size) visit(cell - size);
  if (cell < size * (size - 1)) visit(cell + size);
}

const onEdge = (cell: number, size: number): boolean =>
  cell < size || cell >= size * (size - 1) || cell % size === 0 || cell % size === size - 1;

/**
 * Agua unida al mar: la que está a cota 0 o menos en el borde de la maqueta o en la lámina oficial, y
 * todo lo que se alcanza desde ahí sin subir de `LEVEL`. Nunca entra donde hay casco.
 */
export function connectedWater(
  z: Float32Array,
  size: number,
  official: Uint8Array | null,
  urban: Uint8Array | null,
  mapped: boolean,
): Uint8Array {
  const level = mapped ? LEVEL : LEVEL_UNMAPPED;
  const wet = new Uint8Array(z.length);
  const queue: number[] = [];
  const visit = (cell: number, limit: number): void => {
    if (wet[cell] || urban?.[cell] || z[cell] > limit) return;
    wet[cell] = 1;
    queue.push(cell);
  };
  for (let i = 0; i < z.length; i++) if (official?.[i] || onEdge(i, size)) visit(i, LEVEL);
  for (let k = 0; k < queue.length; k++) eachNeighbour(queue[k], size, (next) => visit(next, level));
  return wet;
}

/**
 * Hunde el agua de la malla: 1 m en la orilla y cada vez más mar adentro, hasta `SEA_BED`. Es solo para
 * dibujar; el motor conserva sus propias cotas. En el borde queda a ras para que no se abra una rendija
 * entre el mar y el corte de madera.
 */
export function sinkWater(heights: Float32Array, wet: Uint8Array, size: number): void {
  const depth = new Float32Array(heights.length);
  const queue: number[] = [];
  for (let i = 0; i < heights.length; i++) {
    if (!wet[i] && heights[i] > 0) {
      heights[i] = Math.max(DRY, heights[i]);
      continue;
    }
    let shore = onEdge(i, size);
    eachNeighbour(i, size, (next) => (shore ||= !wet[next] && heights[next] > 0));
    if (!shore) continue;
    depth[i] = SHORE_BED;
    queue.push(i);
  }
  for (let k = 0; k < queue.length; k++) {
    const next = Math.max(SEA_BED, depth[queue[k]] + DROP);
    eachNeighbour(queue[k], size, (cell) => {
      if (depth[cell] !== 0 || (!wet[cell] && heights[cell] > 0)) return;
      depth[cell] = next;
      queue.push(cell);
    });
  }
  for (let i = 0; i < heights.length; i++) if (depth[i] !== 0) heights[i] = depth[i];
}

/** Lo más hondo que se dibuja el agua pegada a la orilla, y entre qué partes del paso puede quedar la línea de costa. */
const STEEP_BED = -9;
const LINE = [0.25, 0.8] as const;

/** Parte de agua alrededor de cada punto, de 0 a 1: dos pasadas de 1-2-1 en cada sentido. */
function wetShare(heights: Float32Array, size: number): Float32Array {
  let share = heights.map((metres) => (metres <= 0 ? 1 : 0));
  for (const step of [1, size, 1, size]) {
    const next = share.slice();
    for (let i = 0; i < share.length; i++) {
      const at = step === 1 ? i % size : Math.floor(i / size);
      next[i] = (share[at > 0 ? i - step : i] + 2 * share[i] + share[at < size - 1 ? i + step : i]) / 4;
    }
    share = next;
  }
  return share;
}

/**
 * Alturas para dibujar la malla con la orilla lisa. La línea de costa es donde la malla cruza el cero: con el mismo fondo
 * en todas partes iba de celda en celda, en escalera; aquí cada punto de agua junto a la orilla se hunde lo justo para que
 * el cruce caiga en el contorno suavizado. La tierra no se toca, y el juego sigue consultando las alturas de siempre.
 */
export function smoothShore(heights: Float32Array, size: number): Float32Array {
  const share = wetShare(heights, size);
  return heights.map((metres, i) => {
    if (metres > 0 || onEdge(i, size)) return metres;
    const inside = Math.max(0, share[i] - 0.5);
    let bed = 0;
    let banks = 0;
    eachNeighbour(i, size, (next) => {
      if (heights[next] <= 0) return;
      const outside = Math.max(0, 0.5 - share[next]);
      const line = Math.min(LINE[1], Math.max(LINE[0], inside / Math.max(1e-6, inside + outside)));
      bed -= (heights[next] * line) / (1 - line);
      banks++;
    });
    return banks === 0 ? metres : Math.max(STEEP_BED, Math.min(metres, bed / banks));
  });
}

/** Opacidad a partir de la que un píxel de la lámina oficial es agua. */
const OPAQUE = 128;
/** Alrededor de un hueco, altura hasta la que se da por agua y parte del contorno que debe cumplirlo. */
const CALM = 1.5;
const MOSTLY = 0.9;

/**
 * Rellena bajo el mar los huecos del relieve que son mar: los que cubre la lámina oficial y, en la costa,
 * los que están rodeados de agua. Devuelve cuántos píxeles siguen sin dato: esos son tierra que falta.
 */
export function fillVoids(raster: HeightRaster, official: readonly (Alpha | null)[], coastal: boolean): number {
  const { data, width, height, crop } = raster;
  const sheets = official.filter((sheet) => sheet !== null);
  const isSea = (i: number): boolean => {
    const u = ((i % width) + 0.5 - crop.left) / (crop.right - crop.left);
    const v = (Math.floor(i / width) + 0.5 - crop.top) / (crop.bottom - crop.top);
    const at = (share: number, size: number): number => Math.min(size - 1, Math.max(0, Math.floor(share * size)));
    return sheets.some(({ w, h, alpha }) => alpha[at(v, h) * w + at(u, w)] >= OPAQUE);
  };

  const holes: number[] = [];
  for (let i = 0; i < data.length; i++) {
    if (!Number.isNaN(data[i])) continue;
    if (isSea(i)) data[i] = SEA_BED;
    else holes.push(i);
  }
  if (holes.length === 0 || !coastal) return holes.length;

  let left = 0;
  const seen = new Uint8Array(data.length);
  for (const start of holes) {
    if (seen[start]) continue;
    seen[start] = 1;
    const hole = [start];
    let rim = 0;
    let calm = 0;
    const visit = (i: number): void => {
      if (seen[i]) return;
      if (Number.isNaN(data[i])) {
        seen[i] = 1;
        hole.push(i);
        return;
      }
      rim++;
      if (data[i] <= CALM) calm++;
    };
    for (let k = 0; k < hole.length; k++) {
      const col = hole[k] % width;
      if (col > 0) visit(hole[k] - 1);
      if (col < width - 1) visit(hole[k] + 1);
      if (hole[k] >= width) visit(hole[k] - width);
      if (hole[k] < width * (height - 1)) visit(hole[k] + width);
    }
    if (rim > 0 && calm >= rim * MOSTLY) for (const i of hole) data[i] = SEA_BED;
    else left += hole.length;
  }
  return left;
}
