import { orient } from '../sim/orient.ts';
import { settle, whyInvalid, type Board } from './rules.ts';

/** Lo que se difumina la luz a cada lado del cauce, en metros. */
const GLOW_M = 90;

/**
 * Cauce donde cabe la presa de madera, para iluminarlo: 255 en el eje y menos hacia los lados, celda a celda. Se
 * pregunta a las mismas reglas que al colocarla, así que nunca promete un sitio en el que después no se pueda.
 */
export function damBed(board: Board): Uint8Array {
  const { n, sideM, streams } = board;
  const glow = new Uint8Array(n * n);
  const reach = (GLOW_M * n) / sideM;
  for (let cell = 0; cell < streams.length; cell++) {
    if (!streams[cell]) continue;
    const col = cell % n;
    const row = (cell - col) / n;
    const { x, y, dry } = settle(board, 'presa', (col + 0.5) / n, (row + 0.5) / n);
    if (dry || Math.hypot(x * n - 0.5 - col, y * n - 0.5 - row) > 1.5) continue;
    if (whyInvalid(board, { type: 'presa', x, y, ...orient(board, 'presa', x, y) }, [])) continue;
    for (let r = Math.max(0, Math.ceil(row - reach)); r <= Math.min(n - 1, row + reach); r++) {
      for (let c = Math.max(0, Math.ceil(col - reach)); c <= Math.min(n - 1, col + reach); c++) {
        const far = Math.hypot(c - col, r - row) / reach;
        if (far < 1) glow[r * n + c] = Math.max(glow[r * n + c], Math.round(255 * (1 - far)));
      }
    }
  }
  return glow;
}
