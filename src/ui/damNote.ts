import type { ResourceId } from '../game/learnMore';
import { keepFocus, returnFocus } from './dialog';
import { articles } from './i18n';

const STORAGE_KEY = 'ibaiari-presa';
const ARTICLE: ResourceId = 'egurra';

/**
 * Ventanita que cuenta, la primera vez que se elige la presa de madera, que no es una de hormigón. Sale una sola vez por
 * navegador y se cierra con su botón, con Esc o tocando fuera; la presa sigue en la mano. Devuelve cómo pedirla.
 */
export function createDamNote(): () => void {
  const note = document.querySelector<HTMLDialogElement>('#dam-note')!;
  const done = document.querySelector<HTMLButtonElement>('#dam-note-done')!;
  document.querySelector<HTMLAnchorElement>('#dam-note-link')!.href = articles().estekak.find(({ id }) => id === ARTICLE)!.url;
  let opener: HTMLElement | null = null;
  /** Sin almacenamiento, al menos no se repite en la misma visita. */
  let shown = false;
  try {
    shown = localStorage.getItem(STORAGE_KEY) !== null;
  } catch {
    // Se queda en que aún no ha salido.
  }

  done.addEventListener('click', () => note.close());
  // Todo lo que se ve es de `.dam-note-body`: si el toque es de la ventana, ha caído fuera.
  note.addEventListener('click', (event) => {
    if (event.target === note) note.close();
  });
  keepFocus(note);
  returnFocus(note, () => opener);

  return () => {
    if (shown) return;
    shown = true;
    try {
      localStorage.setItem(STORAGE_KEY, '1');
    } catch {
      // Volverá a salir en la siguiente visita.
    }
    opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    note.showModal();
    done.focus({ preventScroll: true });
  };
}
