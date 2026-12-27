import { touchScreen } from '../config/app';
import { onLangChange, t } from './i18n';

/** Brújula: la aguja y la «N» señalan el norte de la maqueta según gira la cámara. */
export interface Compass {
  /** `bearing` en radianes: hacia dónde queda el norte en pantalla, en el sentido de las agujas del reloj. */
  turn: (bearing: number) => void;
}

/** Distancia de la «N» al centro, en unidades del dibujo. */
const LETTER_RADIUS = 15.5;

/** Lo que hay que mantener pulsada la brújula para volver al norte, en pantallas táctiles. */
const HOLD_MS = 500;

interface Turns {
  faceNorth: () => void;
  quarterTurn: () => void;
}

/**
 * Con ratón, pulsarla pone el norte arriba. En pantallas táctiles, un toque gira la maqueta un cuarto de
 * vuelta, que con un dedo no se puede hacer de otra forma, y mantenerla pulsada pone el norte arriba.
 */
export function createCompass({ faceNorth, quarterTurn }: Turns): Compass {
  const button = document.querySelector<HTMLButtonElement>('#compass')!;
  const dial = button.querySelector('.dial')!;
  const letter = button.querySelector('.north')!;

  let timer = 0;
  /** El toque largo ya ha hecho lo suyo: el clic que llega al soltar no cuenta. */
  let held = false;
  button.addEventListener('pointerdown', () => {
    held = false;
    clearTimeout(timer);
    if (!touchScreen.matches) return;
    timer = window.setTimeout(() => {
      held = true;
      faceNorth();
    }, HOLD_MS);
  });
  for (const type of ['pointerup', 'pointercancel', 'pointerleave']) {
    button.addEventListener(type, () => clearTimeout(timer));
  }
  // Mantener pulsado no debe abrir el menú del navegador.
  button.addEventListener('contextmenu', (event) => {
    if (touchScreen.matches) event.preventDefault();
  });
  button.addEventListener('click', (event) => {
    // El clic del teclado llega con detail 0 y nunca viene de un toque largo.
    if (held && event.detail !== 0) return;
    if (touchScreen.matches) quarterTurn();
    else faceNorth();
  });

  const name = (): void => {
    const key = `iparrorratza.${touchScreen.matches ? 'biratu' : 'iparralderantz'}`;
    button.dataset.i18nAria = key;
    button.title = t(key);
    button.setAttribute('aria-label', t(key));
  };
  name();
  onLangChange(name);
  touchScreen.addEventListener('change', name);

  let shown = NaN;
  return {
    turn: (bearing) => {
      if (Math.abs(bearing - shown) < 1e-3) return;
      shown = bearing;
      dial.setAttribute('transform', `rotate(${((bearing * 180) / Math.PI).toFixed(1)})`);
      // La letra va con la aguja, pero siempre derecha.
      const x = Math.sin(bearing) * LETTER_RADIUS;
      const y = -Math.cos(bearing) * LETTER_RADIUS;
      letter.setAttribute('transform', `translate(${x.toFixed(2)} ${y.toFixed(2)})`);
    },
  };
}
