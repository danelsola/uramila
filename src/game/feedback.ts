/** La única frase de la tarjeta final sobre cómo ha ido la partida. Sin dependencias del navegador. */
import type { StormReport } from '../sim/chronicle';
import type { Verdict } from './challenge';
import type { Aftereffect } from './downstream';
import type { Hint } from './hint';
import type { Finding } from './progress';

export interface Feedback {
  kind: 'basin' | 'hint' | 'effect' | 'finding' | 'upstream' | 'balance';
  /** Clave del texto y los valores de sus huecos. */
  key: string;
  values?: Record<string, string>;
}

export interface FeedbackFacts {
  /** Falta el mapa urbano: no hay porcentaje, pero sí algo que contar de las piezas. */
  noFigure: boolean;
  worse: boolean;
  verdict: Verdict | null;
  hint: Hint | null;
  effect: Aftereffect | null;
  finding: Finding | null;
  upstream: boolean;
  /** Cubeta cerrada con agua: la cifra sale alta porque el juego no conoce los sumideros. */
  basin: boolean;
  report: StormReport;
}

/** Parte del agua retenida desde la que se dice que las piezas han retenido una parte, o mucha. */
const SOME_HELD = 0.02;
const MUCH_HELD = 0.25;

/**
 * Qué se dice del agua retenida, sin contradecir nunca al marcador. Lo retenido se mide en todo el encuadre,
 * y puede ser mucho sin que el casco lo note: en Mutriku, unas piezas junto al Deba no cambian nada en el
 * pueblo. Por eso solo se habla de frenar el agua si la cifra baja, y de frenarla mucho, si se gana.
 */
function keptLine(held: number, verdict: Verdict): string {
  if (verdict === 'irabazi' && held >= MUCH_HELD) return 'atxikiAsko';
  if (verdict === 'irabazi' || verdict === 'gertu') return 'atxikiZati';
  return held >= SOME_HELD ? 'atxikiBestean' : 'atxikiGutxi';
}

/** Lo más importante que han hecho las piezas. Sin cifras de agua: es un juego, no una medición. */
function balance({ worse, verdict, report }: FeedbackFacts): Feedback | null {
  const { dams, damsOver, walls, wallsDiverting, soft, held } = report;
  const say = (key: string, values?: Record<string, string>): Feedback => ({ kind: 'balance', key: `jokoa.emaitza.balantzea.${key}`, values });
  const many = (count: number): string => (count > 1 ? 'k' : '');

  const wall = (): Feedback | null => {
    if (walls === 0) return null;
    if (wallsDiverting === 0) return say(`hormaLehor${many(walls)}`);
    // Solo se culpa a los muros si no hay presas que también puedan haber empeorado las cosas.
    return say(`${worse && dams === 0 ? 'hormaHerrira' : 'hormaBehera'}${many(wallsDiverting)}`);
  };
  const dam = (): Feedback | null => {
    if (dams === 0) return null;
    if (damsOver === 0) return say(`presaEutsi${many(dams)}`);
    return dams === 1 ? say('presaGainezka') : say('presakGainezka', { n: String(damsOver), m: String(dams) });
  };
  // Sin veredicto con el que comparar, no se dice nada del agua retenida.
  const kept = dams + soft > 0 && verdict ? say(keptLine(held, verdict)) : null;
  return worse ? (wall() ?? kept ?? dam()) : (kept ?? dam() ?? wall());
}

/**
 * Como mucho una frase, la que más ayuda a la siguiente partida: por qué se acumula tanta agua en una cubeta cerrada,
 * el muro que daña al propio pueblo, lo que se está viendo río abajo, la pista, lo descubierto por primera vez y, si no
 * hay nada de eso, el balance de las piezas.
 */
export function feedbackFor(facts: FeedbackFacts): Feedback | null {
  const { noFigure, verdict, hint, effect, finding, upstream, basin } = facts;
  // También sin piezas: explica la propia cifra, no la jugada.
  if (basin) return { kind: 'basin', key: 'jokoa.emaitza.haranItxia' };
  // Sin veredicto, la línea de la comparación ya dice qué han hecho las piezas.
  if (verdict === null) return noFigure ? balance(facts) : null;
  const tip: Feedback | null = hint && { kind: 'hint', key: `jokoa.emaitza.pista.${hint}` };
  if (tip && hint === 'horma') return tip;
  if (effect) return { kind: 'effect', key: `jokoa.emaitza.ondorioa.${effect}` };
  if (tip) return tip;
  if (finding) return { kind: 'finding', key: `jokoa.aurkikuntzak.${finding}` };
  if (upstream) return { kind: 'upstream', key: 'jokoa.emaitza.ibaiHandia' };
  return balance(facts);
}
