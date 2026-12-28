import type { Route, Spot } from './flight.ts';

/** Cámara narrativa: qué se enseña mientras llueve, cuándo y desde dónde. Sin dependencias del navegador. */

const RAD = Math.PI / 180;
/** Lo que sube la cámara como mucho para que una ladera no tape lo que se mira. */
const STEEPEST = 66 * RAD;

interface Place {
  x: number;
  y: number;
}

/** Parte de la tormenta ya vista, de 0 a 1, en la que empieza cada parada. La última es siempre el casco urbano. */
export const stopsFor = (pieces: number): number[] => [[0.04, 0.42], [0.04, 0.5], [0.04, 0.33, 0.64]][Math.min(2, pieces)];

/** Lo lejos que queda un punto del río y la distancia recorrida por él hasta el sitio más próximo, en fracción del lado. */
export function nearestOn(course: readonly Spot[], { x, y }: Place): { away: number; reached: number } {
  let best = Infinity;
  let reached = 0;
  let gone = 0;
  for (let k = 1; k < course.length; k++) {
    const [[ax, ay], [bx, by]] = [course[k - 1], course[k]];
    const length = Math.hypot(bx - ax, by - ay);
    const part = Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / Math.max(1e-9, length ** 2)));
    const away = Math.hypot(ax + part * (bx - ax) - x, ay + part * (by - ay) - y);
    if (away < best) [best, reached] = [away, gone + part * length];
    gone += length;
  }
  return { away: best, reached };
}

/** Distancia recorrida por el río hasta el punto más próximo: ordena de aguas arriba a aguas abajo. */
export const downstream = (course: readonly Spot[], place: Place): number => nearestOn(course, place).reached;

/**
 * Una o dos piezas que contar, de aguas arriba a aguas abajo: la primera, la de más arriba; la segunda, la siguiente de
 * otro tipo o, si son todas iguales, la de más abajo. `order` crece río abajo.
 */
export function keyPieces<T extends { type: string }>(pieces: readonly T[], order: (piece: T) => number): T[] {
  const sorted = [...pieces].sort((a, b) => order(a) - order(b));
  if (sorted.length < 2) return sorted;
  const [first, ...rest] = sorted;
  return [first, rest.find(({ type }) => type !== first.type) ?? rest[rest.length - 1]];
}

/** Dónde hay que apuntar en el suelo para que un punto a `height` sobre él quede en el centro de la pantalla. */
export function aimAt({ x, z }: { x: number; z: number }, height: number, turn: number, tilt: number): { x: number; z: number } {
  const beyond = height / Math.tan(tilt);
  return { x: x - beyond * Math.sin(turn), z: z - beyond * Math.cos(turn) };
}

/** Altura de la cámara, en radianes, desde la que ninguna ladera tapa un punto. */
export function clearTilt(heightAt: Route['heightAt'], { x, z }: { x: number; z: number }, turn: number, least: number): number {
  const base = heightAt(x, z) + 0.1;
  let tilt = least;
  // La ladera más empinada vista desde el punto, en la dirección de la cámara.
  for (let far = 0.3; far < 9; far += 0.15) {
    const [px, pz] = [x + far * Math.sin(turn), z + far * Math.cos(turn)];
    if (Math.max(Math.abs(px), Math.abs(pz)) > 5) break;
    tilt = Math.max(tilt, Math.atan2(heightAt(px, pz) - base, far) + 4 * RAD);
  }
  return Math.min(STEEPEST, tilt);
}

/** Punto del río un tramo aguas arriba del que queda más cerca de un sitio: por donde le llega el agua. */
const BEFORE = 0.16;
export function upstreamOf(course: readonly Spot[], place: Place): Place {
  let left = Math.max(0, downstream(course, place) - BEFORE);
  for (let k = 1; k < course.length; k++) {
    const [[ax, ay], [bx, by]] = [course[k - 1], course[k]];
    const length = Math.hypot(bx - ax, by - ay);
    if (left <= length) {
      const part = left / Math.max(1e-9, length);
      return { x: ax + part * (bx - ax), y: ay + part * (by - ay) };
    }
    left -= length;
  }
  const [x, y] = course[course.length - 1];
  return { x, y };
}
