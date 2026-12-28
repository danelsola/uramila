import { speedOf, type Water } from '../sim/wire.ts';

/** Filetes de corriente: unas pocas motas que el agua arrastra y que dejan un trazo. Sin dependencias del navegador. */

/** Puntos de cada trazo; el 0 es la cabeza. */
export const POINTS = 9;
/** Cada cuánto se apunta por dónde pasa: el trazo mide lo recorrido, así que corre más donde es más largo. */
const TRACE_SECONDS = 1 / 14;
/** Fracción del lado que avanza por segundo con el agua a 1 m/s, y topes de ese avance. */
const PACE = 0.042;
const PACES = { least: 0.014, most: 0.09 };
/** Calado, en milímetros, y velocidad, en m/s, con los que hay algo que enseñar. */
const LEAST = { depth: 80, speed: 0.15 };
/** Lo que frena un bosque o un suelo permeable, y lo que aprieta un muro, a la vista. */
const EASED = 0.55;
const SQUEEZED = 0.6;
const LIFE = { least: 1.1, most: 2.3 };
/** Cuadrícula de reparto: como mucho tantos trazos por casilla, para no tapar las casas. */
const LANES = 30;
const PER_LANE = 2;
/** Cada cuánto se mira dónde hay agua en movimiento. */
const SURVEY_SECONDS = 0.35;

export class Currents {
  readonly count: number;
  /** Posiciones en fracción del lado: `POINTS` pares por trazo. */
  readonly trail: Float32Array;
  /** Opacidad de cada trazo, de 0 a 1. */
  readonly alpha: Float32Array;
  private readonly n: number;
  private readonly random: () => number;
  private readonly age: Float32Array;
  private readonly life: Float32Array;
  private readonly lanes = new Uint8Array(LANES * LANES);
  private water: Water | null = null;
  private mood: Uint8Array | null = null;
  private springs: number[] = [];
  private sinceSurvey = Infinity;
  private sinceTrace = 0;
  private readonly way = { x: 0, y: 0 };

  constructor(n: number, count: number, random: () => number = Math.random) {
    this.n = n;
    this.count = count;
    this.random = random;
    this.trail = new Float32Array(count * POINTS * 2);
    this.alpha = new Float32Array(count);
    this.age = new Float32Array(count);
    this.life = new Float32Array(count);
  }

  /** El agua que manda desde ahora; se guarda la referencia. Con `anew` ha cambiado de golpe y los trazos se renuevan. */
  feed(water: Water, mood: Uint8Array | null, anew: boolean): void {
    this.water = water;
    this.mood = mood;
    if (!anew) return;
    this.sinceSurvey = Infinity;
    this.life.fill(0);
    this.alpha.fill(0);
  }

  /** Avance en fracción del lado por segundo; cero donde no hay agua corriendo. */
  private paceAt(x: number, y: number): boolean {
    const { n, water, mood, way } = this;
    way.x = way.y = 0;
    if (!water || x < 0 || y < 0 || x >= 1 || y >= 1) return false;
    const px = Math.min(n - 1.001, Math.max(0, x * n - 0.5));
    const py = Math.min(n - 1.001, Math.max(0, y * n - 0.5));
    const [col, row] = [Math.floor(px), Math.floor(py)];
    const [fx, fy] = [px - col, py - row];
    let [depth, east, south, calm, clash] = [0, 0, 0, 0, 0];
    for (let k = 0; k < 4; k++) {
      const cell = (row + (k >> 1)) * n + col + (k & 1);
      const w = (k & 1 ? fx : 1 - fx) * (k >> 1 ? fy : 1 - fy);
      depth += w * water.depths[cell];
      east += w * speedOf(water.current[cell * 2]);
      south += w * speedOf(water.current[cell * 2 + 1]);
      if (!mood) continue;
      calm += (w * mood[cell * 2]) / 255;
      clash += (w * mood[cell * 2 + 1]) / 255;
    }
    const speed = Math.hypot(east, south);
    if (depth < LEAST.depth || speed < LEAST.speed) return false;
    const pace = Math.min(PACES.most, Math.max(PACES.least, speed * PACE)) * (1 - EASED * calm) * (1 + SQUEEZED * clash);
    way.x = (east / speed) * pace;
    way.y = (south / speed) * pace;
    return true;
  }

  private survey(): void {
    const { n, water } = this;
    this.springs.length = 0;
    if (!water) return;
    // Uno de cada dos en las dos direcciones: bastan para repartir.
    for (let row = 1; row < n - 1; row += 2) {
      for (let col = 1; col < n - 1; col += 2) {
        const cell = row * n + col;
        if (water.depths[cell] < LEAST.depth) continue;
        const speed = Math.hypot(speedOf(water.current[cell * 2]), speedOf(water.current[cell * 2 + 1]));
        if (speed >= LEAST.speed) this.springs.push(cell);
      }
    }
  }

  private laneOf(k: number): number {
    const at = k * POINTS * 2;
    const part = (v: number): number => Math.min(LANES - 1, Math.max(0, Math.floor(v * LANES)));
    return part(this.trail[at + 1]) * LANES + part(this.trail[at]);
  }

  private spawn(k: number): void {
    const { n, springs, random, trail } = this;
    this.alpha[k] = this.life[k] = 0;
    if (springs.length === 0) return;
    const cell = springs[Math.floor(random() * springs.length)];
    const x = ((cell % n) + random()) / n;
    const y = (Math.floor(cell / n) + random()) / n;
    const at = k * POINTS * 2;
    for (let j = 0; j < POINTS; j++) trail.set([x, y], at + j * 2);
    const lane = this.laneOf(k);
    // Si ya hay bastantes por aquí, espera a otro intento.
    if (this.lanes[lane] >= PER_LANE) return;
    this.lanes[lane]++;
    this.age[k] = 0;
    this.life[k] = LIFE.least + (LIFE.most - LIFE.least) * random();
  }

  step(dt: number): void {
    const { trail, alpha, age, life, way } = this;
    this.sinceSurvey += dt;
    if (this.sinceSurvey >= SURVEY_SECONDS) {
      this.sinceSurvey = 0;
      this.survey();
    }
    this.sinceTrace += dt;
    const trace = this.sinceTrace >= TRACE_SECONDS;
    if (trace) this.sinceTrace %= TRACE_SECONDS;
    this.lanes.fill(0);
    for (let k = 0; k < this.count; k++) if (life[k] > 0) this.lanes[this.laneOf(k)]++;
    for (let k = 0; k < this.count; k++) {
      if (life[k] <= 0) {
        this.spawn(k);
        continue;
      }
      const at = k * POINTS * 2;
      age[k] += dt;
      if (trace) trail.copyWithin(at + 2, at, at + (POINTS - 1) * 2);
      if (this.paceAt(trail[at], trail[at + 1])) {
        trail[at] += way.x * dt;
        trail[at + 1] += way.y * dt;
      } else {
        // Se acabó el agua: se apaga donde está.
        life[k] = Math.min(life[k], age[k] + 0.2);
      }
      if (age[k] >= life[k]) {
        life[k] = alpha[k] = 0;
        continue;
      }
      alpha[k] = Math.min(1, age[k] / 0.3, (life[k] - age[k]) / 0.45);
    }
  }
}
