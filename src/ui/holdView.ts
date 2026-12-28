/** Botón «sin piezas»: mantenerlo pulsado enseña el antes un momento; un toque corto o el teclado lo dejan fijo. */

/** Hasta aquí cuenta como toque corto, en milisegundos. */
export const TAP_MS = 280;
/** Un clic que llega hasta aquí después de soltar es el de ese mismo gesto. */
const SAME_GESTURE_MS = 700;

export interface HoldView {
  /** Empieza a pulsar: se ve al instante. */
  press: (now: number) => void;
  /** Suelta encima del botón. */
  release: (now: number) => void;
  /** El puntero se sale o el sistema corta el gesto. */
  cancel: () => void;
  /** Clic; `keyboard` si no viene de un puntero (`detail` 0). */
  click: (now: number, keyboard: boolean) => void;
}

/** `peek` cambia la maqueta al instante y nada más; `fix` la deja en la vista sin piezas. */
export function createHoldView(peek: (withPieces: boolean) => void, fix: () => void): HoldView {
  let since: number | null = null;
  let released = -Infinity;
  return {
    press: (now) => {
      if (since !== null) return;
      since = now;
      peek(false);
    },
    release: (now) => {
      if (since === null) return;
      const tap = now - since <= TAP_MS;
      since = null;
      released = now;
      if (tap) fix();
      else peek(true);
    },
    cancel: () => {
      if (since === null) return;
      since = null;
      peek(true);
    },
    click: (now, keyboard) => {
      if (keyboard || now - released > SAME_GESTURE_MS) fix();
    },
  };
}

/** Conecta un botón con sus gestos. */
export function connectHold(button: HTMLButtonElement, view: HoldView): void {
  let finger: number | null = null;
  button.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || button.disabled || finger !== null) return;
    finger = event.pointerId;
    // Un dedo queda capturado por lo que toca, que puede ser el texto del botón: sin soltarlo, no se sabría cuándo se sale.
    const touched = event.target as Element;
    if (touched.hasPointerCapture(finger)) touched.releasePointerCapture(finger);
    view.press(event.timeStamp);
  });
  const end = (go: (event: PointerEvent) => void) => (event: PointerEvent): void => {
    if (event.pointerId !== finger) return;
    finger = null;
    go(event);
  };
  button.addEventListener('pointerup', end((event) => view.release(event.timeStamp)));
  for (const type of ['pointerleave', 'pointercancel'] as const) button.addEventListener(type, end(view.cancel));
  button.addEventListener('click', (event) => view.click(event.timeStamp, event.detail === 0));
  // Mantener el dedo no debe abrir el menú del navegador.
  button.addEventListener('contextmenu', (event) => event.preventDefault());
}
