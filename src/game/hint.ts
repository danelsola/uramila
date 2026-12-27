import { AFFECTED_DEPTH, MAX_PIECES, type Epoch } from '../sim/config.ts';
import type { StormReport } from '../sim/chronicle';
import type { Piece } from '../sim/pieces';

/** Pista para la siguiente partida; cada una tiene su frase en `jokoa.emaitza.pista`. */
export type Hint = 'horma' | 'basoa' | 'presa' | 'gainezka' | 'hondonada' | 'lekua' | 'gehiago' | 'klima';

/** Hasta dónde se le achaca al muro el agua que cambia de sitio, en metros. */
const WALL_REACH_M = 200;
/** Parte del casco que un muro tiene que haber mojado de más para culparlo. */
const WALL_HARM = 0.0005;

export interface HintFacts {
  epoch: Epoch;
  pieces: number;
  /** Bosques de ribera y suelos permeables colocados. */
  forests: number;
  soils: number;
  /** Se quedó cerca del objetivo (veredicto «gertu»). */
  close: boolean;
  report: StormReport;
  wallsHurt: boolean;
  /** El agua que moja el pueblo viene del río: el bosque de ribera y el suelo pueden ralentizarla. */
  byRiver: boolean;
}

/**
 * La pista más útil cuando no se llega al objetivo, por orden de prioridad. Van por delante el bosque de
 * ribera y el suelo permeable, las soluciones naturales de Euskadi; la presa de madera es solo un apoyo.
 */
export function hintFor({ epoch, pieces, forests, soils, close, report, wallsHurt, byRiver }: HintFacts): Hint {
  const { dams, damsOver, soft, softDry } = report;
  const spare = pieces < MAX_PIECES;
  // Primero, los errores concretos: un muro que daña o una presa desbordada, que pide otro sitio y no más presas.
  if (wallsHurt) return 'horma';
  if (damsOver > 0) return 'gainezka';
  // Sin bosque de ribera, lo primero es ponerlo.
  if (forests === 0) return spare ? 'gehiago' : 'basoa';
  // Lejos del río, el agua es lluvia que baja por las calles y se queda en las hondonadas del casco.
  if (!byRiver) return 'hondonada';
  // La mitad o más de la vegetación está fuera del paso del agua.
  if (softDry * 2 >= soft) return 'lekua';
  if (soils > 0) {
    if (spare) return 'gehiago';
    // Lo último: un apoyo en la cabecera, si con bosque, suelo y todas las piezas ha faltado poco.
    if (dams === 0 && close) return 'presa';
  }
  // Con más lluvia, queda conectar las piezas de la cabecera al casco («paisaje esponja conectado»).
  return epoch === 'gaur' ? 'lekua' : 'klima';
}

/**
 * ¿Hay junto a los muros más casco mojado que sin piezas? Se compara celda a celda con la misma tormenta
 * sin piezas (en milímetros) y se descuenta lo que se ha secado ahí mismo.
 */
export function wallsHurt(
  pieces: readonly Piece[],
  peak: Uint16Array,
  without: Uint16Array,
  { n, sideM, urban }: { n: number; sideM: number; urban: Uint8Array },
): boolean {
  const walls = pieces.filter(({ type }) => type === 'horma');
  if (walls.length === 0) return false;
  const reach = WALL_REACH_M / sideM;
  let town = 0;
  let harm = 0;
  for (let i = 0; i < urban.length; i++) {
    if (!urban[i]) continue;
    town++;
    const wet = Number(peak[i] >= AFFECTED_DEPTH * 1000) - Number(without[i] >= AFFECTED_DEPTH * 1000);
    if (wet === 0) continue;
    const x = ((i % n) + 0.5) / n;
    const y = (Math.floor(i / n) + 0.5) / n;
    if (walls.some((wall) => Math.hypot(wall.x - x, wall.y - y) <= reach)) harm += wet;
  }
  return harm > town * WALL_HARM;
}
