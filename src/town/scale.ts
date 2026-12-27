import type { Relief } from '../terrain/relief.ts';

/** Exageración vertical validada en Ondarroa. */
const EXAGGERATION = 1.6;
/** Desnivel dibujado que se busca, en unidades de escena, y límites de la exageración. */
const TALLEST = 1.9;
const FLATTEST = 0.45;
const LIMITS = { min: 1.1, max: 3 };

export interface Scale {
  /** Lado en metros. */
  sideM: number;
  /** Unidades de escena por metro de altura, con la exageración incluida. */
  yPerMetre: number;
  exaggeration: number;
}

/** Las sierras altas se dibujan algo más bajas y las llanadas, algo más altas, para que todas se lean bien. */
export function scaleOf({ low, high }: Relief, sideM: number, modelSize: number): Scale {
  const drawn = ((high - low) * EXAGGERATION * modelSize) / sideM;
  const wanted = Math.min(TALLEST, Math.max(FLATTEST, drawn));
  const exaggeration = Math.min(LIMITS.max, Math.max(LIMITS.min, (EXAGGERATION * wanted) / Math.max(drawn, 1e-3)));
  return { sideM, exaggeration, yPerMetre: (modelSize / sideM) * exaggeration };
}

/** Punto de vista de Ondarroa: desde el mar, mirando valle arriba. En grados, del norte hacia el este. */
export const HOME_AZIMUTH = 42;

/**
 * De las cuatro esquinas, la que mejor deja ver el fondo del valle, que es donde están el río y el
 * pueblo. `tilt` es la altura de la cámara sobre el horizonte, en radianes.
 */
export function bestAzimuth({ cells, low, high }: Relief, n: number, { sideM, exaggeration }: Scale, tilt: number): number {
  const sorted = cells.slice().sort();
  const floor = sorted[Math.floor(sorted.length * 0.3)];
  const rise = ((sideM / n) * Math.tan(tilt)) / exaggeration;
  let best = HOME_AZIMUTH;
  let most = -Infinity;
  for (const azimuth of [42, 138, 222, 318]) {
    const angle = (azimuth * Math.PI) / 180;
    const dx = Math.sin(angle);
    const dy = -Math.cos(angle);
    let seen = 0;
    let total = 0;
    let near = 0;
    let nearCells = 0;
    for (let row = 2; row < n; row += 4) {
      for (let col = 2; col < n; col += 4) {
        const z = cells[row * n + col];
        if ((col / n - 0.5) * dx + (row / n - 0.5) * dy > 0.2) {
          near += z;
          nearCells++;
        }
        if (z > floor) continue;
        total++;
        let clear = true;
        for (let k = 2; clear; k += 2) {
          const c = Math.round(col + dx * k);
          const r = Math.round(row + dy * k);
          if (c < 0 || r < 0 || c >= n || r >= n || z + rise * k > high) break;
          if (cells[r * n + c] > z + rise * k) clear = false;
        }
        if (clear) seen++;
      }
    }
    // A igual visión, mejor con el lado bajo delante.
    const score = seen / Math.max(1, total) - (0.5 * (near / Math.max(1, nearCells) - low)) / Math.max(1, high - low);
    if (score > most) [most, best] = [score, azimuth];
  }
  return best;
}
