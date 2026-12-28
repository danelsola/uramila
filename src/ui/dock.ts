import { compactView } from '../config/app';

/**
 * Dónde va el selector de año y lluvia. En PC, en la barra de abajo, justo antes del botón de la lluvia; en el móvil, en
 * el panel que abre su pastilla y, al hacer llover, en la cápsula de `rainSheet.ts`. Es siempre el mismo elemento: solo cambia
 * de sitio, y `docked` se lo dice a la hoja de estilo. Devuelve cómo dejarlo en el suyo.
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
  compactView.addEventListener('change', settle);
  settle();
  return settle;
}
