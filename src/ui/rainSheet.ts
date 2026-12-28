import { compactView } from '../config/app';
import { keepFocus, returnFocus } from './dialog';

/**
 * Cápsula de la lluvia, solo en el móvil: al pulsar «Euria egin» se abre sobre la maqueta con el año, la lluvia y el botón que
 * la empieza. El selector es el mismo elemento de siempre (`#choices`): entra al abrirla y `settle` lo devuelve al cerrarla.
 */
export interface RainSheet {
  open: () => void;
  close: () => void;
}

export function createRainSheet(settle: () => void): RainSheet {
  const sheet = document.querySelector<HTMLDialogElement>('#rain-sheet')!;
  const start = document.querySelector<HTMLButtonElement>('#start')!;
  const choices = document.querySelector<HTMLElement>('#choices')!;
  const close = (): void => sheet.close();

  document.querySelector('#rain-close')!.addEventListener('click', close);
  // Todo lo que se ve es de `.rain-body`: si el toque es de la ventana, ha caído fuera.
  sheet.addEventListener('click', (event) => {
    if (event.target === sheet) close();
  });
  sheet.addEventListener('close', settle);
  keepFocus(sheet);
  returnFocus(sheet, () => start);

  /** En PC no hay cápsula: si la ventana se ensancha con ella abierta, se cierra. */
  const sync = (): void => {
    if (compactView.matches) start.setAttribute('aria-haspopup', 'dialog');
    else {
      start.removeAttribute('aria-haspopup');
      close();
    }
  };
  compactView.addEventListener('change', sync);
  sync();

  return {
    open: () => {
      if (sheet.open) return;
      document.querySelector('#rain-choices')!.append(choices);
      sheet.showModal();
      choices.querySelector<HTMLElement>("[aria-pressed='true']")?.focus({ preventScroll: true });
    },
    close,
  };
}
