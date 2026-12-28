/** Lo que las piezas dejan río abajo: el empuje de los muros y el efecto esponja. Sin dependencias del navegador. */
import type { Spot } from '../scene/flight.ts';
import { nearestOn } from '../scene/story.ts';
import type { Scenario } from '../sim/config';
import { wallSides, type Grid, type Piece } from '../sim/pieces.ts';
import { speedOf, type Water } from '../sim/wire.ts';
import type { Verdict } from './challenge';

interface Place {
  x: number;
  y: number;
}

/** Cuánto más caudal tiene que correr pegado al muro, respecto a la misma tormenta sin piezas, para decir que lo empuja. */
const PUSH = 1.08;
/** Por debajo de este caudal medio por metro de ancho, en m²/s, junto al muro no corre un río: solo hay agua de lluvia. */
const RIVER_FLOW = 0.3;

/** Caudal medio de la crecida en unas celdas, en m²/s: calado por velocidad. */
function surge({ depths, current }: Water, cells: readonly number[]): number {
  const sum = cells.reduce(
    (total, cell) => total + (depths[cell] / 1000) * Math.hypot(speedOf(current[cell * 2]), speedOf(current[cell * 2 + 1])),
    0,
  );
  return sum / Math.max(1, cells.length);
}

/**
 * El muro que más acelera el agua río abajo, o null si ninguno lo hace. Compara la crecida junto al muro con la de la
 * misma tormenta sin piezas: solo lee lo que ha calculado el motor.
 */
export function pushingWall<T extends Piece>(pieces: readonly T[], peak: Water, without: Water, grid: Grid): T | null {
  let most: { wall: T; gain: number } | null = null;
  for (const wall of pieces) {
    if (wall.type !== 'horma') continue;
    const { wet } = wallSides(wall, grid);
    const flow = surge(peak, wet);
    const before = surge(without, wet);
    if (flow < RIVER_FLOW || flow < before * PUSH) continue;
    if (!most || flow - before > most.gain) most = { wall, gain: flow - before };
  }
  return most && most.wall;
}

/** Más despacio que esto, en m/s, la corriente ya no lleva a ninguna parte. */
const SLACK = 0.05;

/** Por dónde sigue la crecida desde un punto: se va con la corriente hasta el borde o hasta que se remansa. */
export function flowPath({ current, depths }: Water, from: Place, n: number): Place[] {
  let { x, y } = from;
  const path = [{ x, y }];
  let [east, south] = [0, 0];
  for (let step = 0; step < n * 3; step++) {
    // Media de alrededor, según el agua que lleva cada celda: así manda el cauce y no una esquina de la rejilla.
    let [u, v] = [0, 0];
    const [col, row] = [Math.floor(x * n), Math.floor(y * n)];
    for (let r = Math.max(0, row - 2); r <= Math.min(n - 1, row + 2); r++) {
      for (let c = Math.max(0, col - 2); c <= Math.min(n - 1, col + 2); c++) {
        const cell = r * n + c;
        u += speedOf(current[cell * 2]) * depths[cell];
        v += speedOf(current[cell * 2 + 1]) * depths[cell];
      }
    }
    const weight = Math.hypot(u, v);
    if (weight < SLACK * 1000) break;
    // Algo de inercia: sin ella, un remolino la deja dando vueltas.
    [east, south] = [0.5 * east + (0.5 * u) / weight, 0.5 * south + (0.5 * v) / weight];
    const pace = Math.hypot(east, south);
    if (pace < 0.2) break;
    x += east / pace / n;
    y += south / pace / n;
    if (x < 0 || y < 0 || x >= 1 || y >= 1) break;
    path.push({ x, y });
  }
  return path;
}

/** A esta distancia del cauce principal, en fracción del lado, el agua ya va por él; si se remansa antes, llega desde más lejos. */
const JOINS = { passing: 0.03, resting: 0.12 };

/** Del muro a la salida: por donde lleva la corriente hasta el río principal y, desde ahí, río abajo. */
export function wayOut(water: Water, wall: Place, course: readonly Spot[] | null, n: number): Place[] {
  const path = flowPath(water, wall, n);
  if (!course) return path;
  let joins = path.findIndex((spot) => nearestOn(course, spot).away < JOINS.passing);
  if (joins < 0 && nearestOn(course, path[path.length - 1]).away < JOINS.resting) joins = path.length - 1;
  if (joins < 0) return path;
  const { reached } = nearestOn(course, path[joins]);
  let gone = 0;
  const rest = course.filter(([x, y], k) => {
    if (k > 0) gone += Math.hypot(x - course[k - 1][0], y - course[k - 1][1]);
    return gone > reached;
  });
  return [...path.slice(0, joins + 1), ...rest.map(([x, y]) => ({ x, y }))];
}

/** Línea del cierre sobre lo que pasa fuera de la maqueta: el agua empujada río abajo o el efecto esponja. */
export type Aftereffect = 'behera' | 'belakia';

export interface EffectFacts {
  pieces: readonly Piece[];
  /** Un muro ha acelerado el agua. */
  pushed: boolean;
  /** Con mar o ría en el encuadre no hay pueblo río abajo. */
  coastal: boolean;
  won: boolean;
}

export function aftereffectOf({ pieces, pushed, coastal, won }: EffectFacts): Aftereffect | null {
  if (pushed) return coastal ? null : 'behera';
  const count = (type: Piece['type']): number => pieces.filter((piece) => piece.type === type).length;
  // Como mucho un muro: con más, el mérito ya no es de la esponja.
  return won && count('basoa') > 0 && count('lurzorua') > 0 && count('horma') <= 1 ? 'belakia' : null;
}

/** Parte de la inundación que hay que haber evitado, sin llegar al objetivo, para que tenga sentido llevarla a 2100. */
const WORTH = 0.1;

/** ¿Merece la pena probar las mismas piezas en 2100, con la misma lluvia? Con cualquiera, si han reducido algo que se note y no se ha jugado ya ahí. */
export const worth2100 = ({ epoch }: Scenario, verdict: Verdict | null, percent: number, baseline: number): boolean =>
  epoch !== 'e2100' && (verdict === 'irabazi' || (verdict === 'gertu' && percent <= baseline * (1 - WORTH)));
