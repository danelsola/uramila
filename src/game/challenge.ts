/** Reto de cada localidad: cuánto se pide reducir la inundación y por qué. Sin dependencias del navegador. */
import type { Epoch } from '../sim/config';

/** Por qué el reto es como es; cada motivo tiene su frase en `jokoa.fitxa.zergatik`. */
export type Reason = 'euria' | 'hiria' | 'hiriLaua' | 'bokalea' | 'haranHandia' | 'harana' | 'lautada';

export interface Challenge {
  /** Parte de la inundación que hay que evitar en el escenario con el que se entra. */
  cut: number;
  reason: Reason;
  /** Ondarroa, con sus objetivos propios. */
  home: boolean;
}

export interface TownFacts {
  home: boolean;
  /** Río o encuadre grande. */
  big: boolean;
  /** Cuenca de todos los ríos que entran en el encuadre. */
  km2: number;
  /** Parte del encuadre que ocupa el casco. */
  urban: number;
  /** ¿Hay mar o ría en el encuadre? */
  sea: boolean;
  /** Pendiente media del terreno. */
  slope: number;
}

/**
 * Parte de la inundación que se pide evitar en 251 municipios, igual en las tres épocas: la dificultad ya
 * crece con la propia inundación. Antes iba del 15 al 30 % según la época y el tamaño del río, y dos pueblos
 * vecinos podían tener objetivos muy distintos sin que se viera por qué. Con el 18 y el 20 %, Asparrena no se
 * superaba en 2050 y 2100 con bosque arriba y suelo en el casco. Comprobado el 27/12/2026 (véase el README).
 */
const CUT = 0.15;
/** Los de Ondarroa, por época, con su calibración manual. */
const HOME_CUTS: Record<Epoch, number> = { gaur: 0.15, e2050: 0.22, e2100: 0.3 };
/** Con menos inundación que esta, en %, ya queda poco que quitar y nunca se pide más de `SMALL_CUT`. */
const SMALL = 5;
const SMALL_CUT = 0.2;
const CITY_URBAN = 0.25;
const FLAT_SLOPE = 0.08;

function reasonFor({ big, km2, urban, sea, slope }: TownFacts): Reason {
  if (km2 === 0) return 'euria';
  if (big && urban >= CITY_URBAN) return slope < FLAT_SLOPE ? 'hiriLaua' : 'hiria';
  if (sea) return 'bokalea';
  if (slope < FLAT_SLOPE) return 'lautada';
  return big ? 'haranHandia' : 'harana';
}

export const challengeFor = (facts: TownFacts): Challenge => ({
  cut: facts.home ? HOME_CUTS.gaur : CUT,
  reason: reasonFor(facts),
  home: facts.home,
});

/** Décima de punto: la precisión con la que se juega y la mayor que se enseña. */
export const tenth = (percent: number): number => Math.round(percent * 10) / 10;

/** Cambio en puntos porcentuales, restando las cifras que se leen: así la cuenta siempre cuadra en pantalla. */
export const pointsBetween = (from: number, to: number): number => tenth(tenth(to) - tenth(from));

/** Porcentaje máximo para superar la casilla, a la décima y sobre la inundación real sin piezas. */
export const goalFor = (baseline: number, epoch: Epoch, home = false): number => {
  const asked = home ? HOME_CUTS[epoch] : CUT;
  const cut = baseline < SMALL ? Math.min(SMALL_CUT, asked) : asked;
  // En inundaciones mínimas, dejarlo todo igual no puede bastar.
  return Math.max(0, Math.min(tenth(baseline * (1 - cut)), tenth(tenth(baseline) - 0.1)));
};

/** Se decide a la décima, la misma precisión que se lee en pantalla. */
export const isWon = (percent: number, baseline: number, pieces: number, epoch: Epoch, home: boolean): boolean =>
  pieces > 0 && percent < baseline && tenth(percent) <= goalFor(baseline, epoch, home);

/** Cómo ha ido la partida respecto al objetivo: conseguido, cerca o sin mejora apreciable. */
export type Verdict = 'irabazi' | 'gertu' | 'urrun';

/** Mejora que ya merece un «estás cerca»: una de las dos, sobre los valores reales. */
const CLOSE_CUT = 0.1;
const CLOSE_POINTS = 0.3;

/** Veredicto de una partida con piezas, o null si no había nada que reducir. */
export function verdictOf(percent: number, baseline: number, epoch: Epoch, home: boolean): Verdict | null {
  if (tenth(baseline) === 0) return null;
  if (isWon(percent, baseline, 1, epoch, home)) return 'irabazi';
  const saved = baseline - percent;
  // Si en pantalla no baja ni una décima, no se puede decir que esté cerca.
  if (pointsBetween(baseline, percent) >= 0) return 'urrun';
  return saved >= CLOSE_POINTS || saved >= baseline * CLOSE_CUT ? 'gertu' : 'urrun';
}

/** Ni una celda del casco inundada, con piezas y sin ellas. Con un poco de agua, aunque se lea 0,0, el pueblo queda «casi seco». */
export const isDry = (percent: number | null, baseline: number | null | undefined): boolean => percent === 0 && baseline === 0;

/** ¿Han empeorado las piezas la inundación? Se mira en las cifras que se leen, para no contradecirlas. */
export const isWorse = (percent: number, baseline: number): boolean => pointsBetween(baseline, percent) > 0;
