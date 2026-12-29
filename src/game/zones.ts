import { neighbours } from '../sim/riverbed.ts';
import type { PieceType } from '../sim/config.ts';
import { downhill } from '../sim/orient.ts';
import type { Board } from './rules.ts';

/** Zonas de la colocación asistida, cada una con su nombre en `jokoa.lagundua`. */
export const ZONES = ['goikoIbilgua', 'lautada', 'hirigunea', 'hegala'] as const;
export type Zone = (typeof ZONES)[number];
export type Bearing = 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'nw';

interface Point {
  x: number;
  y: number;
}

/** Dónde queda un punto respecto al centro del casco. */
export interface Whereabouts {
  bearing: Bearing;
  metres: number;
}

/** Sitio propuesto en una zona; null si la pieza elegida no cabe en ella. */
export type ZoneSpots = Record<Zone, (Point & Whereabouts) | null>;

/** Agua más próxima a cada celda: a qué distancia queda, en celdas, y cuál es. */
interface Nearest {
  far: Int32Array;
  from: Int32Array;
}

const WATERSIDE_M = [30, 110] as const;
const PLAIN_M = [30, 260] as const;
/** Lo que puede levantarse la llanura sobre el río, y su pendiente máxima en metros por metro. */
const PLAIN_RISE_M = 10;
const PLAIN_SLOPE = 0.14;
/** La ladera empieza lejos del agua y a esta altura sobre ella; en un llano, en lo más alto que haya. */
const HILL_M = 200;
const HILL_RISE_M = 30;
/** Separación preferida entre piezas asistidas: así no se amontonan. */
const SPREAD_M = 250;
const MAX_TRIES = 3000;

function nearest(sources: Iterable<number>, n: number): Nearest {
  const far = new Int32Array(n * n).fill(-1);
  const from = new Int32Array(n * n).fill(-1);
  const queue = [...sources];
  for (const cell of queue) {
    far[cell] = 0;
    from[cell] = cell;
  }
  for (let k = 0; k < queue.length; k++) {
    for (const next of neighbours(queue[k], n)) {
      if (far[next] >= 0) continue;
      far[next] = far[queue[k]] + 1;
      from[next] = from[queue[k]];
      queue.push(next);
    }
  }
  return { far, from };
}

/** Hasta dónde se aparta el rótulo del centro real del municipio para caer en lo más denso de su casco, en metros. */
const CORE_M = 350;

/**
 * Lo más denso del casco junto al centro real del municipio (`core`). Nunca se va más lejos: un núcleo vecino
 * mayor, como Aranguren en el encuadre de Güeñes, se llevaría el rótulo. Sin casas alrededor, el propio centro.
 */
export function townCentre(urban: Uint8Array, n: number, sideM: number, core: Point): Point {
  const reach = Math.round(n / 24);
  const far = (CORE_M * n) / sideM;
  const limit = (v: number): number => Math.min(n - 1 - reach, Math.max(reach, Math.round(v)));
  let spot = core;
  let most = 0;
  for (let row = limit(core.y * n - far); row <= limit(core.y * n + far); row += 2) {
    for (let col = limit(core.x * n - far); col <= limit(core.x * n + far); col += 2) {
      const away = Math.hypot(col + 0.5 - core.x * n, row + 0.5 - core.y * n) / far;
      if (away > 1) continue;
      let built = 0;
      for (let r = row - reach; r <= row + reach; r += 2) {
        for (let c = col - reach; c <= col + reach; c += 2) built += urban[r * n + c];
      }
      const score = built * Math.exp(-away * away);
      if (score > most) [most, spot] = [score, { x: (col + 0.5) / n, y: (row + 0.5) / n }];
    }
  }
  return spot;
}

/** Hasta dónde del centro se busca el agua que enseña la cámara, en metros, y calado desde el que cuenta, en milímetros. */
const WET_M = 1100;
const WET_MM = 150;
/** Celdas mojadas que hacen falta alrededor: por menos, se enseña el centro de siempre. */
const WET_CELLS = 6;

/** Dónde hay más casco con agua cerca del centro, o el propio centro si apenas se moja: es lo que enseña la cámara en el pico. */
export function wettestTown(urban: Uint8Array, depths: Uint16Array, n: number, sideM: number, centre: Point): Point {
  const reach = Math.round(n / 24);
  const far = (WET_M * n) / sideM;
  let spot = centre;
  let most = 0;
  for (let row = 0; row < n; row += 2) {
    for (let col = 0; col < n; col += 2) {
      const away = Math.hypot(col + 0.5 - centre.x * n, row + 0.5 - centre.y * n) / far;
      if (away > 1) continue;
      let wet = 0;
      for (let r = Math.max(0, row - reach); r <= Math.min(n - 1, row + reach); r++) {
        for (let c = Math.max(0, col - reach); c <= Math.min(n - 1, col + reach); c++) {
          if (urban[r * n + c] && depths[r * n + c] >= WET_MM) wet++;
        }
      }
      const score = wet * Math.exp(-away * away);
      if (wet >= WET_CELLS && score > most) [most, spot] = [score, { x: (col + 0.5) / n, y: (row + 0.5) / n }];
    }
  }
  return spot;
}

const BEARINGS: readonly Bearing[] = ['e', 'se', 's', 'sw', 'w', 'nw', 'n', 'ne'];

/** Zonas de un municipio, sacadas de su propio relieve, su río y su casco. */
export class ZoneMap {
  private readonly board: Board;
  private readonly centre: Point;
  /** Celdas de cada zona, de mejor a peor; las de la presa van sobre el cauce. */
  private readonly cells: Record<'dam' | 'land', Record<Zone, number[]>>;

  /** `course`: recorrido del río principal, de aguas arriba a aguas abajo. `centre`: el de `townCentre`. */
  constructor(board: Board, course: readonly number[], centre: Point) {
    this.board = board;
    this.centre = centre;
    this.cells = this.survey(course);
  }

  private point(cell: number): Point {
    const { n } = this.board;
    return { x: ((cell % n) + 0.5) / n, y: (Math.floor(cell / n) + 0.5) / n };
  }

  private metres(a: Point, b: Point): number {
    return Math.hypot(a.x - b.x, a.y - b.y) * this.board.sideM;
  }

  private survey(course: readonly number[]): Record<'dam' | 'land', Record<Zone, number[]>> {
    const { board, centre } = this;
    const { n, sideM, relief, urban, streams, cells: heights, damMax } = board;
    const cellM = sideM / n;
    const every = Array.from(urban, (_, cell) => cell);
    const running = every.filter((cell) => streams[cell]);
    const water = nearest(new Set([...course, ...running]), n);
    const town = nearest(every.filter((cell) => urban[cell]), n);
    const fromWater = (cell: number): number => (water.far[cell] < 0 ? Infinity : water.far[cell] * cellM);
    const fromTown = (cell: number): number => (town.far[cell] < 0 ? Infinity : town.far[cell] * cellM);
    const rise = (cell: number): number => (water.from[cell] < 0 ? relief[cell] : relief[cell] - relief[water.from[cell]]);
    const toCentre = (cell: number): number => this.metres(this.point(cell), centre);
    const slopes = Float32Array.from(every, (cell) => {
      const { x, y } = this.point(cell);
      return Math.hypot(...downhill(board, x, y)) / cellM;
    });

    // El río, hasta donde más se acerca al centro; lo de antes queda aguas arriba.
    let near = 0;
    course.forEach((cell, k) => {
      if (toCentre(cell) < toCentre(course[near])) near = k;
    });
    let entry = near;
    while (entry > 0 && fromTown(course[entry]) < 100) entry--;
    const gate = course.length > 0 ? this.point(course[entry]) : centre;

    /** Celdas del curso alto, con lo lejos que quedan de la mitad de ese tramo. */
    const upper = new Map<number, number>();
    const reach = course.slice(0, Math.round(near * 0.65));
    const dry = reach.filter((cell) => !urban[cell] && heights[cell] > 0);
    // Si el río llega ya encajado entre casas, como en Bilbao, sigue valiendo su propio cauce.
    const away = dry.filter((cell) => fromTown(cell) > 60);
    const open = away.length * cellM > 200 ? away : dry;
    if (open.length * cellM > 200) {
      open.forEach((cell, k) => upper.set(cell, Math.abs(k / open.length - 0.5)));
    } else {
      // Sin un río que llegue de fuera, valen los cauces más altos a los que llega una presa.
      const heads = running
        .filter((cell) => !urban[cell] && fromTown(cell) > 60 && heights[cell] > 0 && heights[cell] <= damMax)
        .sort((a, b) => relief[b] - relief[a]);
      heads.slice(0, Math.ceil(heads.length / 3)).forEach((cell, k) => upper.set(cell, k / heads.length));
    }

    /** Las que cumplen, de menor a mayor `cost`. De la tierra basta una de cada cuatro. */
    const pick = (from: readonly number[], fits: (cell: number) => boolean, cost: (cell: number) => number): number[] =>
      from
        .filter(fits)
        .map((cell) => ({ cell, cost: cost(cell) }))
        .sort((a, b) => a.cost - b.cost)
        .slice(0, MAX_TRIES)
        .map(({ cell }) => cell);
    const land = every.filter((cell) => heights[cell] > 0 && (cell % n) % 2 === 0 && Math.floor(cell / n) % 2 === 0);
    const channel = [...new Set([...course, ...running])].filter((cell) => heights[cell] > 0 && !urban[cell]);
    const within = (cell: number, [least, most]: readonly [number, number]): boolean =>
      fromWater(cell) >= least && fromWater(cell) <= most;
    const flat = (cell: number): boolean => slopes[cell] < PLAIN_SLOPE;
    const outside = (cell: number): boolean => fromTown(cell) > 30;
    const nearTown = (cell: number): number => Math.abs(toCentre(cell) - 700) / 1000;

    const hills = land.filter((cell) => outside(cell) && fromWater(cell) > HILL_M);
    const rises = hills.map(rise).sort((a, b) => a - b);
    const hillRise = Math.min(HILL_RISE_M, rises[Math.floor(rises.length * 0.85)] ?? Infinity);
    const levels = land.map((cell) => relief[cell]).sort((a, b) => a - b);
    const high = levels[Math.floor(levels.length * 0.6)] ?? Infinity;
    const main = new Set(course);

    return {
      land: {
        goikoIbilgua: pick(
          land,
          (cell) => upper.has(water.from[cell]) && within(cell, WATERSIDE_M),
          (cell) => upper.get(water.from[cell])! + slopes[cell],
        ),
        lautada: pick(
          land,
          (cell) =>
            outside(cell) && within(cell, PLAIN_M) && flat(cell) && rise(cell) < PLAIN_RISE_M && !upper.has(water.from[cell]),
          (cell) => nearTown(cell) + slopes[cell] * 4,
        ),
        hirigunea: pick(
          land,
          (cell) => fromTown(cell) <= 45 && fromWater(cell) >= 20 && fromWater(cell) <= 250,
          (cell) => this.metres(this.point(cell), gate),
        ),
        hegala: pick(
          hills,
          (cell) => rise(cell) >= hillRise && relief[cell] >= high,
          (cell) => nearTown(cell) + slopes[cell] * 3,
        ),
      },
      dam: {
        goikoIbilgua: pick([...upper.keys()], () => true, (cell) => upper.get(cell)!),
        lautada: pick(channel, (cell) => flat(cell) && outside(cell) && !upper.has(cell), nearTown),
        hirigunea: pick(
          channel,
          (cell) => fromTown(cell) <= 250,
          (cell) => this.metres(this.point(cell), gate),
        ),
        // En la ladera, la presa solo tiene sentido en una regata, y no en el río principal.
        hegala: pick(
          channel,
          (cell) =>
            !main.has(cell) && !upper.has(cell) && !board.river[cell] && relief[cell] >= Math.min(15, damMax / 2) && heights[cell] <= damMax,
          (cell) => -relief[cell],
        ),
      },
    };
  }

  /** Mejor sitio libre de cada zona para una pieza. `valid` aplica las reglas del juego. */
  spots(type: PieceType, placed: readonly Point[], valid: (point: Point) => boolean): ZoneSpots {
    const zones = this.cells[type === 'presa' ? 'dam' : 'land'];
    return Object.fromEntries(
      ZONES.map((zone) => {
        let second: Point | null = null;
        for (const cell of zones[zone]) {
          const point = this.point(cell);
          const roomy = placed.every((piece) => this.metres(piece, point) >= SPREAD_M);
          // Más cerca solo si no queda nada mejor.
          if ((!roomy && second) || !valid(point)) continue;
          if (roomy) return [zone, { ...point, ...this.whereabouts(point) }];
          second = point;
        }
        return [zone, second && { ...second, ...this.whereabouts(second) }];
      }),
    ) as unknown as ZoneSpots;
  }

  /** Rumbo y distancia desde el centro del casco, de 50 en 50 metros. */
  whereabouts(point: Point): Whereabouts {
    const { centre } = this;
    const turn = Math.atan2(point.y - centre.y, point.x - centre.x) / (Math.PI / 4);
    return {
      bearing: BEARINGS[(Math.round(turn) + 8) % 8],
      metres: Math.round(this.metres(point, centre) / 50) * 50,
    };
  }
}
