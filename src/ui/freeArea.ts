/** Lo que dejan libre las barras y los botones, en píxeles de la ventana. */
export interface Area {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

const EDGE = 8;
export const wholeWindow = (): Area => ({ left: EDGE, right: innerWidth - EDGE, top: EDGE, bottom: innerHeight - EDGE });

/** Se mide una vez al abrir algo y al cambiar la ventana, no en cada fotograma. */
export function freeArea(): Area {
  const box = (selector: string): DOMRect => document.querySelector(selector)!.getBoundingClientRect();
  const compass = box('#compass');
  const tray = [...document.querySelectorAll<HTMLElement>('.bar, .last, .storm')]
    .map((element) => element.getBoundingClientRect())
    .filter(({ width }) => width > 0);
  // En apaisado las piezas van en una columna a la derecha; en vertical, al pie.
  const beside = tray.filter(({ left }) => left > innerWidth / 2);
  const below = tray.filter(({ left }) => left <= innerWidth / 2);
  // En PC la brújula va abajo: por arriba, el sitio lo marca el aviso de la tormenta.
  const above = compass.top < innerHeight / 2 ? compass : box('#toast');
  return {
    left: EDGE,
    right: Math.min(innerWidth, ...beside.map(({ left }) => left)) - EDGE,
    top: above.bottom + EDGE,
    bottom: Math.min(innerHeight, ...below.map(({ top }) => top)) - EDGE,
  };
}
