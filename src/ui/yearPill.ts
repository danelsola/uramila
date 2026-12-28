import type { Side } from '../game/blink';
import { isLowView } from '../config/app';
import { clearSpot, wholeWindow } from './freeArea';
import { setText } from './i18n';

/**
 * Etiqueta grande del año que enseña la maqueta mientras parpadea entre Gaur y 2100. No recoge toques, y los lectores de
 * pantalla no la leen: la tarjeta ya dice las dos cifras.
 */
export interface YearPill {
  /** Enseña un año al instante; null la apaga poco a poco. */
  show: (side: Side | null) => void;
}

/** Lo que nunca puede tapar: el logotipo, los botones de arriba, la brújula y la tarjeta. */
const KEEP_CLEAR = '.hud-top :is(h1, p, button), #explorer, #compass, #result';

export function createYearPill(): YearPill {
  const pill = document.querySelector<HTMLElement>('#year')!;
  const card = document.querySelector<HTMLElement>('#result')!;
  let shown = false;
  const place = (): void => {
    if (!shown) return;
    const taken = [...document.querySelectorAll<HTMLElement>(KEEP_CLEAR)]
      .filter((element) => element.checkVisibility({ visibilityProperty: true }))
      .map((element) => element.getBoundingClientRect())
      .filter(({ width, height }) => width > 1 && height > 1);
    // En el móvil apaisado la tarjeta ocupa un lado y la maqueta se centra en el otro.
    const { left, right, height } = card.getBoundingClientRect();
    const beside = isLowView(innerWidth, innerHeight) && height > innerHeight / 2;
    const middle = !beside ? innerWidth / 2 : left > innerWidth - right ? left / 2 : (right + innerWidth) / 2;
    const spot = clearSpot(pill.offsetWidth, pill.offsetHeight, middle, wholeWindow(), taken);
    if (spot) pill.style.translate = `${spot.left.toFixed(1)}px ${spot.top.toFixed(1)}px`;
  };
  // La tarjeta crece cuando llega la cifra sin piezas.
  const watcher = new ResizeObserver(place);
  watcher.observe(document.querySelector('#app')!);
  watcher.observe(card);
  return {
    show: (side) => {
      const opening = side !== null && !shown;
      shown = side !== null;
      pill.classList.toggle('show', shown);
      // Al apagarse conserva el último año.
      if (side === null) return;
      pill.dataset.side = side;
      setText(pill, `jokoa.${side}`);
      if (opening) place();
    },
  };
}
