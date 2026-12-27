/** Color del terreno según la lluvia que cae cada año en el municipio. Sin dependencias del navegador. */

type Rgb = readonly [number, number, number];

export interface Palette {
  /** Fondo del valle, cimas y laderas, en sRGB de 0 a 255. */
  low: Rgb;
  high: Rgb;
  slope: Rgb;
  /** Cuánto tiñe la ladera el papel, de 0 a 1. */
  cover: number;
}

/** Lluvia que se supone si el índice no la trae: la de buena parte de la vertiente cantábrica. */
const USUAL_MM = 1300;

const rgb = (hex: number): Rgb => [hex >> 16, (hex >> 8) & 255, hex & 255];

/** De la piedra caliza de Rioja Alavesa al musgo de los valles más lluviosos. En mm al año. */
const STOPS: readonly (Palette & { mm: number })[] = [
  { mm: 480, low: rgb(0xf1e9dc), high: rgb(0xdccbae), slope: rgb(0xc6a873), cover: 0.46 },
  { mm: 640, low: rgb(0xf0e8dc), high: rgb(0xdbcdb4), slope: rgb(0xc2a980), cover: 0.46 },
  { mm: 780, low: rgb(0xe8ebda), high: rgb(0xd1d6ba), slope: rgb(0x97a573), cover: 0.52 },
  { mm: 1100, low: rgb(0xe9ede1), high: rgb(0xcbd6bf), slope: rgb(0x86a47c), cover: 0.52 },
  { mm: 1400, low: rgb(0xe8ede4), high: rgb(0xc3d3c0), slope: rgb(0x78a383), cover: 0.55 },
  { mm: 1750, low: rgb(0xd9e5d2), high: rgb(0x97b892), slope: rgb(0x4f8359), cover: 0.76 },
  { mm: 2160, low: rgb(0xcfdec7), high: rgb(0x7fa579), slope: rgb(0x477650), cover: 0.8 },
];

export function paletteFor(mm = USUAL_MM): Palette {
  const at = Math.min(STOPS[STOPS.length - 1].mm, Math.max(STOPS[0].mm, mm));
  const k = Math.max(1, STOPS.findIndex((stop) => stop.mm >= at));
  const [a, b] = [STOPS[k - 1], STOPS[k]];
  const t = (at - a.mm) / (b.mm - a.mm);
  const mix = (from: Rgb, to: Rgb): Rgb => [0, 1, 2].map((i) => from[i] + (to[i] - from[i]) * t) as unknown as Rgb;
  return {
    low: mix(a.low, b.low),
    high: mix(a.high, b.high),
    slope: mix(a.slope, b.slope),
    cover: a.cover + (b.cover - a.cover) * t,
  };
}
