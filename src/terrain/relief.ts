import type { Alpha } from '../overlays/masks.ts';
import { carveWater } from '../sim/harbour.ts';
import { removeSeaNoise, resample, resampleCells, type HeightRaster } from './raster.ts';
import { connectedWater, sinkWater } from './shore.ts';

/** Lo que hace falta para rebajar el relieve donde hay agua: en celdas y en vértices. */
export interface Shoreline {
  /** Rías y puertos de ría. */
  water: Uint8Array | null;
  /** Mar abierto y puertos de costa; null si la capa no ha llegado. */
  sea: Uint8Array | null;
  urban: Uint8Array | null;
}
export interface Shores {
  cells: Shoreline;
  vertices: Shoreline;
  /** Las dos láminas oficiales, tal como llegan: dicen si un hueco del relieve es mar. */
  sheets: (Alpha | null)[];
}

export interface Relief {
  /**
   * Alturas en los vértices de la malla y en las celdas del motor, en metros sobre `datum`. En el agua
   * no coinciden: la malla se hunde más, para que se vea limpia, y el motor conserva su fondo.
   */
  heights: Float32Array;
  cells: Float32Array;
  /**
   * Cota real del cero de la maqueta. En la costa es el nivel del mar. En el interior queda bajo el
   * fondo del valle: así nada baja de cero y ninguna regla del mar llega a aplicarse.
   */
  datum: number;
  coastal: boolean;
  /** Alturas mínima y máxima, sobre `datum`. */
  low: number;
  high: number;
}

/** Metros de suelo que quedan bajo el punto más bajo de una maqueta de interior. */
const FLOOR_M = 2;

const lowest = (values: Float32Array): number => values.reduce((a, b) => Math.min(a, b), Infinity);

/** Rebaja la ría, los puertos y el mar de una rejilla. Devuelve qué puntos son agua unida al mar. */
function openWater(z: Float32Array, size: number, { water, sea, urban }: Shoreline): Uint8Array {
  removeSeaNoise(z, size);
  carveWater(z, water, urban);
  carveWater(z, sea, urban);
  const official = water && sea ? water.map((is, i) => is | sea[i]) : (sea ?? water);
  const wet = connectedWater(z, size, official, urban, sea !== null);
  carveWater(z, wet, urban);
  return wet;
}

/** Remuestrea el relieve y lo ajusta a la costa o al interior. */
export function shapeRelief(raster: HeightRaster, n: number, shores: Shores, coastal: boolean): Relief {
  const heights = resample(raster, n + 1);
  const cells = resampleCells(raster, n);
  let datum = 0;
  if (coastal) {
    openWater(cells, n, shores.cells);
    sinkWater(heights, openWater(heights, n + 1, shores.vertices), n + 1);
  } else {
    datum = Math.floor(Math.min(lowest(heights), lowest(cells))) - FLOOR_M;
    for (const grid of [heights, cells]) for (let i = 0; i < grid.length; i++) grid[i] -= datum;
  }
  return {
    heights,
    cells,
    datum,
    coastal,
    low: lowest(heights),
    high: heights.reduce((a, b) => Math.max(a, b), 0),
  };
}

/** Parte de las celdas de borde que debe ser mar, o del encuadre que debe ser ría, para tratarlo como costa. */
const SEA_EDGE = 0.02;
const ESTUARY = 0.005;

/** ¿Hay mar o ría en el encuadre? Solo se mira cuando la localidad viene de la ubicación del jugador. */
export function looksCoastal(raster: HeightRaster, n: number, { water, sea }: Shoreline): boolean {
  const cells = resampleCells(raster, n);
  let wet = 0;
  for (let k = 0; k < n; k++) {
    for (const cell of [k, n * (n - 1) + k, k * n, k * n + n - 1]) if (cells[cell] <= 0.5) wet++;
  }
  const covered = [water, sea].some((mask) => mask && mask.reduce((sum, is) => sum + is, 0) >= ESTUARY * mask.length);
  return wet >= SEA_EDGE * 4 * n || covered;
}
