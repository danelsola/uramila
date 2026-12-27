import { GLOBAL_FORCING_SCALE, PEAKS, SOAK, type Rain, type Scenario } from './config.ts';

const smoothstep = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Subida hasta el segundo 16, meseta con un pulso en el 24 y descenso entre el 34 y el 44. */
function shape(t: number, floor: number): number {
  const rise = 0.15 + 0.85 * smoothstep(0, 16, t);
  const pulse = 1 + 0.15 * Math.exp(-(((t - 24) / 2.5) ** 2));
  const fall = 1 - (1 - floor) * smoothstep(34, 44, t);
  return rise * pulse * fall;
}

/** Lluvia persistente: constante de principio a fin, con un vaivén apenas perceptible. */
const steadyRain = (t: number): number =>
  (0.55 + 0.45 * smoothstep(0, 5, t)) * (0.96 + 0.04 * Math.cos(t / 3)) * (1 - smoothstep(52, 58, t));

/** Su río crece despacio, a medida que se satura toda la cuenca, y no baja hasta el final. */
const steadyRiver = (t: number): number =>
  (0.2 + 0.8 * smoothstep(6, 42, t)) * (1 - 0.4 * smoothstep(54, 60, t));

/** Intensidad de lluvia relativa al pico, entre 0 y 1. La usan también la animación y el sonido. */
export const rainShape = (rain: Rain, t: number): number =>
  rain === SOAK.rain ? steadyRain(t) : shape(t, 0);
const riverShape = (rain: Rain, t: number): number =>
  rain === SOAK.rain ? steadyRiver(t) : shape(t, 0.1);

/** Lluvia en m/s. */
export function rainRate(scenario: Scenario, t: number): number {
  const peak = PEAKS[scenario.epoch][scenario.rain].rain;
  return (rainShape(scenario.rain, t) * peak * GLOBAL_FORCING_SCALE) / 3.6e6;
}

/** Caudal de entrada del Artibai en m³/s. */
export function inflow(scenario: Scenario, t: number): number {
  return riverShape(scenario.rain, t) * PEAKS[scenario.epoch][scenario.rain].inflow * GLOBAL_FORCING_SCALE;
}

/** Caudal relativo al pico, entre 0 y 1. */
export const inflowShape = (rain: Rain, t: number): number => Math.min(1, riverShape(rain, t));
