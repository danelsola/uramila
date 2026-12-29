import { compactView } from '../config/app';

/** Aire entre el objetivo y la tarjeta del pueblo. */
const BELOW_PX = 8;

/**
 * Dónde va el selector de año y lluvia. En PC, en la barra de abajo, justo antes del botón de la lluvia; en el móvil, en
 * el panel que abre su pastilla y, al hacer llover, en la cápsula de `rainSheet.ts`. Es siempre el mismo elemento: solo cambia
 * de sitio, y `docked` se lo dice a la hoja de estilo. Devuelve cómo dejarlo en el suyo.
 *
 * En PC, además, mide dónde acaba el objetivo, que ocupa una línea o dos según el ancho y el idioma: la tarjeta del pueblo
 * va justo debajo (`--below-goal`) y nunca lo tapa.
 */
export function dockChoices(): () => void {
  const app = document.querySelector<HTMLElement>('#app')!;
  const choices = document.querySelector<HTMLElement>('#choices')!;
  const panel = document.querySelector<HTMLElement>('#scenario-panel')!;
  const start = document.querySelector<HTMLElement>('#start')!;
  const settle = (): void => {
    const held = choices.contains(document.activeElement) ? (document.activeElement as HTMLElement) : null;
    app.classList.toggle('docked', !compactView.matches);
    if (compactView.matches) panel.prepend(choices);
    else start.before(choices);
    held?.focus({ preventScroll: true });
  };
  const scenario = document.querySelector<HTMLElement>('.scenario')!;
  new ResizeObserver(() => {
    const { bottom, height } = scenario.getBoundingClientRect();
    if (height > 0) app.style.setProperty('--below-goal', `${Math.round(bottom + BELOW_PX)}px`);
  }).observe(scenario);
  compactView.addEventListener('change', settle);
  settle();
  return settle;
}
