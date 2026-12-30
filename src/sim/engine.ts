import {
  AFFECTED_DEPTH,
  FORCING_DT,
  GROUND_CAPACITY,
  GRAVITY,
  PERSISTENT,
  PIPE_AREA_FACTOR,
  SEA_LEVEL,
  SOAK,
  STEPS_PER_SECOND,
  SUBSTEPS,
  type Scenario,
} from './config.ts';
import { inflow, rainRate } from './hydrograph.ts';
import { createKernel, fieldOffset, memoryPages, type Field, type Kernel } from './kernel.ts';
import { buildFields, footprint, storeCells, type Piece, type PieceFields } from './pieces.ts';
import { FASTEST, STILL } from './wire.ts';

/** Pasos entre dos ajustes de la saturación del suelo: un cuarto de segundo de juego. */
const SOAK_STEPS = STEPS_PER_SECOND / 4;

/** Una milésima de micra por subpaso: seca los restos y evita números desnormalizados. */
const DRY = 1e-9;
/** Con menos calado, en metros, la velocidad no dice nada: se da por quieta. */
const SHALLOW = 0.03;

export interface Terrain {
  n: number;
  /** Lado de la maqueta en metros. */
  sideM: number;
  /** Segundos simulados por subpaso. */
  dtSim: number;
  /** Fuera de Ondarroa, las piezas alcanzan más. */
  wide: boolean;
  zBase: Float32Array;
  urban: Uint8Array;
  /** Edificios y calles: ahí el suelo está sellado. */
  paved: Uint8Array;
  /** Casco en ladera, donde las manzanas frenan el agua que baja; nada en Ondarroa. */
  rough: Uint8Array;
  /** Lecho del río y ría. */
  channel: Uint8Array;
  /** Celdas de borde fijadas al nivel del mar; ninguna en el interior. */
  sea: Uint8Array;
  /** Celdas de borde por las que no sale agua. */
  closed: Uint8Array;
  /** Dónde entra el caudal de los ríos; los pesos suman 1. */
  sources: { cell: number; weight: number }[];
  /** Caudal respecto al del Artibai. */
  flowScale: number;
  /** Ondarroa: tormentas calibradas a mano, sin el reparto `PERSISTENT` de los demás. */
  manual: boolean;
}

/** Memoria de un motor. Se reutiliza de una tormenta a otra y de una localidad a otra. */
export class EngineMemory {
  readonly n: number;
  readonly memory: WebAssembly.Memory;
  private readonly fields = new Map<Field, Float32Array>();

  constructor(n: number) {
    this.n = n;
    this.memory = new WebAssembly.Memory({ initial: memoryPages((n + 2) ** 2) });
  }

  field(name: Field): Float32Array {
    const size = (this.n + 2) ** 2;
    const known = this.fields.get(name) ?? new Float32Array(this.memory.buffer, fieldOffset(name, size), size);
    this.fields.set(name, known);
    return known.fill(0);
  }
}

/**
 * Aguas someras con tuberías virtuales (Mei et al., 2007). Los arrays llevan una celda de
 * margen por lado para que el bucle interior no tenga que comprobar los bordes.
 */
export class WaterEngine {
  /** Segundos de juego transcurridos. */
  time = 0;
  readonly h: Float32Array;
  readonly hPeak: Float32Array;

  private readonly terrain: Terrain;
  private readonly scenario: Scenario;
  private readonly w: number;
  private readonly z: Float32Array;
  private readonly surface: Float32Array;
  private readonly fL: Float32Array;
  private readonly fR: Float32Array;
  private readonly fT: Float32Array;
  private readonly fB: Float32Array;
  private readonly keep: Float32Array;
  private readonly infilStep: Float32Array;
  private readonly infilLeft: Float32Array;
  private readonly rainMask: Float32Array;
  /** Capacidad inicial del suelo, sin márgenes. */
  private readonly soilRoom: Float32Array;
  /** Parte de la lluvia que cae en el encuadre. El suelo se empapa igual: lleva días lloviendo. */
  private readonly rainShare: number;
  /** Lluvia corta e intensa: el casco sellado escurre todo lo que le cae. */
  private readonly burst: boolean;
  private pieces: readonly Piece[];
  /** Suelo natural que se va saturando; vacío si la lluvia no es persistente. */
  private thirsty: number[] = [];
  /** Lluvia caída hasta ahora, en metros. */
  private fallen = 0;
  /** Agua que ha entrado en el encuadre, por lluvia y por río, en m³. Solo informa: no cambia las cuentas. */
  private entered = 0;
  private rainedCells = 0;
  private steps = 0;
  /** Calado del mar en reposo; cero en tierra. */
  private readonly seaDepth: Float32Array;
  private readonly sea: Int32Array;
  private readonly openEdges: { cell: number; ghost: number }[] = [];
  private readonly sources: { cell: number; weight: number }[] = [];
  private readonly cellArea: number;
  private readonly pipe: number;
  private readonly kernel: Kernel | null;

  constructor(
    terrain: Terrain,
    scenario: Scenario,
    pieces: readonly Piece[],
    store = new EngineMemory(terrain.n),
    simd = true,
  ) {
    this.terrain = terrain;
    this.scenario = scenario;
    this.pieces = pieces;
    this.burst = scenario.rain !== SOAK.rain;
    const spread = !this.burst && !terrain.manual ? PERSISTENT : { rain: 1, flow: 1 };
    this.rainShare = spread.rain;
    const { n, sideM, dtSim, zBase } = terrain;
    const w = n + 2;
    const size = w * w;
    const dx = sideM / n;
    this.w = w;
    this.cellArea = dx * dx;
    this.pipe = (dtSim * PIPE_AREA_FACTOR * dx * GRAVITY) / dx;

    const field = (name: Field): Float32Array => store.field(name);
    this.h = field('h');
    this.hPeak = field('hPeak');
    this.z = field('z');
    this.surface = field('surface');
    this.fL = field('fL');
    this.fR = field('fR');
    this.fT = field('fT');
    this.fB = field('fB');
    this.keep = field('keep');
    this.infilStep = field('infilStep');
    this.infilLeft = field('infilLeft');
    this.rainMask = field('rainMask');

    this.kernel = simd
      ? createKernel(store.memory, {
          w,
          size,
          pipe: this.pipe,
          volume: this.cellArea / dtSim,
          perCell: dtSim / this.cellArea,
          dry: DRY,
        })
      : null;

    const level = SEA_LEVEL[scenario.epoch];
    const fields = buildFields(pieces, terrain, terrain, this.burst);
    this.soilRoom = fields.infilCap;
    for (let row = 0; row < n; row++) {
      for (let col = 0; col < n; col++) {
        const i = row * n + col;
        const p = this.pad(row, col);
        this.z[p] = zBase[i] + fields.zPiece[i];
        this.keep[p] = 1 - fields.drag[i];
        this.infilStep[p] = fields.infilRate[i] * dtSim;
        this.infilLeft[p] = fields.infilCap[i];
        this.rainMask[p] = this.z[p] > level ? this.rainShare : 0;
        if (this.z[p] > level) this.rainedCells++;
      }
    }
    this.findThirsty(fields);

    // Frontera marina: calado impuesto en las celdas de borde que dan al mar.
    const sea: number[] = [];
    const edge = (row: number, col: number, ghost: number): void => {
      const cell = this.pad(row, col);
      const i = row * n + col;
      this.z[ghost] = 1e6;
      if (terrain.sea[i]) sea.push(cell);
      // El valle por donde entra un río queda cerrado: si no, el caudal volvería a salir por ahí.
      else if (!terrain.closed[i]) this.openEdges.push({ cell, ghost });
    };
    for (let k = 0; k < n; k++) {
      edge(0, k, this.pad(-1, k));
      edge(n - 1, k, this.pad(n, k));
      edge(k, 0, this.pad(k, -1));
      edge(k, n - 1, this.pad(k, n));
    }
    this.sea = Int32Array.from(new Set(sea));

    for (const { cell, weight } of terrain.sources) {
      this.sources.push({ cell: this.cell(cell), weight: weight * terrain.flowScale * spread.flow });
    }

    this.fillSea(level);
    this.hPeak.set(this.h);
    this.seaDepth = this.h.slice();
  }

  private pad(row: number, col: number): number {
    return (row + 1) * this.w + col + 1;
  }

  // Consultas por celda (sin márgenes), para la crónica de la tormenta.
  private cell(i: number): number {
    return this.pad(Math.floor(i / this.terrain.n), i % this.terrain.n);
  }
  depth(i: number): number {
    return this.h[this.cell(i)];
  }
  restingSea(i: number): number {
    return this.seaDepth[this.cell(i)];
  }
  /** Caudal que sale de la celda, en m³/s. */
  flow(i: number): number {
    const p = this.cell(i);
    return this.fL[p] + this.fR[p] + this.fT[p] + this.fB[p];
  }
  /** Lámina que el suelo todavía puede absorber y la que ya ha absorbido, en metros. */
  soilLeft(i: number): number {
    return this.infilLeft[this.cell(i)];
  }
  /** Lluvia caída hasta ahora sobre cada celda, en metros. */
  get rained(): number {
    return this.fallen * this.rainShare;
  }
  /** Agua que ha entrado hasta ahora en el encuadre, en m³. */
  get waterIn(): number {
    return this.entered;
  }
  soaked(i: number): number {
    return this.soilRoom[i] - this.soilLeft(i);
  }

  /** Con lluvia persistente, el suelo sin piezas, sin asfalto y fuera del lecho se va saturando. */
  private findThirsty({ infilCap }: PieceFields): void {
    if (this.scenario.rain !== SOAK.rain) return;
    const { urban, channel } = this.terrain;
    this.thirsty = [];
    for (let i = 0; i < infilCap.length; i++) {
      if (infilCap[i] === GROUND_CAPACITY && !urban[i] && !channel[i]) this.thirsty.push(this.cell(i));
    }
    this.saturate();
  }

  /** Ajusta la infiltración del suelo natural a la lluvia que ya ha acumulado. */
  private saturate(): void {
    const room = Math.max(0, 1 - (this.fallen * 1000) / SOAK.storage);
    const step = ((SOAK.wet + (SOAK.dry - SOAK.wet) * room) / 3.6e6) * FORCING_DT;
    for (const p of this.thirsty) this.infilStep[p] = step;
  }

  /** Llena de mar las celdas bajo su nivel que están conectadas con la costa. */
  private fillSea(level: number): void {
    const { h, z, w } = this;
    const queue = [...this.sea];
    const seen = new Uint8Array(z.length);
    for (const cell of queue) seen[cell] = 1;
    for (let k = 0; k < queue.length; k++) {
      const cell = queue[k];
      h[cell] = Math.max(0, level - z[cell]);
      for (const next of [cell - 1, cell + 1, cell - w, cell + w]) {
        if (seen[next] || z[next] >= level) continue;
        seen[next] = 1;
        queue.push(next);
      }
    }
  }

  /** Coloca una pieza en plena tormenta. El agua que ya había en sus celdas se conserva. */
  addPiece(piece: Piece): void {
    const { n, dtSim, zBase } = this.terrain;
    this.pieces = [...this.pieces, piece];
    const fields = buildFields(this.pieces, this.terrain, this.terrain, this.burst);
    const level = SEA_LEVEL[this.scenario.epoch];
    for (let i = 0; i < n * n; i++) {
      const p = this.cell(i);
      this.z[p] = zBase[i] + fields.zPiece[i];
      this.keep[p] = 1 - fields.drag[i];
      this.infilStep[p] = fields.infilRate[i] * dtSim;
      this.rainMask[p] = this.z[p] > level ? this.rainShare : 0;
    }
    this.findThirsty(fields);
    // El suelo solo se renueva bajo la pieza nueva: el resto sigue tan empapado como estaba. Fuera de Ondarroa, el
    // suelo permeable solo cambia lo pavimentado: el bosque que quede dentro de su círculo no vuelve a empezar seco.
    const own = this.terrain.wide && piece.type === 'lurzorua' ? [] : footprint(piece, this.terrain);
    for (const i of [...own, ...storeCells(piece, this.terrain, this.terrain)]) {
      this.infilLeft[this.cell(i)] = this.soilRoom[i] = fields.infilCap[i];
    }
  }

  /** Avanza 1/60 s de juego. */
  step(): void {
    if (this.thirsty.length > 0 && this.steps++ % SOAK_STEPS === 0) this.saturate();
    for (let s = 0; s < SUBSTEPS; s++) {
      this.substep(this.time + s / (STEPS_PER_SECOND * SUBSTEPS));
    }
    this.time += 1 / STEPS_PER_SECOND;
  }

  private substep(t: number): void {
    const { n } = this.terrain;
    const { w, h, z, surface, cellArea } = this;

    const rain = rainRate(this.scenario, t) * FORCING_DT;
    this.fallen += rain;
    const river = (inflow(this.scenario, t) * FORCING_DT) / cellArea;
    this.entered += rain * this.rainShare * this.rainedCells * cellArea;
    for (const { cell, weight } of this.sources) {
      h[cell] += river * weight;
      this.entered += river * weight * cellArea;
    }

    if (this.kernel) this.kernel.surface(w, z.length - w);
    else for (let p = w; p < z.length - w; p++) surface[p] = z[p] + h[p];
    // Salida libre: fuera del borde el agua cae, así que solo empuja el calado de la celda.
    surface.fill(1e6, 0, w);
    surface.fill(1e6, z.length - w);
    for (let row = 1; row <= n; row++) {
      surface[row * w] = 1e6;
      surface[row * w + n + 1] = 1e6;
    }
    for (const { cell, ghost } of this.openEdges) surface[ghost] = z[cell];

    // Cada fila de calados se actualiza en cuanto están sus flujos vecinos: así los datos
    // siguen en la caché y no hay que recorrer la rejilla dos veces.
    for (let row = 1; row <= n; row++) {
      this.flowRow(row * w + 1, n);
      if (row > 1) this.depthRow((row - 1) * w + 1, n, rain);
    }
    this.depthRow(n * w + 1, n, rain);

    const level = SEA_LEVEL[this.scenario.epoch];
    for (const cell of this.sea) h[cell] = Math.max(0, level - z[cell]);
  }

  /** Flujos de salida de una fila de celdas. */
  private flowRow(start: number, n: number): void {
    if (this.kernel) {
      this.kernel.flow(start, start + n);
      return;
    }
    const { w, h, surface, fL, fR, fT, fB, keep, pipe } = this;
    const volume = this.cellArea / this.terrain.dtSim;
    for (let p = start, end = start + n; p < end; p++) {
      const k = keep[p];
      const level = surface[p];
      const l = Math.max(0, k * fL[p] + pipe * (level - surface[p - 1]));
      const r = Math.max(0, k * fR[p] + pipe * (level - surface[p + 1]));
      const u = Math.max(0, k * fT[p] + pipe * (level - surface[p - w]));
      const d = Math.max(0, k * fB[p] + pipe * (level - surface[p + w]));
      // Nunca sale más agua de la que hay.
      const limit = Math.min(1, (h[p] * volume) / (l + r + u + d + 1e-6));
      fL[p] = l * limit;
      fR[p] = r * limit;
      fT[p] = u * limit;
      fB[p] = d * limit;
    }
  }

  /** Balance de agua de una fila: flujos, lluvia e infiltración. */
  private depthRow(start: number, n: number, rain: number): void {
    if (this.kernel) {
      this.kernel.depth(start, start + n, rain);
      return;
    }
    const { w, h, hPeak, fL, fR, fT, fB, infilStep, infilLeft, rainMask } = this;
    const perCell = this.terrain.dtSim / this.cellArea;
    for (let p = start, end = start + n; p < end; p++) {
      const depth =
        h[p] +
        perCell * (fR[p - 1] + fL[p + 1] + fB[p - w] + fT[p + w] - fL[p] - fR[p] - fT[p] - fB[p]) +
        rain * rainMask[p];
      const soak = Math.max(0, Math.min(infilStep[p], infilLeft[p], depth));
      infilLeft[p] -= soak;
      const left = Math.max(0, depth - soak - DRY);
      h[p] = left;
      hPeak[p] = Math.max(hPeak[p], left);
    }
  }

  /**
   * Copia el calado actual, o el máximo alcanzado, en milímetros y sin márgenes. En el mar solo
   * cuenta lo que sobresale de su nivel: el resto ya lo dibuja el plano del mar.
   */
  writeMillimetres(out: Uint16Array, peak: boolean): void {
    const { n } = this.terrain;
    const source = peak ? this.hPeak : this.h;
    for (let row = 0, i = 0; row < n; row++) {
      for (let p = this.pad(row, 0), end = p + n; p < end; p++, i++) {
        const depth = Math.max(0, source[p] - this.seaDepth[p]);
        out[i] = Math.min(65535, (this.seaDepth[p] > 0 && depth < 0.1 ? 0 : depth) * 1000);
      }
    }
  }

  /**
   * Velocidad media de cada celda, solo para dibujarla: no cambia las cuentas. Va en dos bytes, hacia el este y hacia el
   * sur (véase `wire.ts`). Con `strongest`, solo cambian las celdas por las que pasa más agua que nunca: queda la
   * corriente de la crecida, que es la que va con el calado máximo.
   */
  writeCurrent(out: Uint8Array, strongest?: Float32Array): void {
    const { h, fL, fR, fT, fB, w } = this;
    const { n, sideM } = this.terrain;
    const width = (2 * sideM) / n;
    for (let row = 0, i = 0; row < n; row++) {
      for (let p = this.pad(row, 0), end = p + n; p < end; p++, i++) {
        const depth = h[p];
        if (depth < SHALLOW) {
          if (!strongest) out[i * 2] = out[i * 2 + 1] = STILL;
          continue;
        }
        // Lo que cruza las dos caras de la celda en cada dirección, por metro de ancho.
        const east = (fR[p - 1] - fL[p] + fR[p] - fL[p + 1]) / width;
        const south = (fB[p - w] - fT[p] + fB[p] - fT[p + w]) / width;
        const passing = Math.sqrt(east * east + south * south);
        if (strongest) {
          if (passing <= strongest[i]) continue;
          strongest[i] = passing;
        }
        const scale = 127 / Math.max(FASTEST, passing / depth) / depth;
        out[i * 2] = Math.round(STILL + east * scale);
        out[i * 2 + 1] = Math.round(STILL + south * scale);
      }
    }
  }

  /** Porcentaje de celdas urbanas afectadas, o null si no hay máscara urbana. */
  affectedPercent(): number | null {
    const { n, urban } = this.terrain;
    let total = 0;
    let affected = 0;
    for (let row = 0; row < n; row++) {
      for (let col = 0; col < n; col++) {
        if (!urban[row * n + col]) continue;
        total++;
        if (this.hPeak[this.pad(row, col)] >= AFFECTED_DEPTH) affected++;
      }
    }
    return total === 0 ? null : (affected / total) * 100;
  }
}
