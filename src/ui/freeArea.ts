/** Lo que dejan libre las barras y los botones, en píxeles de la ventana. */
export interface Area {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

const EDGE = 8;
/** Apartarse del centro cuenta más que bajar: mejor una fila más abajo que arriba y a un lado. */
const ASIDE = 3;
export const wholeWindow = (): Area => ({ left: EDGE, right: innerWidth - EDGE, top: EDGE, bottom: innerHeight - EDGE });

/**
 * Sitio para una caja de `wide` x `high` lo más arriba posible sin tocar nada de lo que hay: de entre los huecos, el que
 * menos la baja y menos la aparta de `middle`. Null si no cabe en ninguno.
 */
export function clearSpot(wide: number, high: number, middle: number, area: Area, taken: readonly Area[]): { left: number; top: number } | null {
  let best: { left: number; top: number; cost: number } | null = null;
  for (const top of [area.top, ...taken.map(({ bottom }) => bottom + EDGE)]) {
    if (top < area.top || top + high > area.bottom) continue;
    const beside = taken.filter((box) => box.top < top + high + EDGE && box.bottom + EDGE > top);
    const home = Math.max(area.left, Math.min(area.right - wide, middle - wide / 2));
    for (const left of [home, ...beside.flatMap((box) => [box.right + EDGE, box.left - EDGE - wide])]) {
      if (left < area.left || left + wide > area.right) continue;
      if (beside.some((box) => box.left < left + wide + EDGE && box.right + EDGE > left)) continue;
      const cost = top + ASIDE * Math.abs(left - home);
      if (!best || cost < best.cost) best = { left, top, cost };
    }
  }
  return best && { left: best.left, top: best.top };
}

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
