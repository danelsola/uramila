import { Raycaster, Vector2, Vector3, type PerspectiveCamera } from 'three';
import { touchScreen } from '../config/app';
import type { GroundSurface, MapPoint } from '../terrain/ground';
import { keyIsTaken } from '../ui/keys';
import { isPan, type Point } from './touch';

/** Movimiento máximo, en píxeles, para que un toque no cuente como arrastre. */
const TAP_PX = 8;
const SIGHT_SPEED = 0.16;

export interface PlacementHandlers {
  isPlacing: () => boolean;
  /** La pieza en la mano pasa por este punto; null si sale de la maqueta. */
  onHover: (point: MapPoint | null) => void;
  /** Toque o clic sobre la maqueta. */
  onTap: (point: MapPoint | null) => void;
  /** Lo mismo con el dedo en una pantalla táctil: ahí la pieza no se pone, se queda para ajustarla. */
  onTouch: (point: MapPoint | null, finger: Point) => void;
  /** ¿Agarra este dedo la pieza que se está ajustando? Entonces la arrastra a ella y no a la maqueta. */
  onGrab: (finger: Point) => boolean;
  onDrag: (finger: Point) => void;
  onDrop: () => void;
  /** ¿Hay una pieza que se pueda girar? */
  canTurn: () => boolean;
  /** Mayús + rueda: un paso de giro en un sentido u otro. */
  onTurn: (steps: 1 | -1) => void;
}

export interface Placement {
  /** Punto de la maqueta bajo una posición de la ventana, o null. */
  pointAt: (clientX: number, clientY: number) => MapPoint | null;
  /** Mueve la mira con las flechas. Devuelve el punto nuevo, o null si no se mueve. */
  stepSight: (dt: number) => MapPoint | null;
  sight: MapPoint;
  releaseKeys: () => void;
}

/** Punteros y teclado sobre la maqueta. Los gestos de cámara los atiende OrbitControls. */
export function createPlacement(
  canvas: HTMLCanvasElement,
  camera: PerspectiveCamera,
  ground: () => GroundSurface | null,
  handlers: PlacementHandlers,
): Placement {
  const raycaster = new Raycaster();
  const pointAt = (clientX: number, clientY: number): MapPoint | null => {
    const rect = canvas.getBoundingClientRect();
    raycaster.setFromCamera(
      new Vector2(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        1 - ((clientY - rect.top) / rect.height) * 2,
      ),
      camera,
    );
    return ground()?.raycast(raycaster.ray) ?? null;
  };

  const pointers = new Set<number>();
  let start = { x: 0, y: 0 };
  /** El gesto actual ya es de cámara: no coloca nada al soltar. */
  let gesture = false;

  /** En una pantalla táctil, un dedo desplaza la maqueta salvo que agarre la pieza que se está ajustando. */
  const pans = (event: PointerEvent): boolean => event.pointerType === 'touch' && touchScreen.matches;
  const fingerOf = ({ clientX, clientY }: PointerEvent): Point => ({ x: clientX, y: clientY });
  /** El dedo que arrastra la pieza. Los demás que lleguen mientras tanto no cuentan. */
  let dragger: number | null = null;

  // En fase de captura, para decidir antes que OrbitControls si el dedo mueve la pieza o la maqueta.
  canvas.addEventListener(
    'pointerdown',
    (event) => {
      if (dragger !== null || pointers.size > 0 || !pans(event) || !handlers.onGrab(fingerOf(event))) return;
      dragger = event.pointerId;
      canvas.setPointerCapture(event.pointerId);
    },
    { capture: true },
  );
  canvas.addEventListener('pointerdown', (event) => {
    if (dragger !== null) return;
    pointers.add(event.pointerId);
    if (pointers.size > 1) {
      gesture = true;
      handlers.onHover(null);
      return;
    }
    gesture = event.button !== 0;
    start = { x: event.clientX, y: event.clientY };
    if (!pans(event) && event.pointerType !== 'mouse' && handlers.isPlacing()) {
      handlers.onHover(pointAt(event.clientX, event.clientY));
    }
  });
  canvas.addEventListener('pointermove', (event) => {
    if (pans(event)) {
      if (event.pointerId === dragger) handlers.onDrag(fingerOf(event));
      else if (isPan(start, fingerOf(event))) gesture = true;
      return;
    }
    if (dragger !== null) return;
    const moved = Math.hypot(event.clientX - start.x, event.clientY - start.y) > TAP_PX;
    const mouse = event.pointerType === 'mouse';
    if (pointers.size > 0 && moved && (mouse || !handlers.isPlacing())) gesture = true;
    if (!handlers.isPlacing() || pointers.size > 1) return;
    if (pointers.size === 0 || !gesture) {
      handlers.onHover(pointAt(event.clientX, event.clientY));
    }
  });
  const release = (event: PointerEvent): void => {
    if (event.pointerId === dragger) {
      dragger = null;
      handlers.onDrop();
      return;
    }
    const known = pointers.delete(event.pointerId);
    if (known && pointers.size === 0 && !gesture && event.type === 'pointerup') {
      const point = pointAt(event.clientX, event.clientY);
      if (pans(event)) handlers.onTouch(point, fingerOf(event));
      else handlers.onTap(point);
    }
    if (event.pointerType !== 'mouse') handlers.onHover(null);
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('pointerleave', () => handlers.onHover(null));
  // Tras un toque el navegador inventa un clic, que caería en los botones que acaban de salir junto a la pieza.
  canvas.addEventListener(
    'touchend',
    (event) => {
      if (touchScreen.matches && event.cancelable) event.preventDefault();
    },
    { passive: false },
  );

  // En fase de captura, para llegar antes que el zoom de OrbitControls.
  let rolled = 0;
  canvas.addEventListener(
    'wheel',
    (event) => {
      if (!event.shiftKey || !handlers.canTurn()) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      // Con Mayús, algunos navegadores informan del giro en horizontal.
      const lines = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 33 : 1;
      rolled += (event.deltaY || event.deltaX) * lines;
      if (Math.abs(rolled) < 60) return;
      handlers.onTurn(rolled > 0 ? 1 : -1);
      rolled = 0;
    },
    { capture: true, passive: false },
  );

  const held = new Set<string>();
  addEventListener('keydown', (event) => {
    if (!event.key.startsWith('Arrow') || !handlers.isPlacing() || keyIsTaken(event)) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    held.add(event.key);
    event.preventDefault();
  });
  addEventListener('keyup', (event) => held.delete(event.key));
  addEventListener('blur', () => held.clear());

  const forward = new Vector3();
  const placement: Placement = {
    pointAt,
    sight: { x: 0.5, y: 0.5 },
    releaseKeys: () => held.clear(),
    stepSight: (dt) => {
      const right = Number(held.has('ArrowRight')) - Number(held.has('ArrowLeft'));
      const ahead = Number(held.has('ArrowUp')) - Number(held.has('ArrowDown'));
      if (right === 0 && ahead === 0) return null;
      // Las flechas siguen la vista: arriba es alejarse de la cámara.
      camera.getWorldDirection(forward);
      forward.y = 0;
      forward.normalize();
      const limit = (v: number): number => Math.min(0.985, Math.max(0.015, v));
      const { x, y } = placement.sight;
      placement.sight = {
        x: limit(x + (forward.x * ahead - forward.z * right) * SIGHT_SPEED * dt),
        y: limit(y + (forward.z * ahead + forward.x * right) * SIGHT_SPEED * dt),
      };
      return placement.sight;
    },
  };
  return placement;
}
