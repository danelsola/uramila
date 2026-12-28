/** Edificios que han salvado las piezas y la ola dorada que los recorre río abajo. Sin dependencias del navegador. */

/** Segundos: lo que espera a que se abra el plano, lo que tarda en bajar por el cauce y lo que brilla cada casa. */
export const WAVE = { wait: 0.35, travel: 1.35, pulse: 0.8 } as const;
export const WAVE_SECONDS = WAVE.wait + WAVE.travel + WAVE.pulse;

/** Los que se inundan sin piezas y con ellas quedan secos. */
export const savedBuildings = (without: readonly boolean[], mine: readonly boolean[]): boolean[] =>
  without.map((wet, k) => wet && !mine[k]);

/** Segundo en el que empieza a brillar cada edificio salvado, de aguas arriba a aguas abajo; null, los demás. */
export function waveStarts(saved: readonly boolean[], along: readonly number[]): (number | null)[] {
  const theirs = along.filter((_, k) => saved[k]);
  const first = Math.min(...theirs);
  const length = Math.max(...theirs) - first;
  return along.map((at, k) => (saved[k] ? WAVE.wait + (length > 0 ? (at - first) / length : 0) * WAVE.travel : null));
}

/** Brillo de un edificio, de 0 a 1, según el tiempo que lleva la ola: sube deprisa y se apaga despacio. */
export function glowAt(start: number | null, time: number): number {
  const t = start === null ? 0 : (time - start) / WAVE.pulse;
  if (t <= 0 || t >= 1) return 0;
  const force = t < 0.25 ? t / 0.25 : (1 - t) / 0.75;
  return force * force * (3 - 2 * force);
}
