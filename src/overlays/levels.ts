import { URA_LEVELS, URA_RIVER } from '../config/app';

/** Distancia de color, ya sin el brillo, hasta la que un píxel es de un nivel sin duda. */
const SURE = 0.16;
/** Píxeles que avanza el relleno bajo contornos y cauces: algo más que el ancho de su trazo. */
const FILL_PX = 4;

/** Color sin su brillo: los bordes de cada zona son el mismo tono, oscurecido. */
function tone(r: number, g: number, b: number): [number, number, number] {
  const top = Math.max(r, g, b, 1);
  return [r / top, g / top, b / top];
}

const parse = (hex: string): [number, number, number] =>
  tone(...([1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number]));

/**
 * Separa la imagen oficial en sus niveles: 1 (T=10), 2 (T=100), 3 (T=500) y 0 (ninguno). Los
 * contornos y los cauces dibujados encima toman el nivel de la zona que tapan, para no dejar huecos.
 */
export function classifyLevels(data: Uint8ClampedArray, w: number, h: number): Uint8Array {
  const tones = [...URA_LEVELS, URA_RIVER].map(parse);
  const levels = new Uint8Array(w * h);
  let doubtful: number[] = [];
  for (let i = 0; i < levels.length; i++) {
    const at = i * 4;
    if (data[at + 3] < 128) continue;
    const [r, g, b] = tone(data[at], data[at + 1], data[at + 2]);
    let best = 0;
    let nearest = Infinity;
    tones.forEach(([tr, tg, tb], k) => {
      const far = Math.hypot(r - tr, g - tg, b - tb);
      if (far < nearest) [nearest, best] = [far, k];
    });
    if (nearest < SURE && best < URA_LEVELS.length) levels[i] = best + 1;
    else doubtful.push(i);
  }
  for (let pass = 0; pass < FILL_PX && doubtful.length > 0; pass++) {
    const found: [number, number][] = [];
    doubtful = doubtful.filter((i) => {
      const votes = [0, 0, 0, 0];
      const x = i % w;
      const y = (i - x) / w;
      for (let v = Math.max(0, y - 1); v <= Math.min(h - 1, y + 1); v++) {
        for (let u = Math.max(0, x - 1); u <= Math.min(w - 1, x + 1); u++) votes[levels[v * w + u]]++;
      }
      const most = Math.max(votes[1], votes[2], votes[3]);
      if (most === 0) return true;
      found.push([i, votes.indexOf(most, 1)]);
      return false;
    });
    for (const [i, level] of found) levels[i] = level;
  }
  return levels;
}

/** Metros cuadrados de zona inundable dentro del casco en cada escalón (T=10, T=100 y T=500), con los anteriores sumados. */
export type UraAreas = readonly [number, number, number];

/** Cuenta los niveles dentro de `town`, la máscara cuadrada de `townArea`. */
export function areasOf(levels: Uint8Array, w: number, h: number, town: Uint8Array, sideM: number): UraAreas {
  const n = Math.sqrt(town.length);
  const count = [0, 0, 0, 0];
  for (let y = 0; y < h; y++) {
    const row = Math.floor((y * n) / h) * n;
    for (let x = 0; x < w; x++) if (town[row + Math.floor((x * n) / w)]) count[levels[y * w + x]]++;
  }
  const pixel = (sideM * sideM) / (w * h);
  return [count[1], count[1] + count[2], count[1] + count[2] + count[3]].map((k) => k * pixel) as unknown as UraAreas;
}

/** Con menos que esto la zona inundable no se distingue: unos 10 x 10 píxeles de la imagen. */
const VISIBLE_M2 = 1400;

/** ¿Se queda el casco sin zonas inundables oficiales en un escalón, de 1 a 3? */
export const isBlank = (areas: UraAreas, steps: number): boolean => steps > 0 && areas[steps - 1] < VISIBLE_M2;

/** Los tres niveles como máscaras limpias, una por canal (rojo T=10, verde T=100 y azul T=500), y el nivel de cada píxel. */
export function separateLevels(image: HTMLImageElement): { masks: HTMLCanvasElement; levels: Uint8Array } | null {
  const { naturalWidth: w, naturalHeight: h } = image;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(image, 0, 0);
  const pixels = ctx.getImageData(0, 0, w, h);
  const levels = classifyLevels(pixels.data, w, h);
  levels.forEach((level, i) => {
    for (let k = 0; k < 3; k++) pixels.data[i * 4 + k] = level === k + 1 ? 255 : 0;
    pixels.data[i * 4 + 3] = 255;
  });
  ctx.putImageData(pixels, 0, 0);
  return { masks: canvas, levels };
}
