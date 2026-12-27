/** Edificio esquemático encajado en la huella urbana. Medidas en píxeles de la imagen. */
export interface Block {
  x: number;
  y: number;
  /** Mitad del largo y del fondo. */
  halfLength: number;
  halfDepth: number;
  /** Ángulo del lado largo, en radianes. */
  angle: number;
  /** Parte construida del entorno, entre 0 y 1. */
  density: number;
}

/** Tamaños que se prueban, del bloque de pisos a la casa suelta (largo x fondo). */
const SIZES: readonly [number, number][] = [
  [10, 5],
  [7, 4.5],
  [5, 4],
  [4, 3],
  [2.8, 2.6],
];
const ANGLES = 18;
const STEP = 2;
/** Separación entre edificios. */
const GAP = 0.8;

/**
 * Llena la huella urbana oficial de prismas que caben enteros en ella. Como la huella ya deja libres
 * las calles, ningún edificio las pisa. No usa azar: el pueblo sale igual en cada visita.
 */
export function packBlocks(footprint: Uint8Array, size: number): Block[] {
  const free = footprint.slice();
  const isFree = (x: number, y: number): boolean => {
    const col = Math.floor(x);
    const row = Math.floor(y);
    return col >= 0 && row >= 0 && col < size && row < size && free[row * size + col] === 1;
  };
  /** Recorre el rectángulo a pasos de menos de un píxel; para en cuanto `visit` devuelve false. */
  const covers = (
    x: number,
    y: number,
    halfLength: number,
    halfDepth: number,
    angle: number,
    visit: (px: number, py: number) => boolean,
  ): boolean => {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const across = Math.ceil(halfLength * 2.4);
    const along = Math.ceil(halfDepth * 2.4);
    for (let i = 0; i <= across; i++) {
      const u = (i / across) * 2 * halfLength - halfLength;
      for (let j = 0; j <= along; j++) {
        const v = (j / along) * 2 * halfDepth - halfDepth;
        if (!visit(x + u * cos - v * sin, y + u * sin + v * cos)) return false;
      }
    }
    return true;
  };

  // Tabla de sumas, para conocer la densidad de cualquier recuadro al momento.
  const w = size + 1;
  const sums = new Uint32Array(w * w);
  for (let row = 0; row < size; row++) {
    for (let col = 0, line = 0; col < size; col++) {
      line += footprint[row * size + col];
      sums[(row + 1) * w + col + 1] = sums[row * w + col + 1] + line;
    }
  }
  const density = (x: number, y: number): number => {
    const reach = 18;
    const [a, b] = [x, y].map((v) => Math.max(0, Math.floor(v) - reach));
    const [c, d] = [x, y].map((v) => Math.min(size, Math.floor(v) + reach));
    return (sums[d * w + c] - sums[b * w + c] - sums[d * w + a] + sums[b * w + a]) / ((c - a) * (d - b));
  };

  const spots: [number, number][] = [];
  for (let row = 0; row < size; row += STEP) {
    for (let col = 0; col < size; col += STEP) {
      if (footprint[row * size + col]) spots.push([col + 0.5, row + 0.5]);
    }
  }
  const blocks: Block[] = [];
  for (const [length, depth] of SIZES) {
    const halfLength = length / 2;
    const halfDepth = depth / 2;
    for (const [x, y] of spots) {
      if (!isFree(x, y)) continue;
      for (let k = 0; k < ANGLES; k++) {
        const angle = (k * Math.PI) / ANGLES;
        if (!covers(x, y, halfLength, halfDepth, angle, isFree)) continue;
        blocks.push({ x, y, halfLength, halfDepth, angle, density: density(x, y) });
        covers(x, y, halfLength + GAP, halfDepth + GAP, angle, (px, py) => {
          const col = Math.floor(px);
          const row = Math.floor(py);
          if (col >= 0 && row >= 0 && col < size && row < size) free[row * size + col] = 0;
          return true;
        });
        break;
      }
    }
  }
  return blocks;
}
