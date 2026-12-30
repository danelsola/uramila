/** Reto de cada localidad: cuánto se pide reducir la inundación y por qué. Sin dependencias del navegador. */

/** Por qué el reto es como es; cada motivo tiene su frase en `jokoa.fitxa.zergatik`. */
export type Reason = 'euria' | 'hiria' | 'hiriLaua' | 'bokalea' | 'haranHandia' | 'harana' | 'lautada';

export interface Challenge {
  /** Parte de la inundación que hay que evitar en el escenario con el que se entra. */
  cut: number;
  reason: Reason;
}

export interface TownFacts {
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
 * Parte de la inundación que se pide evitar, igual en los 252 municipios y en las tres épocas: la dificultad ya
 * crece con la propia inundación. Antes iba del 15 al 30 % según la época y el tamaño del río, y dos pueblos
 * vecinos podían tener objetivos muy distintos sin que se viera por qué. Con el 18 y el 20 %, Asparrena no se
 * superaba en 2050 y 2100 con bosque arriba y suelo en el casco (véase el README).
 */
const CUT = 0.15;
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
  cut: CUT,
  reason: reasonFor(facts),
});

/** Décima de punto: la precisión con la que se juega y la mayor que se enseña. */
export const tenth = (percent: number): number => Math.round(percent * 10) / 10;

/** Cambio en puntos porcentuales, restando las cifras que se leen: así la cuenta siempre cuadra en pantalla. */
export const pointsBetween = (from: number, to: number): number => tenth(tenth(to) - tenth(from));

/** Porcentaje máximo para superar la casilla, a la décima y sobre la inundación real sin piezas. */
export const goalFor = (baseline: number): number =>
  // En inundaciones mínimas, dejarlo todo igual no puede bastar.
  Math.max(0, Math.min(tenth(baseline * (1 - CUT)), tenth(tenth(baseline) - 0.1)));

/** Se decide a la décima, la misma precisión que se lee en pantalla. */
export const isWon = (percent: number, baseline: number, pieces: number): boolean =>
  pieces > 0 && percent < baseline && tenth(percent) <= goalFor(baseline);

/** Cómo ha ido la partida respecto al objetivo: conseguido, cerca o sin mejora apreciable. */
export type Verdict = 'irabazi' | 'gertu' | 'urrun';

/** Mejora que ya merece un «estás cerca»: una de las dos, sobre los valores reales. */
const CLOSE_CUT = 0.1;
const CLOSE_POINTS = 0.3;

/** Veredicto de una partida con piezas, o null si no había nada que reducir. */
export function verdictOf(percent: number, baseline: number): Verdict | null {
  if (tenth(baseline) === 0) return null;
  if (isWon(percent, baseline, 1)) return 'irabazi';
  const saved = baseline - percent;
  // Si en pantalla no baja ni una décima, no se puede decir que esté cerca.
  if (pointsBetween(baseline, percent) >= 0) return 'urrun';
  return saved >= CLOSE_POINTS || saved >= baseline * CLOSE_CUT ? 'gertu' : 'urrun';
}

/** Ni una celda del casco inundada, con piezas y sin ellas. Con un poco de agua, aunque se lea 0,0, el pueblo queda «casi seco». */
export const isDry = (percent: number | null, baseline: number | null | undefined): boolean => percent === 0 && baseline === 0;

/** ¿Han empeorado las piezas la inundación? Se mira en las cifras que se leen, para no contradecirlas. */
export const isWorse = (percent: number, baseline: number): boolean => pointsBetween(baseline, percent) > 0;
