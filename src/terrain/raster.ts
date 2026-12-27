import type { Bbox } from '../town/frame.ts';

const HALF_WORLD = 20037508.342789244;
export const TILE_PX = 512;
/** Píxeles extra alrededor del recorte, para poder promediar en los bordes. */
const MARGIN = 8;

/** Alturas en metros de una ventana del mosaico; NaN donde no hay dato. La fila 0 es el norte. */
export interface HeightRaster {
  data: Float32Array;
  width: number;
  height: number;
  /** Límites exactos del BBOX dentro de la ventana, en píxeles con decimales. */
  crop: { left: number; top: number; right: number; bottom: number };
}

/** Teselas y ventana de píxeles que cubren un BBOX en un zoom. */
export function planTiles(bbox: Bbox, z: number) {
  const pxPerMetre = (2 ** z * TILE_PX) / (2 * HALF_WORLD);
  const left = (bbox.minX + HALF_WORLD) * pxPerMetre;
  const right = (bbox.maxX + HALF_WORLD) * pxPerMetre;
  const top = (HALF_WORLD - bbox.maxY) * pxPerMetre;
  const bottom = (HALF_WORLD - bbox.minY) * pxPerMetre;
  const originX = Math.floor(left) - MARGIN;
  const originY = Math.floor(top) - MARGIN;

  const width = Math.ceil(right) + MARGIN - originX;
  const height = Math.ceil(bottom) + MARGIN - originY;

  // Cubren la ventana entera, margen incluido: si no, el promedio del borde leería píxeles vacíos.
  const tiles: { x: number; y: number; atX: number; atY: number }[] = [];
  for (let y = Math.floor(originY / TILE_PX); y * TILE_PX < originY + height; y++) {
    for (let x = Math.floor(originX / TILE_PX); x * TILE_PX < originX + width; x++) {
      tiles.push({ x, y, atX: x * TILE_PX - originX, atY: y * TILE_PX - originY });
    }
  }
  return {
    tiles,
    width,
    height,
    crop: { left: left - originX, top: top - originY, right: right - originX, bottom: bottom - originY },
  };
}

/** Por debajo de esto no es una altura, sino la marca de «sin dato» del formato. */
const NO_DATA = -500;

/** Decodifica alturas en formato Terrarium. Los píxeles transparentes y los de «sin dato» quedan en NaN. */
export function decodeHeights(rgba: Uint8ClampedArray | Uint8Array): Float32Array {
  const data = new Float32Array(rgba.length / 4);
  for (let i = 0, p = 0; i < data.length; i++, p += 4) {
    const metres = rgba[p] * 256 + rgba[p + 1] + rgba[p + 2] / 256 - 32768;
    data[i] = rgba[p + 3] === 0 || metres < NO_DATA ? NaN : metres;
  }
  return data;
}

/** Rejilla de n x n vértices, de borde a borde del recorte: la usa la malla del relieve. */
export function resample(raster: HeightRaster, n: number): Float32Array {
  return sampleGrid(raster, n, 1 / (n - 1), 0);
}

/** Rejilla de n x n celdas, muestreadas en su centro: la usa el motor de agua. */
export function resampleCells(raster: HeightRaster, n: number): Float32Array {
  return sampleGrid(raster, n, 1 / n, 0.5);
}

/**
 * Remuestrea el recorte. Cada punto promedia su celda,
 * lo que evita el grano que dejaría leer píxeles sueltos. Si buena parte de la celda está
 * bajo cota 0, manda el agua: promediarla con los muelles cortaría la ría a trozos.
 */
function sampleGrid(
  raster: HeightRaster,
  n: number,
  step: number,
  first: number,
): Float32Array {
  const { data, width, height, crop } = raster;
  const stepX = (crop.right - crop.left) * step;
  const stepY = (crop.bottom - crop.top) * step;
  const samples = Math.max(1, Math.round(stepX));
  const offsets = Array.from({ length: samples }, (_, i) => (i + 0.5) / samples - 0.5);
  const clamp = (v: number, max: number): number => Math.min(max, Math.max(0, v));

  const bilinear = (px: number, py: number): number => {
    // El valor de cada píxel corresponde a su centro.
    const x = clamp(px - 0.5, width - 1.001);
    const y = clamp(py - 0.5, height - 1.001);
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const i = iy * width + ix;
    return (
      (data[i] * (1 - fx) + data[i + 1] * fx) * (1 - fy) +
      (data[i + width] * (1 - fx) + data[i + width + 1] * fx) * fy
    );
  };

  const grid = new Float32Array(n * n);
  for (let row = 0; row < n; row++) {
    for (let col = 0; col < n; col++) {
      let sum = 0;
      let wetSum = 0;
      let wet = 0;
      for (const dy of offsets) {
        for (const dx of offsets) {
          const h = bilinear(crop.left + (col + first + dx) * stepX, crop.top + (row + first + dy) * stepY);
          sum += h;
          if (h < 0) {
            wetSum += h;
            wet++;
          }
        }
      }
      const total = samples * samples;
      grid[row * n + col] = wet > total * 0.35 ? wetSum / wet : sum / total;
    }
  }
  return grid;
}

/**
 * Quita el ruido del oleaje: islotes sueltos que no llegan a 1 m sobre el mar.
 * Las rocas y muelles reales superan esa altura o están unidos a tierra.
 */
export function removeSeaNoise(grid: Float32Array, n: number): void {
  const seen = new Uint8Array(grid.length);
  for (let start = 0; start < grid.length; start++) {
    if (seen[start] || grid[start] <= 0) continue;
    const island = [start];
    let peak = 0;
    seen[start] = 1;
    for (let i = 0; i < island.length; i++) {
      const cell = island[i];
      const col = cell % n;
      peak = Math.max(peak, grid[cell]);
      const neighbours = [
        col > 0 ? cell - 1 : -1,
        col < n - 1 ? cell + 1 : -1,
        cell - n,
        cell + n,
      ];
      for (const next of neighbours) {
        if (next < 0 || next >= grid.length || seen[next] || grid[next] <= 0) continue;
        seen[next] = 1;
        island.push(next);
      }
    }
    if (peak < 1) for (const cell of island) grid[cell] = -0.4;
  }
}
