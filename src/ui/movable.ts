/** Tarjeta que se puede apartar: arrastrando su cabecera, pulsando el tirador o con las flechas. */

/** Hueco mínimo hasta el borde de la pantalla. */
const EDGE = 8;
/** Píxeles que hay que mover el puntero para que cuente como arrastre. */
const DRAG_PX = 6;
const ARROW_PX = 32;
/** Sitio que se deja a la brújula cuando la tarjeta salta a la derecha. */
const COMPASS_PX = 72;
/** Desde aquí se considera que la tarjeta ya no está al pie. */
const LIFTED_PX = 40;

const ARROWS: Record<string, readonly [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

export interface Movable {
  /** La devuelve a su sitio. */
  reset: () => void;
  /** La baja al pie, en el lado que tenga más cerca: así plegada no pisa la maqueta. */
  dock: () => void;
}

export function makeMovable(card: HTMLElement, head: HTMLElement, grip: HTMLButtonElement): Movable {
  const area = card.parentElement!;
  const header = document.querySelector<HTMLElement>('.hud-top')!;
  /** Móvil en vertical: la tarjeta ocupa el ancho, así que el salto es de abajo arriba. */
  const upright = matchMedia('(max-width: 899px) and (min-height: 501px)');
  let x = 0;
  let y = 0;
  /** En el lado derecho cambia de sitio con su ancho, que no es el mismo plegada. */
  let right = false;

  const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value));
  const move = (nextX: number, nextY: number): void => {
    if (card.offsetWidth === 0) return;
    // Sitio de la tarjeta sin mover: offsetLeft y offsetTop no cuentan el desplazamiento.
    const base = area.getBoundingClientRect();
    const left = base.left + card.offsetLeft;
    const top = base.top + card.offsetTop;
    x = clamp(nextX, Math.min(0, EDGE - left), Math.max(0, innerWidth - EDGE - card.offsetWidth - left));
    y = clamp(nextY, Math.min(0, EDGE - top), Math.max(0, innerHeight - EDGE - card.offsetHeight - top));
    card.style.translate = x === 0 && y === 0 ? '' : `${x}px ${y}px`;
    card.dispatchEvent(new Event('cardmove'));
  };
  const glide = (nextX: number, nextY: number): void => {
    card.classList.add('gliding');
    move(nextX, nextY);
  };
  card.addEventListener('transitionend', () => card.classList.remove('gliding'));

  const far = (): number =>
    innerWidth - COMPASS_PX - card.offsetWidth - (area.getBoundingClientRect().left + card.offsetLeft);
  const toSide = (nextRight: boolean, nextY: number): void => {
    right = nextRight;
    glide(right ? far() : 0, nextY);
  };

  /** Alternativa a arrastrar: un toque la lleva al otro lado. */
  const jump = (): void => {
    if (upright.matches) {
      const top = area.getBoundingClientRect().top + card.offsetTop;
      glide(x, y < -LIFTED_PX ? 0 : header.getBoundingClientRect().bottom + EDGE - top);
    } else {
      toSide(x <= far() / 2, y);
    }
  };

  let from: { x: number; y: number; cardX: number; cardY: number } | null = null;
  let dragging = false;
  card.addEventListener('pointerdown', (event) => {
    dragging = false;
    const target = event.target as Element;
    const button = target.closest('button');
    if (event.button !== 0 || !event.isPrimary || !(head.contains(target) || target === card)) return;
    if (button && button !== grip) return;
    from = { x: event.clientX, y: event.clientY, cardX: x, cardY: y };
    card.classList.remove('gliding');
    (button ?? card).setPointerCapture(event.pointerId);
  });
  card.addEventListener('pointermove', (event) => {
    if (!from) return;
    const dx = event.clientX - from.x;
    const dy = event.clientY - from.y;
    dragging ||= Math.hypot(dx, dy) > DRAG_PX;
    card.classList.toggle('dragging', dragging);
    if (!dragging) return;
    right = false;
    move(from.cardX + dx, from.cardY + dy);
  });
  const end = (): void => {
    from = null;
    if (!card.classList.contains('dragging')) return;
    card.classList.remove('dragging');
    card.dispatchEvent(new Event('cardmove'));
  };
  card.addEventListener('pointerup', end);
  card.addEventListener('pointercancel', end);

  grip.addEventListener('click', (event) => {
    // El navegador también lanza un clic al terminar un arrastre; el del teclado llega con detail 0.
    if (event.detail === 0 || !dragging) jump();
  });
  grip.addEventListener('keydown', (event) => {
    const step = ARROWS[event.key];
    if (!step) return;
    // Sin esto, las flechas girarían además la maqueta.
    event.preventDefault();
    event.stopPropagation();
    right = false;
    move(x + step[0] * ARROW_PX, y + step[1] * ARROW_PX);
  });

  // Al plegarse, desplegarse o girar el móvil, sigue entera en pantalla.
  const keep = (): void => move(right ? far() : x, y);
  new ResizeObserver(keep).observe(card);
  addEventListener('resize', keep);

  return {
    reset: () => {
      right = false;
      move(0, 0);
    },
    dock: () => {
      if (x !== 0 || y !== 0) toSide(!upright.matches && x > far() / 2, 0);
    },
  };
}
