import { chipCorner, type Point } from '../game/touch';

/** Botones de la pieza que se está ajustando con el dedo: ponerla, girarla o quitarla. Van con ella por la maqueta. */
export interface DraftChip {
  /** Se abre junto a la pieza. `turnable`: solo presa y muro se giran. */
  open: (turnable: boolean) => void;
  close: () => void;
  /** ¿Cabe la pieza donde está? Si no, el botón de ponerla se apaga, pero al pulsarlo dice por qué. */
  setValid: (valid: boolean) => void;
  /** Mientras se arrastra la pieza, los botones se apartan. */
  setDragging: (dragging: boolean) => void;
  /** Sigue a la pieza: su sitio en la ventana y lo que ocupa, en píxeles. */
  follow: (piece: Point, radius: number) => void;
}

interface Actions {
  onConfirm: () => void;
  onTurn: () => void;
  onRemove: () => void;
}

const EDGE = 8;

export function createDraftChip({ onConfirm, onTurn, onRemove }: Actions): DraftChip {
  const chip = document.querySelector<HTMLElement>('#draft')!;
  const ring = document.querySelector<HTMLElement>('#draft-ring')!;
  const confirm = document.querySelector<HTMLButtonElement>('#draft-place')!;
  const turn = document.querySelector<HTMLButtonElement>('#draft-turn')!;
  const remove = document.querySelector<HTMLButtonElement>('#draft-remove')!;
  const app = document.querySelector<HTMLElement>('#app')!;
  confirm.addEventListener('click', onConfirm);
  turn.addEventListener('click', onTurn);
  remove.addEventListener('click', onRemove);

  /** Lo que dejan libre las barras: se mide al abrir y al cambiar la ventana, no en cada fotograma. */
  let area = { left: EDGE, right: innerWidth - EDGE, top: EDGE, bottom: innerHeight - EDGE };
  const measure = (): void => {
    if (chip.hidden) return;
    const box = (selector: string): DOMRect => document.querySelector(selector)!.getBoundingClientRect();
    const compass = box('#compass');
    const tray = [...document.querySelectorAll<HTMLElement>('.bar, .last, .storm')]
      .map((element) => element.getBoundingClientRect())
      .filter(({ width }) => width > 0);
    // En apaisado las piezas van en una columna a la derecha; en vertical, al pie.
    const beside = tray.filter(({ left }) => left > innerWidth / 2);
    const below = tray.filter(({ left }) => left <= innerWidth / 2);
    area = {
      left: EDGE,
      right: Math.min(innerWidth, ...beside.map(({ left }) => left)) - EDGE,
      top: compass.bottom + EDGE,
      bottom: Math.min(innerHeight, ...below.map(({ top }) => top)) - EDGE,
    };
  };
  new ResizeObserver(measure).observe(app);

  const place = (element: HTMLElement, x: number, y: number): void => {
    element.style.translate = `${x.toFixed(1)}px ${y.toFixed(1)}px`;
  };
  return {
    open: (turnable) => {
      chip.hidden = ring.hidden = false;
      turn.hidden = !turnable;
      measure();
    },
    close: () => {
      const focusInside = chip.contains(document.activeElement);
      chip.hidden = ring.hidden = true;
      // Con el teclado, los botones desaparecen: el foco vuelve a la maqueta.
      if (focusInside) document.querySelector<HTMLElement>('#maketa')!.focus({ preventScroll: true });
    },
    setValid: (valid) => {
      confirm.setAttribute('aria-disabled', String(!valid));
      ring.classList.toggle('denied', !valid);
    },
    setDragging: (dragging) => {
      chip.classList.toggle('away', dragging);
    },
    follow: (piece, radius) => {
      const corner = chipCorner(piece, radius, { width: chip.offsetWidth, height: chip.offsetHeight }, area);
      place(chip, corner.x, corner.y);
      place(ring, piece.x, piece.y);
      ring.style.setProperty('--radius', `${Math.max(26, radius + 6).toFixed(1)}px`);
    },
  };
}
