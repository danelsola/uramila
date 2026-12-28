import type { Inlet } from '../sim/hydrology.ts';

/** Vuelo de bienvenida sobre un pueblo recién cargado: por dónde va la cámara. Sin dependencias del navegador. */

const RAD = Math.PI / 180;
/** Lado de la maqueta: el mismo `MODEL_SIZE` de `src/config/app.ts`, que solo se puede leer en el navegador. */
const SIDE = 10;

/** Duración en segundos: algo más cuanto más gira. */
const SECONDS = { least: 2.6, most: 2.9 };
/** Giro alrededor de la maqueta, en radianes. Con más de `most`, en tres segundos marea. */
const SWEEP = { least: 35 * RAD, most: 80 * RAD, noRiver: 55 * RAD };
/** Al empezar, la cámara está algo más cerca y más alta que en el encuadre final. */
const CLOSER = 0.74;
const HIGHER = 8 * RAD;
/** Aire mínimo sobre la cota más alta y distancia mínima al centro de giro, para que el mapa no se vea pixelado. */
const CLEARANCE = 4;
const NEAREST = 12;
/** Cuánto se aparta la mirada del centro de la maqueta para seguir el río, y qué tramo recorre. */
const REACH = 0.62;
const STRETCH = { from: 0.12, to: 0.85 };
/** Media ventana con la que se suavizan los meandros, en fracción del recorrido. */
const SMOOTH = 0.12;
/** Parte del vuelo en la que se deja el punto de partida, cuando no se empieza de cero. */
const JOIN = 0.5;

/** Un río más corto que esto, en fracción del lado, no marca la dirección del valle. */
const SHORTEST = 0.15;
/** Con menos desnivel, en metros, el relieve no dice hacia dónde corre y manda la red hidrográfica. */
const FLAT_M = 1;
const DOOR = 0.16;
/** Radio en el que se busca la cota del agua, para no leer la orilla, en metros. */
const LEVEL_M = 40;

export type Spot = readonly [x: number, y: number];

/** Recorrido del río principal, de la cabecera a la salida, en fracción del lado; null si no está claro. */
export function mainCourse(
  named: readonly Spot[],
  inlets: readonly Inlet[],
  metresAt: (point: { x: number; y: number }) => number,
  sideM: number,
): Spot[] | null {
  if (named.length < 2) return null;
  const gap = (a: Spot, b: Spot): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
  // Los puntos vienen sin orden. En el árbol más corto que los une, el camino más largo es el río.
  const links: number[][] = named.map(() => []);
  const joined = new Set([0]);
  while (joined.size < named.length) {
    let best = [0, 0, Infinity];
    for (const a of joined) {
      for (let b = 0; b < named.length; b++) {
        if (!joined.has(b) && gap(named[a], named[b]) < best[2]) best = [a, b, gap(named[a], named[b])];
      }
    }
    // Un punto repetido o no numérico no debe dejar esto dando vueltas.
    if (best[2] === Infinity) return null;
    joined.add(best[1]);
    links[best[0]].push(best[1]);
    links[best[1]].push(best[0]);
  }
  const longest = (start: number): { path: number[]; length: number } => {
    let most = { path: [start], length: 0 };
    const queue = [most];
    for (const { path, length } of queue) {
      if (length > most.length) most = { path, length };
      const [here, before] = [path[path.length - 1], path[path.length - 2]];
      for (const next of links[here]) {
        if (next !== before) queue.push({ path: [...path, next], length: length + gap(named[here], named[next]) });
      }
    }
    return most;
  };
  const { path, length } = longest(longest(0).path.at(-1)!);
  if (length < SHORTEST) return null;
  const course = path.map((k) => named[k]);

  const level = ([x, y]: Spot): number => {
    const reach = LEVEL_M / sideM;
    let low = Infinity;
    for (const dx of [-1, -0.5, 0, 0.5, 1]) {
      for (const dy of [-1, -0.5, 0, 0.5, 1]) low = Math.min(low, metresAt({ x: x + dx * reach, y: y + dy * reach }));
    }
    return low;
  };
  const [first, last] = [course[0], course[course.length - 1]];
  const drop = level(first) - level(last);
  if (Math.abs(drop) >= FLAT_M) return drop > 0 ? course : course.reverse();
  const door = (end: Spot): number => Math.min(...inlets.map(([x, y]) => gap(end, [x, y])));
  const [a, b] = [door(first), door(last)];
  if (Math.min(a, b) > DOOR || Math.max(a, b) < 2 * DOOR) return null;
  return a < b ? course : course.reverse();
}

/** Dónde está la cámara: giro y altura en radianes alrededor de un punto del suelo de la maqueta. */
export interface Pose {
  /** Como `theta` en `Spherical` de three. */
  turn: number;
  /** Altura sobre el horizonte. */
  tilt: number;
  radius: number;
  x: number;
  z: number;
}

export interface Flight {
  seconds: number;
  /** Punto del vuelo, con `t` de 0 a 1. `home` es la distancia del encuadre final, que cambia con la ventana. */
  at: (t: number, home: number) => Pose;
}

export interface Route {
  course: readonly Spot[] | null;
  /** Cota más alta del relieve, en unidades de escena. */
  top: number;
}

export const easeInOutCubic = (t: number): number => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);
const smooth = (t: number): number => t * t * (3 - 2 * t);
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
/** Ángulo equivalente entre -π y π: el giro más corto. */
const wrap = (angle: number): number => Math.atan2(Math.sin(angle), Math.cos(angle));

/** Punto a `s` del recorrido (de 0 a 1), en unidades de escena desde el centro. */
function along(course: readonly Spot[]): (s: number) => { x: number; z: number } {
  const reached = [0];
  for (let k = 1; k < course.length; k++) {
    reached.push(reached[k - 1] + Math.hypot(course[k][0] - course[k - 1][0], course[k][1] - course[k - 1][1]));
  }
  const total = reached[reached.length - 1];
  return (s) => {
    const want = Math.min(1, Math.max(0, s)) * total;
    const k = Math.max(1, reached.findIndex((length) => length >= want));
    const part = (want - reached[k - 1]) / Math.max(1e-9, reached[k] - reached[k - 1]);
    return {
      x: (mix(course[k - 1][0], course[k][0], part) - 0.5) * SIDE,
      z: (mix(course[k - 1][1], course[k][1], part) - 0.5) * SIDE,
    };
  };
}

/**
 * Vuelo hasta el encuadre `end`. La cámara empieza del lado de la cabecera, mirando al tramo alto, y la mirada baja con
 * el río mientras gira hasta el encuadre. Si este mira valle arriba, el giro completo marearía: empieza de costado, a
 * `SWEEP.most`. Sin río claro, solo gira. Con `from` no hay corte: sale de ahí, sin más giro que el que falte.
 */
export function planFlight({ course, top }: Route, end: { turn: number; tilt: number }, from: Pose | null = null): Flight {
  const river = course && along(course);
  const window = [-1, -0.5, 0, 0.5, 1];
  const gaze = (s: number): { x: number; z: number } => {
    if (!river) return { x: 0, z: 0 };
    const spots = window.map((k) => river(s + k * SMOOTH));
    const mean = (axis: 'x' | 'z'): number => (REACH * spots.reduce((sum, spot) => sum + spot[axis], 0)) / spots.length;
    return { x: mean('x'), z: mean('z') };
  };

  let sweep = SWEEP.noRiver;
  if (from) {
    sweep = wrap(from.turn - end.turn);
  } else if (river) {
    const [head, mouth] = [river(0), river(1)];
    const upstream = wrap(Math.atan2(head.x - mouth.x, head.z - mouth.z) - end.turn);
    sweep = Math.sign(upstream || 1) * Math.min(SWEEP.most, Math.max(SWEEP.least, Math.abs(upstream)));
  }
  const share = Math.min(1, Math.abs(sweep) / SWEEP.most);

  return {
    seconds: mix(SECONDS.least, SECONDS.most, share),
    at: (t, home) => {
      const e = easeInOutCubic(t);
      const tilt = end.tilt + HIGHER * (1 - e);
      const near = Math.min(home, Math.max(CLOSER * home, NEAREST, (top + CLEARANCE) / Math.sin(end.tilt)));
      const { x, z } = gaze(mix(STRETCH.from, STRETCH.to, e));
      const away = 1 - smooth(e);
      const pose = { turn: end.turn + sweep * (1 - e), tilt, radius: mix(near, home, e), x: x * away, z: z * away };
      if (!from || t >= JOIN) return pose;
      const w = smooth(t / JOIN);
      return {
        turn: pose.turn,
        tilt: mix(from.tilt, pose.tilt, w),
        radius: mix(from.radius, pose.radius, w),
        x: mix(from.x, pose.x, w),
        z: mix(from.z, pose.z, w),
      };
    },
  };
}
