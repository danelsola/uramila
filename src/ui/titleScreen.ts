/** Portada: un velo sobre la maqueta viva. Mientras está abierta, el juego espera debajo. */
export interface TitleScreen {
  isOpen: () => boolean;
  open: () => void;
  close: () => void;
  /** Avisa al abrirse y al cerrarse. */
  onToggle: (listener: (open: boolean) => void) => void;
}

/** Ventana o portada que tapa el juego, si la hay. Las dos lanzan `close` al cerrarse. */
export const covering = (): Element | null => document.querySelector('dialog[open], #title-screen.open');

export function createTitleScreen(): TitleScreen {
  const app = document.querySelector<HTMLElement>('#app')!;
  const screen = document.querySelector<HTMLElement>('#title-screen')!;
  const play = document.querySelector<HTMLButtonElement>('#play')!;
  const canvas = document.querySelector<HTMLCanvasElement>('#maketa')!;
  const listeners: ((open: boolean) => void)[] = [];
  const isOpen = (): boolean => screen.classList.contains('open');

  const toggle = (open: boolean): void => {
    screen.classList.toggle('open', open);
    app.classList.toggle('titled', open);
    canvas.inert = open;
    for (const listener of listeners) listener(open);
  };
  const close = (): void => {
    if (!isOpen()) return;
    const focusInside = screen.contains(document.activeElement);
    toggle(false);
    screen.dispatchEvent(new Event('close'));
    if (!focusInside) return;
    // Se sigue por el primer paso del juego o de la guía, si está a la vista.
    const next = document.querySelector<HTMLElement>(app.classList.contains('touring') ? '#town-pill' : '#see-risk');
    (next?.offsetParent ? next : canvas).focus({ preventScroll: true });
  };
  const open = (): void => {
    if (isOpen()) return;
    toggle(true);
    screen.scrollTop = 0;
  };

  play.addEventListener('click', close);
  document.querySelector('#home')!.addEventListener('click', () => {
    open();
    play.focus({ preventScroll: true });
  });

  return { isOpen, open, close, onToggle: (listener) => void listeners.push(listener) };
}
