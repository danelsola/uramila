import { touchScreen } from '../config/app';

const STORAGE_KEY = 'ibaiari-keinuak';
/** Lo que se queda a la vista si nadie toca la maqueta. */
const SHOWN_MS = 5000;

const seen = (): boolean => {
  try {
    return localStorage.getItem(STORAGE_KEY) !== null;
  } catch {
    return false;
  }
};

const remember = (): void => {
  try {
    localStorage.setItem(STORAGE_KEY, '1');
  } catch {
    // Sin almacenamiento, la pista vuelve a salir en la siguiente visita.
  }
};

export interface GestureHint {
  /** Enseña la pista, si toca. */
  show: () => void;
  /** Ya se han explicado de otra forma: no hace falta. */
  skip: () => void;
}

/**
 * Pista de los gestos táctiles: una línea sobre la maqueta, solo en la primera visita y solo en pantallas
 * táctiles. No recibe toques; se va al tocar la maqueta o a los cinco segundos.
 */
export function createGestureHint(canvas: HTMLCanvasElement): GestureHint {
  const pill = document.querySelector<HTMLElement>('#gestures')!;
  let done = false;

  const show = (): void => {
    if (done || !touchScreen.matches) return;
    done = true;
    if (seen()) return;
    remember();
    pill.classList.add('show');
    const hide = (): void => {
      clearTimeout(timer);
      canvas.removeEventListener('pointerdown', hide);
      pill.classList.remove('show');
    };
    const timer = window.setTimeout(hide, SHOWN_MS);
    canvas.addEventListener('pointerdown', hide, { passive: true });
  };
  return {
    show,
    skip: () => {
      done = true;
      remember();
    },
  };
}
