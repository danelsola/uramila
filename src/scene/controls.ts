import { MathUtils, PerspectiveCamera, Spherical, TOUCH, Vector3 } from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { BASE_Y, MODEL_SIZE, isDesktopView, reducedMotion } from '../config/app';
import { HOME_AZIMUTH } from '../town/scale';
import { keyIsTaken } from '../ui/keys';
import { VIEW_SHIFT_PX } from './stage';

const TARGET = new Vector3(0, -0.1, 0);
/** Altura de la cámara sobre el horizonte. */
export const VIEW_TILT = MathUtils.degToRad(42);
/** Duración del reencuadre al cambiar de localidad. */
const REFRAME_SECONDS = 0.25;
/** Duración del giro hacia el norte. */
const NORTH_SECONDS = 0.7;
/** Franja inferior que ocupa la barra. */
const BUTTON_ZONE_PX = 100;
/** En escritorio la vista inicial se acerca un 19 % respecto al encuadre completo. */
const DESKTOP_CLOSER = 0.81;
/** Portada: giro lento alrededor de la maqueta, en radianes por segundo. */
const DRIFT_SPEED = MathUtils.degToRad(2.2);
/** En la portada la maqueta va más cerca; en vertical se sale por los lados, para que llene la pantalla. */
const DRIFT_CLOSER = { wide: 0.8, tall: 0.62 };
/** Regreso de la portada al punto de vista del juego. */
const RETURN_SECONDS = 1.1;
const PAN_LIMIT = MODEL_SIZE * 0.42;

/** Hacia dónde queda la cámara. El giro va en grados, desde el norte hacia el este. */
const directionFrom = (azimuth: number): Vector3 => {
  const angle = MathUtils.degToRad(azimuth);
  return new Vector3(
    Math.cos(VIEW_TILT) * Math.sin(angle),
    Math.sin(VIEW_TILT),
    -Math.cos(VIEW_TILT) * Math.cos(angle),
  );
};

/** Punto de vista de una localidad: giro en grados y altura del borde de la maqueta. */
export interface View {
  azimuth: number;
  rim: number;
}

export interface CameraRig {
  /** Avanza teclado y amortiguación. Devuelve true si la cámara se ha movido. */
  update: (dt: number) => boolean;
  /** Reajusta los límites tras cambiar el tamaño de la ventana. */
  refit: () => void;
  /** Lleva la cámara al punto de vista de una localidad, con un movimiento breve si se pide. */
  frameTown: (view: View, glide: boolean) => void;
  /** Giro de la cámara, en radianes: 0 mira al norte y crece hacia el este. Es lo que gira el norte en pantalla. */
  bearing: () => number;
  /** Gira la cámara hasta dejar el norte arriba, sin cambiar ni la altura ni la distancia. */
  faceNorth: () => void;
  /**
   * Con una pieza en la mano, un dedo y las flechas mueven la pieza; dos dedos, la rueda y el
   * ratón siguen moviendo la cámara.
   */
  setPlacing: (placing: boolean) => void;
  /** Portada: la cámara rodea despacio la maqueta y, al acabar, vuelve a donde estaba. */
  setDrift: (drifting: boolean) => void;
  /** Mientras haya una pieza que girar, la tecla R es suya y no recoloca la cámara. */
  setTurning: (turning: boolean) => void;
}

export function createCameraRig(
  camera: PerspectiveCamera,
  canvas: HTMLCanvasElement,
  isBlocked: () => boolean,
): CameraRig {
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.screenSpacePanning = false;
  controls.rotateSpeed = 0.7;
  controls.minPolarAngle = MathUtils.degToRad(8);
  controls.maxPolarAngle = MathUtils.degToRad(80);

  let view: View = { azimuth: HOME_AZIMUTH, rim: 0.8 };
  let direction = directionFrom(view.azimuth);
  /** Movimiento en curso: posiciones relativas al centro de giro, y el centro del que sale y al que va. */
  let glide: { from: Vector3; to: Vector3; target: Vector3; goal: Vector3; seconds: number; time: number } | null = null;

  let drifting = false;
  /** Dónde había dejado la cámara el jugador al abrir la portada, si la había movido. */
  let left: { offset: Vector3; target: Vector3 } | null = null;

  let touched = false;
  controls.addEventListener('start', () => {
    touched = true;
    glide = null;
  });

  /** Distancia mínima a la que toda la maqueta cabe en pantalla. */
  const fitDistance = (): number => {
    const half = MODEL_SIZE / 2 + 0.15;
    const tanY = Math.tan(MathUtils.degToRad(camera.fov / 2));
    const limitX = tanY * camera.aspect * 0.96;
    // Hueco entre el borde superior y el botón, contando con el desplazamiento de la vista.
    const halfHeight = canvas.clientHeight / 2;
    const limitTop = tanY * Math.max(0.4, 1 - (VIEW_SHIFT_PX + 20) / halfHeight);
    const limitBottom = tanY * Math.max(0.4, 1 - (BUTTON_ZONE_PX - VIEW_SHIFT_PX) / halfHeight);
    const forward = direction.clone().negate();
    const right = new Vector3().crossVectors(forward, camera.up).normalize();
    const up = new Vector3().crossVectors(right, forward);
    let distance = 0;
    for (const x of [-half, half]) {
      for (const y of [BASE_Y, view.rim]) {
        for (const z of [-half, half]) {
          const corner = new Vector3(x, y, z).sub(TARGET);
          const depth = corner.dot(forward);
          const rise = corner.dot(up);
          distance = Math.max(
            distance,
            Math.abs(corner.dot(right)) / limitX - depth,
            rise / limitTop - depth,
            -rise / limitBottom - depth,
          );
        }
      }
    }
    return distance;
  };

  const reset = (): void => {
    const distance = fitDistance() * (isDesktopView(canvas.clientWidth) ? DESKTOP_CLOSER : 1);
    controls.target.copy(TARGET);
    camera.position.copy(TARGET).addScaledVector(direction, distance);
    touched = false;
  };

  const refit = (): void => {
    const distance = fitDistance();
    controls.minDistance = 6.5;
    controls.maxDistance = distance * 1.25;
    if (!touched && !drifting) reset();
  };

  /** Vacía la inercia pendiente antes de recolocar la cámara. */
  const stopInertia = (): void => {
    controls.enableDamping = false;
    controls.update();
    controls.enableDamping = true;
    velocity.theta = velocity.phi = velocity.zoom = 0;
  };

  let placing = false;
  let turning = false;
  const held = new Set<string>();
  const isMoveKey = (key: string): boolean =>
    ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', '+', '=', '-'].includes(key);

  let resetPending = false;
  addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey || isBlocked() || keyIsTaken(event)) return;
    if (placing && event.key.startsWith('Arrow')) return;
    if (isMoveKey(event.key)) {
      held.add(event.key);
      event.preventDefault();
    } else if (event.key.toLowerCase() === 'r' && !turning) {
      resetPending = true;
    }
  });
  addEventListener('keyup', (event) => {
    held.delete(event.key);
    // Al soltar Mayús antes que «+», el navegador informa de otra tecla.
    if (event.key === 'Shift') held.delete('+');
  });
  addEventListener('blur', () => held.clear());

  const offset = new Vector3();
  const spherical = new Spherical();
  const velocity = { theta: 0, phi: 0, zoom: 0 };
  const axis = (plus: string[], minus: string[]): number =>
    Number(plus.some((k) => held.has(k))) - Number(minus.some((k) => held.has(k)));

  const applyKeys = (dt: number): boolean => {
    if (isBlocked()) held.clear();
    const ease = 1 - Math.exp(-dt * 12);
    velocity.theta += (axis(['ArrowRight'], ['ArrowLeft']) * 1.5 - velocity.theta) * ease;
    velocity.phi += (axis(['ArrowDown'], ['ArrowUp']) * 0.9 - velocity.phi) * ease;
    velocity.zoom += (axis(['-'], ['+', '=']) * 1.1 - velocity.zoom) * ease;
    const speed = Math.abs(velocity.theta) + Math.abs(velocity.phi) + Math.abs(velocity.zoom);
    if (speed < 0.002) return false;

    touched = true;
    offset.subVectors(camera.position, controls.target);
    spherical.setFromVector3(offset);
    spherical.theta += velocity.theta * dt;
    spherical.phi = MathUtils.clamp(
      spherical.phi + velocity.phi * dt,
      controls.minPolarAngle,
      controls.maxPolarAngle,
    );
    spherical.radius = MathUtils.clamp(
      spherical.radius * Math.exp(velocity.zoom * dt),
      controls.minDistance,
      controls.maxDistance,
    );
    camera.position.copy(controls.target).add(offset.setFromSpherical(spherical));
    return true;
  };

  /** Mantiene el centro de giro sobre la maqueta para no perderla de vista. */
  const clampPan = (): void => {
    const { target } = controls;
    const x = MathUtils.clamp(target.x, -PAN_LIMIT, PAN_LIMIT);
    const z = MathUtils.clamp(target.z, -PAN_LIMIT, PAN_LIMIT);
    camera.position.x += x - target.x;
    camera.position.z += z - target.z;
    target.set(x, TARGET.y, z);
  };

  refit();
  controls.update();

  /** Un paso del reencuadre: la cámara gira alrededor de la maqueta en lugar de atravesarla. */
  const stepGlide = (dt: number): boolean => {
    if (!glide) return false;
    glide.time = Math.min(1, glide.time + dt / glide.seconds);
    const t = glide.time * glide.time * (3 - 2 * glide.time);
    controls.target.lerpVectors(glide.target, glide.goal, t);
    const a = new Spherical().setFromVector3(glide.from);
    const b = new Spherical().setFromVector3(glide.to);
    const turn = MathUtils.euclideanModulo(b.theta - a.theta + Math.PI, 2 * Math.PI) - Math.PI;
    a.theta += turn * t;
    a.phi += (b.phi - a.phi) * t;
    a.radius += (b.radius - a.radius) * t;
    camera.position.copy(controls.target).add(offset.setFromSpherical(a));
    if (glide.time === 1) glide = null;
    return true;
  };

  /** Un paso de la portada: gira y se va poniendo a la altura y la distancia de la portada. */
  const stepDrift = (dt: number): void => {
    const ease = 1 - Math.exp(-dt * 2);
    offset.subVectors(camera.position, controls.target);
    spherical.setFromVector3(offset);
    spherical.theta += DRIFT_SPEED * dt;
    spherical.phi += (Math.PI / 2 - VIEW_TILT - spherical.phi) * ease;
    const closer = camera.aspect < 1 ? DRIFT_CLOSER.tall : DRIFT_CLOSER.wide;
    spherical.radius += (Math.max(controls.minDistance, fitDistance() * closer) - spherical.radius) * ease;
    controls.target.lerp(TARGET, ease);
    camera.position.copy(controls.target).add(offset.setFromSpherical(spherical));
    camera.lookAt(controls.target);
  };

  return {
    refit,
    setDrift: (value) => {
      if (value === drifting) return;
      drifting = value;
      stopInertia();
      glide = null;
      const from = camera.position.clone().sub(controls.target);
      const target = controls.target.clone();
      if (value) {
        left = touched ? { offset: from, target } : null;
        return;
      }
      if (left) {
        controls.target.copy(left.target);
        camera.position.copy(left.target).add(left.offset);
        touched = true;
      } else {
        reset();
      }
      left = null;
      if (reducedMotion.matches) return;
      const goal = controls.target.clone();
      glide = { from, to: camera.position.clone().sub(goal), target, goal, seconds: RETURN_SECONDS, time: 0 };
      stepGlide(0);
    },
    frameTown: (next, soft) => {
      const from = camera.position.clone().sub(controls.target);
      const target = controls.target.clone();
      view = next;
      direction = directionFrom(view.azimuth);
      stopInertia();
      touched = false;
      left = null;
      refit();
      if (drifting) reset();
      if (!soft || reducedMotion.matches) return;
      glide = { from, to: camera.position.clone().sub(TARGET), target, goal: TARGET, seconds: REFRAME_SECONDS, time: 0 };
      stepGlide(0);
    },
    bearing: () => Math.atan2(camera.position.x - controls.target.x, camera.position.z - controls.target.z),
    faceNorth: () => {
      stopInertia();
      touched = true;
      const from = camera.position.clone().sub(controls.target);
      const to = new Spherical().setFromVector3(from);
      to.theta = 0;
      const target = controls.target.clone();
      const seconds = reducedMotion.matches ? 1e-3 : NORTH_SECONDS;
      glide = { from, to: new Vector3().setFromSpherical(to), target, goal: target, seconds, time: 0 };
    },
    setPlacing: (value) => {
      placing = value;
      held.clear();
      controls.touches.ONE = value ? null : TOUCH.ROTATE;
    },
    setTurning: (value) => {
      turning = value;
    },
    update: (dt) => {
      if (drifting) {
        // No cuenta como movimiento: basta con el ritmo de reposo, que ya redibuja el agua.
        if (!reducedMotion.matches) stepDrift(dt);
        return false;
      }
      let moved = stepGlide(dt) || applyKeys(dt);
      if (resetPending) {
        stopInertia();
        reset();
        resetPending = false;
        moved = true;
      }
      moved = controls.update() || moved;
      if (moved) clampPan();
      return moved;
    },
  };
}
