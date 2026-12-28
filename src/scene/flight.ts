import { CatmullRomCurve3, Vector3 } from 'three';
import type { Inlet } from '../sim/hydrology.ts';

/** Vuelo de bienvenida sobre un pueblo recién cargado: por dónde va la cámara. Sin dependencias del navegador. */

const RAD = Math.PI / 180;
/** Lado de la maqueta: el mismo `MODEL_SIZE` de `src/config/app.ts`, que solo se puede leer en el navegador. */
const SIDE = 10;
/** Altura del centro de giro de la cámara: el plano del suelo en el que se apoyan las poses. */
const FLOOR = -0.1;

/**
 * Arranque, en segundos: un respiro con el pueblo entero a la vista y el acercamiento a la cabecera. El vuelo sobre el río
 * echa a andar en el último tramo del acercamiento (`runUp`), así que no hay parón entre uno y otro.
 */
const OPENING = { hold: 0.4, zoom: 0.95, runUp: 0.55 };
/** Lo que alarga el arranque la duración del vuelo sobre el río. */
export const LEAD = OPENING.hold + OPENING.zoom - OPENING.runUp / 2;
/** La vista general, algo más abierta que el encuadre de juego. */
const WIDER = 1.1;
/** Lo que gira como mucho al acercarse: si el río mira al otro lado, la vista general ya sale algo girada. */
const SWING = 60 * RAD;
/** Duración del tramo sobre el río, en segundos: algo más cuanto más río hay. */
const SECONDS = { least: 3.05, most: 3.4 };
/** Largo de río, en unidades de escena, a partir del que dura lo máximo. */
const LONG = 11;
/** Parte del tramo sobre el río en la que se sigue el cauce; después la cámara se eleva y se abre hasta el encuadre. */
export const RISE = 0.72;
/** Hasta aquí se sigue avanzando sobre el río, ya frenando: el despegue no arranca en parado. */
const GLIDE_END = 0.9;
/** Donde el encuadre mira valle arriba hay que dar la vuelta: cuanto mayor es, antes empieza, y así no marea. */
const EARLIER = 0.68;
/**
 * La cámara mira al río así de inclinada y a esta distancia. En vertical, más lejos, porque la pantalla es estrecha, y más
 * inclinada, porque es alta: si no, media pantalla quedaría más allá de la maqueta.
 */
const LOOK = { wide: { down: 37 * RAD, near: 4.6 }, tall: { down: 50 * RAD, near: 7.8 } };
/** Aire sobre el terreno que hay debajo y a los lados, y sobre las laderas que se cruzan en la mirada. */
export const CLEARANCE = 0.9;
const BESIDE = 0.8;
const SIGHT = 0.1;
/** Lo que la cámara puede empezar por detrás de la cabecera, sin salirse de la maqueta. */
const BEHIND = 2;
const INSIDE = 4.9;
/** Hasta dónde llega la mirada desde el centro: algo más que el borde, porque el plano del suelo queda bajo el terreno. */
const GAZE = 5.8;
/** Media ventana con la que se suavizan los meandros, en unidades de escena. Se usa la primera que no marea. */
const WINDOWS = [0.8, 1.2, 1.7, 2.3, 3, 4, 5];
/** Giro máximo mientras se sigue el río, en radianes por segundo. */
const CALM = 50 * RAD;
/** Fotogramas en los que se prepara el vuelo, y a cada lado cuántos reparten el giro, por cada ventana de arriba. */
const FRAMES = 240;
const SPREAD = 9;

/** Sin río claro, barrido suave alrededor de la maqueta: giro, acercamiento y altura de más al empezar. */
const SWEEP = 55 * RAD;
const CLOSER = 0.74;
const HIGHER = 8 * RAD;
/** En el barrido, aire mínimo sobre la cota más alta y distancia mínima, para que el mapa no se vea pixelado. */
const ABOVE = 4;
const NEAREST = 12;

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

/** Los puntos del río no llegan al corte de la maqueta: se alarga hasta por donde entra y sale, si está cerca. */
const TO_EDGE = 0.18;
export function toEdges(course: readonly Spot[], inlets: readonly Inlet[]): Spot[] {
  const closest = (end: Spot, doors: readonly Spot[]): Spot[] => {
    const gap = ([x, y]: Spot): number => Math.hypot(x - end[0], y - end[1]);
    return doors.filter((door) => gap(door) < TO_EDGE).sort((a, b) => gap(a) - gap(b)).slice(0, 1);
  };
  const entries = inlets.map(([x, y]): Spot => [x, y]);
  const exits = inlets.flatMap(([, , , x, y]): Spot[] => (x === null || y === null ? [] : [[x, y]]));
  return [...closest(course[0], entries), ...course, ...closest(course[course.length - 1], exits)];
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
  /** Punto del vuelo, con `t` de 0 a 1. */
  at: (t: number) => Pose;
}

export interface Route {
  /** Río principal, de la cabecera a la salida; null si no está claro. */
  course: readonly Spot[] | null;
  /** Cota más alta del relieve, en unidades de escena. */
  top: number;
  /** Cota del terreno o del mar en un punto de la escena. */
  heightAt: (x: number, z: number) => number;
}

/** Encuadre en el que se aterriza, con su distancia y la proporción de la pantalla. */
export interface Landing {
  turn: number;
  tilt: number;
  radius: number;
  aspect: number;
}

export const easeInOutCubic = (t: number): number => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);
const clamp = (v: number, low = 0, high = 1): number => Math.min(high, Math.max(low, v));
const smooth = (t: number): number => t * t * (3 - 2 * t);
const step = (from: number, to: number, t: number): number => smooth(clamp((t - from) / (to - from)));
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
/** Ángulo equivalente entre -π y π: el giro más corto. */
const wrap = (angle: number): number => Math.atan2(Math.sin(angle), Math.cos(angle));

/** Dónde queda la cámara de una pose. */
export function eyeOf({ turn, tilt, radius, x, z }: Pose): { x: number; y: number; z: number } {
  const flat = radius * Math.cos(tilt);
  return { x: x + flat * Math.sin(turn), y: FLOOR + radius * Math.sin(tilt), z: z + flat * Math.cos(turn) };
}

const onModel = (x: number, z: number): boolean => Math.max(Math.abs(x), Math.abs(z)) <= SIDE / 2;

/** Lo más alto del terreno justo debajo y a los lados: por ahí no puede pasar la cámara. */
function terrainNear({ heightAt }: Route, x: number, z: number): number {
  let high = 0;
  for (const reach of [0, BESIDE / 2, BESIDE]) {
    for (let k = 0; k < (reach > 0 ? 8 : 1); k++) {
      const [px, pz] = [x + reach * Math.cos((k * Math.PI) / 4), z + reach * Math.sin((k * Math.PI) / 4)];
      if (onModel(px, pz)) high = Math.max(high, heightAt(px, pz));
    }
  }
  return high;
}

/** Altura mínima de la cámara en una pose: ni roza el terreno ni una ladera tapa lo que mira. */
function lowestEye(route: Route, pose: Pose): number {
  const eye = eyeOf(pose);
  let height = terrainNear(route, eye.x, eye.z) + CLEARANCE;
  for (let f = 0.1; f < 0.65; f += 0.05) {
    const [x, z] = [mix(eye.x, pose.x, f), mix(eye.z, pose.z, f)];
    if (onModel(x, z)) height = Math.max(height, (route.heightAt(x, z) + SIGHT - FLOOR * f) / (1 - f));
  }
  return height;
}

/** Curva suave del río, en unidades de escena. Más allá de sus extremos sigue recta. */
interface River {
  length: number;
  at: (distance: number) => { x: number; z: number };
}

const PARTS = 96;
function smoothRiver(course: readonly Spot[], window: number): River {
  const spots = course.map(([x, y]) => new Vector3((x - 0.5) * SIDE, 0, (y - 0.5) * SIDE));
  const drawn = new CatmullRomCurve3(spots, false, 'centripetal');
  const even = drawn.getSpacedPoints(PARTS);
  const gap = drawn.getLength() / PARTS;
  // Cerca de los extremos la ventana se estrecha: la cabecera y la desembocadura no se mueven.
  const calm = even.map((_, k) => {
    const reach = Math.min(k, PARTS - k, Math.round(window / gap));
    const mean = new Vector3();
    for (let j = k - reach; j <= k + reach; j++) mean.add(even[j]);
    return mean.divideScalar(2 * reach + 1);
  });
  const curve = new CatmullRomCurve3(calm, false, 'centripetal');
  const length = curve.getLength();
  // El rumbo de los extremos, el de un tramo: el de un solo punto depende de cómo se dibujó el cauce.
  const run = Math.min(PARTS, Math.ceil(0.8 / gap));
  const before = { spot: calm[0], way: calm[run].clone().sub(calm[0]).normalize() };
  const after = { spot: calm[PARTS], way: calm[PARTS].clone().sub(calm[PARTS - run]).normalize() };
  return {
    length,
    at: (distance) => {
      if (distance >= 0 && distance <= length) return curve.getPointAt(distance / length);
      const { spot, way } = distance < 0 ? before : after;
      return spot.clone().addScaledVector(way, distance < 0 ? distance : distance - length);
    },
  };
}

/** Avance sobre el río, de 0 a 1: ritmo constante y un frenado largo al final. */
const CRUISE = 0.55;
function advance(t: number): number {
  const u = clamp(t / GLIDE_END);
  const gone = u < CRUISE ? u : u - (u - CRUISE) ** 2 / (2 * (1 - CRUISE));
  return gone / ((1 + CRUISE) / 2);
}

/** Lo que hay que subir en cada fotograma, sin escalones: el máximo de alrededor y, encima, su media. */
function envelope(needs: readonly number[], reach: number): number[] {
  const around = (list: readonly number[], k: number): number[] => list.slice(Math.max(0, k - reach), k + reach + 1);
  const high = needs.map((_, k) => Math.max(...around(needs, k)));
  return high.map((_, k) => {
    const near = around(high, k);
    return near.reduce((sum, v) => sum + v, 0) / near.length;
  });
}

/** Media de cada valor con los de alrededor, como si la lista siguiera igual más allá de sus extremos. */
const averaged = (list: readonly number[], reach: number): number[] =>
  list.map((_, k) => {
    let sum = 0;
    for (let j = k - reach; j <= k + reach; j++) sum += list[clamp(j, 0, list.length - 1)];
    return sum / (2 * reach + 1);
  });

/** Entre dos fotogramas preparados, en línea recta. */
function between(frames: readonly Pose[]): (t: number) => Pose {
  return (t) => {
    const at = clamp(t) * (frames.length - 1);
    const k = Math.min(frames.length - 2, Math.floor(at));
    const part = (key: keyof Pose): number => mix(frames[k][key], frames[k + 1][key], at - k);
    return { turn: part('turn'), tilt: part('tilt'), radius: part('radius'), x: part('x'), z: part('z') };
  };
}

const TIMES = Array.from({ length: FRAMES + 1 }, (_, k) => k / FRAMES);

/** Poses sobre el río, sin despegar todavía. El giro es seguido, nunca salta de -π a π, y se reparte entre `spread` fotogramas. */
function cruiseOver(river: River, { heightAt }: Route, ahead: number, above: number, spread: number): Pose[] {
  let behind = 0;
  const startsInside = (): boolean => {
    const { x, z } = river.at(-behind - 0.1);
    return Math.max(Math.abs(x), Math.abs(z)) <= INSIDE;
  };
  while (behind < BEHIND && startsInside()) behind += 0.1;
  // Con un río corto, la cámara llega más cerca de la salida y mira más hacia abajo, pero nunca más allá.
  const stop = Math.max(river.length - 0.8 * ahead, Math.min(0.45 * river.length, river.length - 0.6 * ahead));
  const first = Math.min(ahead - behind, 0.7 * river.length);
  /** Cota del agua sin los escalones del relieve: la media de un tramo del propio cauce. */
  const level = (distance: number): number => {
    let sum = 0;
    for (let k = -4; k <= 4; k++) {
      const { x, z } = river.at(clamp(distance + k * 0.3, 0, river.length));
      sum += heightAt(x, z);
    }
    return sum / 9;
  };
  const reached = TIMES.map((t) => ({ here: mix(-behind, stop, advance(t)), there: mix(first, 0.95 * river.length, advance(t)) }));
  const turns: number[] = [];
  for (const { here, there } of reached) {
    const [eye, gaze] = [river.at(here), river.at(there)];
    const heading = Math.atan2(eye.x - gaze.x, eye.z - gaze.z);
    const before = turns.at(-1) ?? heading;
    turns.push(before + wrap(heading - before));
  }
  return averaged(averaged(turns, spread), spread).map((turn, k) => {
    const { here, there } = reached[k];
    const eye = river.at(here);
    const height = level(here) + above;
    const tilt = Math.atan2(height - level(there), Math.max(0.5 * ahead, there - here));
    // La mirada sigue recta hasta el plano del suelo, donde se apoya la pose; en un recodo, sin salirse de la maqueta.
    const drop = height - FLOOR;
    const reach = drop / Math.tan(tilt);
    const x = clamp(eye.x - reach * Math.sin(turn), -GAZE, GAZE);
    const z = clamp(eye.z - reach * Math.cos(turn), -GAZE, GAZE);
    const [dx, dz] = [eye.x - x, eye.z - z];
    const flat = Math.hypot(dx, dz);
    return { turn: turn + wrap(Math.atan2(dx, dz) - turn), tilt: Math.atan2(drop, flat), radius: Math.hypot(drop, flat), x, z };
  });
}

/**
 * Vuelo río abajo: del pueblo entero, la cámara baja a la cabecera y va sobre el cauce hasta la salida, mirando a un tramo de más adelante. Al final
 * se eleva y se abre hasta el encuadre `end`. Si hay que dar la vuelta, gira alrededor de lo que mira, sin perderlo.
 */
function followRiver(course: readonly Spot[], route: Route, end: Landing): Flight {
  const wide = clamp((end.aspect - 0.5) / 0.7);
  const down = mix(LOOK.tall.down, LOOK.wide.down, wide);
  const near = Math.min(mix(LOOK.tall.near, LOOK.wide.near, wide), end.radius);
  let seconds = 0;
  let poses: Pose[] = [];
  for (const [k, window] of WINDOWS.entries()) {
    const river = smoothRiver(course, window);
    seconds = mix(SECONDS.least, SECONDS.most, clamp(river.length / LONG));
    poses = cruiseOver(river, route, near * Math.cos(down), near * Math.sin(down), (k + 1) * SPREAD);
    const calm = (CALM * seconds) / FRAMES;
    if (poses.every(({ turn }, k) => k === 0 || Math.abs(turn - poses[k - 1].turn) <= calm)) break;
  }

  const last = poses[FRAMES].turn;
  const home = last + wrap(end.turn - last);
  const turning = RISE - (EARLIER * Math.abs(home - last)) / Math.PI;
  const opened = poses.map((pose, k): Pose => {
    const w = step(RISE, 1, TIMES[k]);
    return {
      turn: mix(pose.turn, home, step(turning, 1, TIMES[k])),
      tilt: mix(pose.tilt, end.tilt, w),
      // Cada instante se aleja en la misma proporción: así no parece que acelere.
      radius: pose.radius * (end.radius / pose.radius) ** w,
      x: mix(pose.x, 0, w),
      z: mix(pose.z, 0, w),
    };
  });

  return overTerrain(route, fromAbove({ seconds, at: between(opened) }, end, SWING));
}

/** Pone delante de un vuelo la vista general y el acercamiento hasta donde empieza. */
function fromAbove(flight: Flight, end: Landing, swing: number): Flight {
  const { hold, zoom, runUp } = OPENING;
  const seconds = LEAD + flight.seconds;
  const start = flight.at(0).turn;
  const above = {
    turn: start + clamp(wrap(end.turn - start), -swing, swing),
    tilt: end.tilt,
    radius: WIDER * end.radius,
  };
  return {
    seconds,
    at: (t) => {
      const now = clamp(t) * seconds;
      // El reloj del vuelo arranca poco a poco: al acabar el acercamiento ya lleva su velocidad.
      const since = Math.max(0, now - (hold + zoom - runUp));
      const flown = since < runUp ? since ** 2 / (2 * runUp) : since - runUp / 2;
      const pose = flight.at(flown / flight.seconds);
      const w = step(hold, hold + zoom, now);
      if (w === 1) return pose;
      const radius = above.radius * (pose.radius / above.radius) ** w;
      // El punto al que se va se acerca al centro al ritmo del zoom, como al acercar un mapa.
      const near = (above.radius - radius) / (above.radius - pose.radius);
      return { turn: mix(above.turn, pose.turn, w), tilt: mix(above.tilt, pose.tilt, w), radius, x: near * pose.x, z: near * pose.z };
    },
  };
}

/** Sube la cámara lo justo donde rozaría el terreno o una ladera taparía lo que mira. */
function overTerrain(route: Route, { seconds, at }: Flight): Flight {
  const poses = TIMES.map(at);
  const needs = poses.map((pose) => Math.max(0, lowestEye(route, pose) - eyeOf(pose).y));
  const frames = envelope(needs, Math.round(FRAMES * 0.055)).map((lift, k): Pose => {
    const pose = poses[k];
    const flat = pose.radius * Math.cos(pose.tilt);
    const height = pose.radius * Math.sin(pose.tilt) + lift * (1 - step(0.91, 1, TIMES[k]));
    return { ...pose, tilt: Math.atan2(height, flat), radius: Math.hypot(height, flat) };
  });
  return { seconds, at: between(frames) };
}

/** Sin río claro: barrido suave alrededor del valle, desde algo más cerca y más alto. */
function sweepOver({ top }: Route, end: Landing): Flight {
  const near = Math.min(end.radius, Math.max(CLOSER * end.radius, NEAREST, (top + ABOVE) / Math.sin(end.tilt)));
  const sweep = (t: number): Pose => {
    const e = easeInOutCubic(clamp(t));
    return { turn: end.turn + SWEEP * (1 - e), tilt: end.tilt + HIGHER * (1 - e), radius: mix(near, end.radius, e), x: 0, z: 0 };
  };
  // La vista general ya sale desde donde empieza el barrido: así solo se gira hacia un lado.
  return fromAbove({ seconds: SECONDS.least, at: sweep }, end, 0);
}

export const planFlight = (route: Route, end: Landing): Flight =>
  route.course ? followRiver(route.course, route, end) : sweepOver(route, end);
