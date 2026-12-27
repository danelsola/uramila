import { covering } from './titleScreen';

const TEXT_FIELD = 'input, textarea, select';

const isTextField = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement && (target.isContentEditable || target.closest(TEXT_FIELD) !== null);

/**
 * ¿La tecla es de una ventana abierta o de un campo de texto? Entonces los atajos globales no la tocan.
 * Se mira también `event.target`: el buscador se cierra con Esc o Intro antes de que la tecla llegue a
 * `window`, y para entonces ya no hay ventana abierta ni foco en el campo.
 */
export const keyIsTaken = (event: KeyboardEvent): boolean =>
  covering() !== null || isTextField(event.target) || isTextField(document.activeElement);
