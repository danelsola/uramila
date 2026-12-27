/** Opacidad de una imagen, píxel a píxel. */
export interface Alpha {
  w: number;
  h: number;
  alpha: Uint8Array;
}

/**
 * Reduce una capa a la rejilla del motor: 1 donde el alfa medio de la celda llega a 64. El promedio
 * se calcula aquí porque cada navegador reduce las imágenes a su manera.
 */
export function toMask({ w, h, alpha }: Alpha, n: number): Uint8Array {
  const sum = new Float32Array(n * n);
  const count = new Float32Array(n * n);
  for (let y = 0; y < h; y++) {
    const row = Math.floor((y * n) / h) * n;
    for (let x = 0; x < w; x++) {
      const cell = row + Math.floor((x * n) / w);
      sum[cell] += alpha[y * w + x];
      count[cell]++;
    }
  }
  return Uint8Array.from(sum, (total, i) => (total >= 64 * count[i] ? 1 : 0));
}

/**
 * Agua oficial en una rejilla de `size` puntos por lado: 1 en cuanto algún píxel de su recuadro es
 * agua. Con `shift` 0,5 los recuadros se centran en los vértices del terreno, no en las celdas.
 */
export function touchMask({ w, h, alpha }: Alpha, n: number, size: number, shift: number): Uint8Array {
  const mask = new Uint8Array(size * size);
  for (let y = 0; y < h; y++) {
    const row = Math.min(size - 1, Math.floor(((y + 0.5) * n) / h + shift)) * size;
    for (let x = 0; x < w; x++) {
      if (alpha[y * w + x] > 0) mask[row + Math.min(size - 1, Math.floor(((x + 0.5) * n) / w + shift))] = 1;
    }
  }
  return mask;
}

/**
 * Mar oficial en una rejilla como la de `touchMask`: 1 donde el agua ocupa al menos la mitad del
 * recuadro. Contar cualquier roce, como en los cauces estrechos, borraría espigones y muelles.
 */
export function mostlyMask({ w, h, alpha }: Alpha, n: number, size: number, shift: number): Uint8Array {
  const wet = new Uint32Array(size * size);
  const count = new Uint32Array(size * size);
  for (let y = 0; y < h; y++) {
    const row = Math.min(size - 1, Math.floor(((y + 0.5) * n) / h + shift)) * size;
    for (let x = 0; x < w; x++) {
      const cell = row + Math.min(size - 1, Math.floor(((x + 0.5) * n) / w + shift));
      count[cell]++;
      if (alpha[y * w + x] >= 128) wet[cell]++;
    }
  }
  return Uint8Array.from(wet, (sum, i) => (sum * 2 >= count[i] ? 1 : 0));
}

/** Un vértice es urbano si lo es alguna de las celdas que se juntan en él. */
export function urbanVertices(urban: Uint8Array, n: number): Uint8Array {
  const out = new Uint8Array((n + 1) ** 2);
  for (let i = 0; i < urban.length; i++) {
    if (!urban[i]) continue;
    const v = Math.floor(i / n) * (n + 1) + (i % n);
    out[v] = out[v + 1] = out[v + n + 1] = out[v + n + 2] = 1;
  }
  return out;
}

/** Parte del centro del encuadre que debe cubrir la huella oficial para darla por buena. */
const COVERED = 0.02;
/**
 * Entorno del centro del municipio, en metros, y parte que debe cubrir ahí. Sin esto valía la huella de un núcleo
 * vecino: en Güeñes, la de Aranguren (Zalla), con el propio pueblo vacío.
 */
const HEART_M = 400;
const HEART_COVERED = 0.06;
/** Lo que se ensancha cada edificio para que patios y callejones formen manzana, en metros. */
const GROW_M = 7.5;
/** Entorno en el que se mira si hay pueblo o solo caseríos sueltos, y parte construida que lo decide. */
const AROUND_M = 75;
const BUILT = 0.1;
/** Por debajo de esto no ha quedado pueblo: es una aldea, y cuentan todas sus casas. */
const HAMLET = 0.001;

/**
 * ¿Cubre la huella urbana el centro del encuadre, donde está el pueblo? La capa oficial solo dibuja
 * los cascos mayores: en 156 de los 252 municipios falta la del propio pueblo.
 */
export function coversTown({ w, h, alpha }: Alpha, sideM: number, core: { x: number; y: number }): boolean {
  let inside = 0;
  let filled = 0;
  for (let y = Math.floor(h / 3); y < (h * 2) / 3; y++) {
    for (let x = Math.floor(w / 3); x < (w * 2) / 3; x++) {
      inside++;
      if (alpha[y * w + x] >= 64) filled++;
    }
  }
  if (filled < inside * COVERED) return false;

  const reach = (HEART_M * w) / sideM;
  const [cx, cy] = [core.x * w, core.y * h];
  let around = 0;
  let built = 0;
  for (let y = Math.max(0, Math.floor(cy - reach)); y < Math.min(h, cy + reach); y++) {
    for (let x = Math.max(0, Math.floor(cx - reach)); x < Math.min(w, cx + reach); x++) {
      if ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 > reach * reach) continue;
      around++;
      if (alpha[y * w + x] >= 64) built++;
    }
  }
  return built >= around * HEART_COVERED;
}

/** Manzanas deducidas de la capa oficial de edificios, sumadas a la huella que hubiera. */
export function townFromBuildings(buildings: Alpha, known: Alpha, sideM: number): Alpha {
  const { w, h } = buildings;
  // Sumas acumuladas: lo construido en cualquier recuadro sale de cuatro lecturas.
  const sums = new Int32Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      if (buildings.alpha[y * w + x] >= 64) row++;
      sums[(y + 1) * (w + 1) + x + 1] = sums[y * (w + 1) + x + 1] + row;
    }
  }
  const built = (x: number, y: number, reach: number): number => {
    const left = Math.max(0, x - reach);
    const top = Math.max(0, y - reach);
    const right = Math.min(w, x + reach + 1);
    const bottom = Math.min(h, y + reach + 1);
    const at = (px: number, py: number): number => sums[py * (w + 1) + px];
    return (at(right, bottom) - at(left, bottom) - at(right, top) + at(left, top)) / ((right - left) * (bottom - top));
  };
  const grow = Math.round((GROW_M * w) / sideM);
  const around = Math.round((AROUND_M * w) / sideM);
  const fill = (least: number): { alpha: Uint8Array; count: number } => {
    const alpha = known.w === w && known.h === h ? known.alpha.slice() : new Uint8Array(w * h);
    let count = 0;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (built(x, y, grow) === 0 || built(x, y, around) < least) continue;
        alpha[y * w + x] = 255;
        count++;
      }
    }
    return { alpha, count };
  };
  const town = fill(BUILT);
  return { w, h, alpha: town.count >= w * h * HAMLET ? town.alpha : fill(0).alpha };
}

/** Rejilla en la que se busca el casco: celdas de unos 15 m. */
const TOWN_GRID = 256;
/** Dos manzanas separadas menos que esto son del mismo casco: salva calles anchas, parques y ríos. */
const JOIN_M = 60;
/** Franja alrededor de las manzanas que aún cuenta como casco: calles, muelles y el cauce que lo cruza. */
const EDGE_M = 30;
/** Distancia al centro del encuadre a la que un núcleo pesa la mitad. */
const NEAR_M = 400;
/** Los barrios sueltos cuentan hasta esta distancia del centro. */
const CENTRE_M = 1000;

/** Lo que se ensancha el casco para que entren sus calles, plazas y aparcamientos, en metros. */
const ASPHALT_M = 60;

/**
 * Dónde se puede poner suelo permeable: el casco y lo asfaltado a su alrededor, sin el cauce. Es null si no se
 * sabe dónde está el casco: entonces no se limita.
 */
export function asphalted(urban: Uint8Array, water: Uint8Array, n: number, sideM: number): Uint8Array | null {
  if (!urban.includes(1)) return null;
  const zone = widen(urban, n, Math.round((ASPHALT_M * n) / sideM));
  return zone.map((is, cell) => (is && !water[cell] ? 1 : 0));
}

/** Ensancha una máscara cuadrada `reach` celdas a la redonda. */
function widen(mask: Uint8Array, n: number, reach: number): Uint8Array {
  const out = new Uint8Array(mask.length);
  mask.forEach((is, i) => {
    if (!is) return;
    const col = i % n;
    const row = (i - col) / n;
    for (let y = Math.max(0, row - reach); y <= Math.min(n - 1, row + reach); y++) {
      for (let x = Math.max(0, col - reach); x <= Math.min(n - 1, col + reach); x++) {
        if ((x - col) ** 2 + (y - row) ** 2 <= reach * reach) out[y * n + x] = 1;
      }
    }
  });
  return out;
}

/**
 * Casco urbano del municipio: de los núcleos que se ven en el encuadre, el mayor y más céntrico, entero, y los
 * demás barrios que estén cerca del centro, como el de Zizurkil junto al Oria. Deja fuera los pueblos vecinos y
 * las vegas lejanas: en Mutriku, Deba y su ría.
 * Sin huella urbana, el tercio central.
 */
export function townArea(footprint: { pixels: Uint8Array; size: number } | null, sideM: number): Uint8Array {
  const n = TOWN_GRID;
  const cellM = sideM / n;
  const built = new Uint8Array(n * n);
  footprint?.pixels.forEach((is, i) => {
    if (!is) return;
    const x = i % footprint.size;
    const y = (i - x) / footprint.size;
    built[Math.floor((y * n) / footprint.size) * n + Math.floor((x * n) / footprint.size)] = 1;
  });
  if (!built.includes(1)) {
    const middle = (k: number): boolean => k >= n / 3 && k < (n * 2) / 3;
    return built.map((_, i) => (middle(i % n) && middle(Math.floor(i / n)) ? 1 : 0));
  }

  const joined = widen(built, n, Math.round(JOIN_M / 2 / cellM));
  const seen = new Uint8Array(n * n);
  /** Distancia de una celda al centro del encuadre, en metros. */
  const away = (i: number): number => Math.hypot((i % n) + 0.5 - n / 2, Math.floor(i / n) + 0.5 - n / 2) * cellM;
  let core: number[] = [];
  let most = 0;
  for (let first = 0; first < joined.length; first++) {
    if (!joined[first] || seen[first]) continue;
    const cells = [first];
    seen[first] = 1;
    let weight = 0;
    for (let k = 0; k < cells.length; k++) {
      const i = cells[k];
      const col = i % n;
      const row = (i - col) / n;
      if (built[i]) weight += 1 / (1 + (away(i) / NEAR_M) ** 2);
      const around = [col > 0 && i - 1, col < n - 1 && i + 1, row > 0 && i - n, row < n - 1 && i + n];
      for (const next of around) {
        if (next === false || !joined[next] || seen[next]) continue;
        seen[next] = 1;
        cells.push(next);
      }
    }
    if (weight > most) [most, core] = [weight, cells];
  }
  const town = built.map((is, i) => (is && away(i) < CENTRE_M ? 1 : 0));
  for (const i of core) town[i] = built[i];
  return widen(town, n, Math.round(EDGE_M / cellM));
}
