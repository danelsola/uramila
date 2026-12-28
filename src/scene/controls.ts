import { MathUtils, PerspectiveCamera, Spherical, TOUCH, Vector3 } from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { BASE_Y, MODEL_SIZE, compactView, isDesktopView, isLowView, reducedMotion, touchScreen } from '../config/app';
import { HOME_AZIMUTH } from '../town/scale';
import { keyIsTaken } from '../ui/keys';
import { planFlight, type Flight, type Route } from './flight';
import { LOW_SHIFT_PX, VIEW_SHIFT_PX } from './stage';

const TARGET = new Vector3(0, -0.1, 0);
/** Altura de la cámara sobre el horizonte. */
export const VIEW_TILT = MathUtils.degToRad(42);
/**
 * Vistas en pantallas táctiles. `open`: la del encuadre, la misma que con ratón. `board`: casi cenital, como un tablero,
 * para colocar piezas. `storm`: a ras del valle, para ver correr el agua. Con ratón solo existe la primera.
 */
export type Stance = 'open' | 'board' | 'storm';
const TILTS: Record<Stance, number> = {
  open: VIEW_TILT,
  board: MathUtils.degToRad(65),
  storm: MathUtils.degToRad(39),
};
/** Lo que tarda en llegar a cada vista. */
const STANCE_SECONDS: Record<Stance, number> = { open: 0.45, board: 0.45, storm: 0.7 };
/** El tablero va más cerca que la maqueta entera: las esquinas se salen y el valle llena el ancho. */
const BOARD_CLOSER = { tall: 0.66, low: 0.72 };
/** Con la tormenta, algo más cerca que la maqueta entera: manda el valle. */
const STORM_CLOSER = 0.9;
/** Duración del reencuadre al cambiar de localidad. */
const REFRAME_SECONDS = 0.25;
/** Lo que tarda en llegar al encuadre si se interrumpe el vuelo de bienvenida sin mover la maqueta. */
const LAND_SECONDS = 0.45;
/** Duración del giro hacia el norte. */
const NORTH_SECONDS = 0.7;
/** Cuarto de vuelta con la brújula, en pantallas táctiles. */
const QUARTER_SECONDS = 0.45;
/** Aire sobre la maqueta y franja inferior que ocupa la barra. */
const MARGINS = { top: 20, bottom: 100 };
/** En el móvil apaisado la barra va a un lado: basta con no pegarse a los bordes. */
const LOW_MARGINS = { top: 14, bottom: 30 };
/** En escritorio la vista inicial se acerca un 19 % respecto al encuadre completo. */
const DESKTOP_CLOSER = 0.81;
/** El mismo acercamiento en el móvil apaisado. */
const LOW_CLOSER = 0.82;
/** En vertical manda el ancho: la maqueta llega casi de borde a borde. */
const TALL_CLOSER = 0.93;
/** Con la vista casi a ras de suelo, el desplazamiento con un dedo no se dispara. */
const MIN_SLOPE = 0.3;
/** Portada: giro lento alrededor de la maqueta, en radianes por segundo. */
const DRIFT_SPEED = MathUtils.degToRad(2.2);
/** En la portada la maqueta va más cerca; en vertical se sale por los lados, para que llene la pantalla. */
const DRIFT_CLOSER = { wide: 0.8, tall: 0.62 };
/** Regreso de la portada al punto de vista del juego. */
const RETURN_SECONDS = 1.1;
/** Pausa tras la que se da por terminado un movimiento: así no se corta un gesto a medias. */
const MOVED_MS = 500;
const PAN_LIMIT = MODEL_SIZE * 0.42;

/** Hacia dónde queda la cámara. El giro va en grados, desde el norte hacia el este. */
const directionFrom = (azimuth: number, tilt = VIEW_TILT): Vector3 => {
  const angle = MathUtils.degToRad(azimuth);
  return new Vector3(
    Math.cos(tilt) * Math.sin(angle),
    Math.sin(tilt),
    -Math.cos(tilt) * Math.cos(angle),
  );
};

/** Punto de vista de una localidad: giro en grados y altura del borde de la maqueta. */
export interface View {
  azimuth: number;
  rim: number;
}

/** Movimiento breve: posiciones relativas al centro de giro, y el centro del que sale y al que va. */
interface Glide {
  from: Vector3;
  to: Vector3;
  target: Vector3;
  goal: Vector3;
  seconds: number;
  time: number;
}

export interface CameraRig {
  /**
   * Avanza teclado y amortiguación. Devuelve true si la cámara se ha movido. `real` es el tiempo del vuelo de
   * bienvenida, con menos recorte: en un equipo lento da menos fotogramas, pero no dura más.
   */
  update: (dt: number, real?: number) => boolean;
  /** Reajusta los límites tras cambiar el tamaño de la ventana, y el encuadre al girar el móvil. */
  refit: () => void;
  /** Lleva la cámara al punto de vista de una localidad, con un movimiento breve si se pide. */
  frameTown: (view: View, glide: boolean) => void;
  /**
   * Vuelo de bienvenida sobre la localidad recién encuadrada, hasta su encuadre. Cualquier gesto lo corta. Con `cut`
   * empieza de cero, a la vez que cambia la maqueta; si no, sale de donde está la cámara. Con movimiento reducido no hay.
   */
  flyOver: (route: Route, cut: boolean) => void;
  isFlying: () => boolean;
  /** Giro de la cámara, en radianes: 0 mira al norte y crece hacia el este. Es lo que gira el norte en pantalla. */
  bearing: () => number;
  /** Gira la cámara hasta dejar el norte arriba, sin cambiar ni la altura ni la distancia. */
  faceNorth: () => void;
  /** Gira la cámara un cuarto de vuelta, sin cambiar ni la altura ni la distancia. */
  quarterTurn: () => void;
  /**
   * Con una pieza en la mano, las flechas mueven la pieza; los dedos, la rueda y el ratón siguen
   * moviendo la cámara.
   */
  setPlacing: (placing: boolean) => void;
  /** Cambia de vista en pantallas táctiles, sin girar la maqueta. Con ratón no hace nada. */
  setStance: (stance: Stance) => void;
  /** Mientras un dedo arrastra una pieza, la cámara no se mueve. */
  hold: (held: boolean) => void;
  /** Portada: la cámara rodea despacio la maqueta y, al acabar, vuelve a donde estaba. */
  setDrift: (drifting: boolean) => void;
  /** Mientras haya una pieza que girar, la tecla R es suya y no recoloca la cámara. */
  setTurning: (turning: boolean) => void;
  /** Avisa cuando el jugador acaba de mover la cámara, con lo que sea: dedos, ratón, teclado o brújula. */
  onMoved: (listener: () => void) => void;
}

export function createCameraRig(
  camera: PerspectiveCamera,
  canvas: HTMLCanvasElement,
  isBlocked: () => boolean,
): CameraRig {
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.rotateSpeed = 0.7;
  controls.minPolarAngle = MathUtils.degToRad(8);
  controls.maxPolarAngle = MathUtils.degToRad(80);

  let placing = false;
  /** En pantallas táctiles, un dedo desplaza y dos acercan, también con una pieza en la mano. Para girar está la brújula. */
  const setGestures = (): void => {
    const touch = touchScreen.matches;
    controls.screenSpacePanning = touch;
    controls.touches.ONE = touch ? TOUCH.PAN : placing ? null : TOUCH.ROTATE;
    controls.touches.TWO = touch ? TOUCH.DOLLY_ROTATE : TOUCH.DOLLY_PAN;
    // El pellizco acerca lo que hay entre los dedos, como en cualquier mapa.
    controls.zoomToCursor = touch;
  };
  // Antes que OrbitControls: sin giro, de `DOLLY_ROTATE` solo queda el zoom. Un ratón en la misma pantalla sí gira.
  canvas.addEventListener(
    'pointerdown',
    ({ pointerType }) => {
      controls.enableRotate = !(touchScreen.matches && pointerType === 'touch');
    },
    { capture: true },
  );
  setGestures();
  touchScreen.addEventListener('change', setGestures);

  let view: View = { azimuth: HOME_AZIMUTH, rim: 0.8 };
  let stance: Stance = 'open';
  let direction = directionFrom(view.azimuth);
  /** Movimiento en curso. */
  let glide: Glide | null = null;

  /** Vuelo de bienvenida en curso; `time` va de 0 a 1. */
  let flight: { path: Flight; time: number } | null = null;
  /** El vuelo se ha cortado sobre la maqueta: si el gesto acaba sin moverla, era un toque y se aterriza. */
  let halted = false;
  /** Movimiento breve con el que acaba un vuelo cortado: las teclas de cámara tampoco lo esperan. */
  let landing: Glide | null = null;
  /** Vuelo cortado a medias: el giro de la cámara es el del vuelo, no uno que haya elegido el jugador. */
  let adrift = false;

  let drifting = false;
  /** Dónde había dejado la cámara el jugador al abrir la portada, si la había movido. */
  let left: { offset: Vector3; target: Vector3 } | null = null;

  let touched = false;
  let onMoved = (): void => {};
  let movedTimer = 0;
  /** Alguien está moviendo la cámara o acaba de hacerlo; cada movimiento nuevo retrasa el aviso. */
  const noteMove = (): void => {
    clearTimeout(movedTimer);
    movedTimer = window.setTimeout(() => onMoved(), MOVED_MS);
  };
  /** Gesto en curso y si ya ha movido algo: un toque sin arrastrar no cuenta. */
  let gesture = false;
  let gestureMoved = false;
  controls.addEventListener('start', () => {
    touched = true;
    glide = null;
    gesture = true;
    clearTimeout(movedTimer);
  });
  controls.addEventListener('change', () => {
    if (gesture) gestureMoved = true;
  });
  controls.addEventListener('end', () => {
    gesture = false;
    if (gestureMoved) noteMove();
    else if (halted) land();
    gestureMoved = halted = false;
  });

  /** Distancia mínima a la que toda la maqueta cabe en pantalla. */
  const fitDistance = (): number => {
    const half = MODEL_SIZE / 2 + 0.15;
    const tanY = Math.tan(MathUtils.degToRad(camera.fov / 2));
    const limitX = tanY * camera.aspect * 0.96;
    // Hueco entre el borde superior y el botón, contando con el desplazamiento de la vista.
    const halfHeight = canvas.clientHeight / 2;
    const low = isLowView(canvas.clientWidth, canvas.clientHeight);
    const margins = low ? LOW_MARGINS : MARGINS;
    const shift = low ? LOW_SHIFT_PX : VIEW_SHIFT_PX;
    const limitTop = tanY * Math.max(0.4, 1 - (shift + margins.top) / halfHeight);
    const limitBottom = tanY * Math.max(0.4, 1 - (margins.bottom - shift) / halfHeight);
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

  /** Distancia de la vista inicial en la pantalla actual. */
  const homeDistance = (): number => {
    const { clientWidth, clientHeight } = canvas;
    if (stance === 'board') return fitDistance() * (clientWidth > clientHeight ? BOARD_CLOSER.low : BOARD_CLOSER.tall);
    const closer = stance === 'storm' ? STORM_CLOSER : 1;
    if (compactView.matches) return fitDistance() * closer * (isLowView(clientWidth, clientHeight) ? LOW_CLOSER : TALL_CLOSER);
    return fitDistance() * (isDesktopView(clientWidth) ? DESKTOP_CLOSER : 1);
  };
  /** La distancia inicial de la pantalla en la que se encuadró por última vez: mide el zoom del jugador. */
  let home = 1;
  let upright = camera.aspect < 1;

  const reset = (): void => {
    home = homeDistance();
    controls.target.copy(TARGET);
    camera.position.copy(TARGET).addScaledVector(direction, home);
    touched = false;
  };

  const refit = (): void => {
    const turned = touchScreen.matches && camera.aspect < 1 !== upright;
    upright = camera.aspect < 1;
    const keeps = turned && (drifting ? left !== null : touched);
    if (keeps) {
      // Antes de cambiar los límites: con los nuevos, la distancia anterior se recortaría.
      if (glide) stepGlide(Infinity);
      stopInertia();
    }
    controls.minDistance = 6.5;
    controls.maxDistance = fitDistance() * 1.25;
    if (!touched && !drifting) reset();
    if (!keeps) return;
    // Al girar el móvil se conservan el ángulo, el centro y el zoom que había elegido el jugador.
    const moved = left?.offset ?? camera.position.clone().sub(controls.target);
    const next = homeDistance();
    moved.setLength(
      MathUtils.clamp((moved.length() * next) / home, controls.minDistance, controls.maxDistance),
    );
    home = next;
    if (!left) camera.position.copy(controls.target).add(moved);
  };

  /** Corta el vuelo, o el aterrizaje, y deja la cámara donde está. */
  const halt = (): void => {
    if (!flight && (!glide || glide !== landing)) return;
    flight = glide = landing = null;
    adrift = true;
  };
  /** Corta el vuelo y va al encuadre con un movimiento breve, que cualquier gesto también para. */
  const land = (): void => {
    flight = null;
    adrift = touched = false;
    const target = controls.target.clone();
    const from = camera.position.clone().sub(target);
    landing = { from, to: direction.clone().multiplyScalar(home), target, goal: TARGET, seconds: LAND_SECONDS, time: 0 };
    glide = landing;
  };
  // En fase de captura, para que el gesto se encuentre ya la cámara quieta. Las teclas de cámara, más abajo.
  for (const type of ['pointerdown', 'touchstart', 'wheel', 'click']) {
    addEventListener(
      type,
      ({ target }) => {
        if (!flight) return;
        if (target !== canvas) return land();
        halt();
        halted = type !== 'wheel';
      },
      { capture: true, passive: true },
    );
  }

  /** Vacía la inercia pendiente antes de recolocar la cámara. */
  const stopInertia = (): void => {
    controls.enableDamping = false;
    controls.update();
    controls.enableDamping = true;
    velocity.theta = velocity.phi = velocity.zoom = 0;
  };

  let turning = false;
  const held = new Set<string>();
  const isMoveKey = (key: string): boolean =>
    ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', '+', '=', '-'].includes(key);

  let resetPending = false;
  addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey || isBlocked() || keyIsTaken(event)) return;
    if (placing && event.key.startsWith('Arrow')) return;
    if (isMoveKey(event.key)) {
      halt();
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
    noteMove();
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
    if (target.y !== TARGET.y) {
      // Al desplazar en el plano de la pantalla se vuelve a la altura de la maqueta por la línea de visión:
      // el terreno sigue al dedo y ni el ángulo ni la distancia cambian.
      const drop = TARGET.y - target.y;
      const sight = offset.subVectors(target, camera.position).normalize();
      sight.multiplyScalar(drop / Math.min(sight.y, -MIN_SLOPE)).setY(drop);
      target.add(sight);
      camera.position.add(sight);
    }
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

  /** Un paso del vuelo de bienvenida. Acaba justo en el encuadre, como si se hubiera entrado en él. */
  const stepFlight = (dt: number): boolean => {
    if (!flight) return false;
    const { path } = flight;
    flight.time += dt / path.seconds;
    if (flight.time >= 1) {
      flight = null;
      reset();
      return true;
    }
    const { turn, tilt, radius, x, z } = path.at(flight.time, home);
    controls.target.set(x, TARGET.y, z);
    camera.position.copy(controls.target).add(offset.setFromSphericalCoords(radius, Math.PI / 2 - tilt, turn));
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
      glide = flight = null;
      adrift = false;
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
      stance = 'open';
      direction = directionFrom(view.azimuth);
      stopInertia();
      touched = adrift = false;
      glide = flight = null;
      left = null;
      refit();
      if (drifting) reset();
      if (!soft || reducedMotion.matches) return;
      glide = { from, to: camera.position.clone().sub(TARGET), target, goal: TARGET, seconds: REFRAME_SECONDS, time: 0 };
      stepGlide(0);
    },
    flyOver: (route, cut) => {
      if (reducedMotion.matches || drifting) return;
      stopInertia();
      const end = new Spherical().setFromVector3(direction);
      const { theta, phi, radius } = spherical.setFromVector3(offset.subVectors(camera.position, controls.target));
      const { x, z } = controls.target;
      const from = cut ? null : { turn: theta, tilt: Math.PI / 2 - phi, radius, x, z };
      flight = { path: planFlight(route, { turn: end.theta, tilt: Math.PI / 2 - end.phi }, from), time: 0 };
      glide = null;
      touched = adrift = false;
      stepFlight(0);
    },
    isFlying: () => flight !== null,
    setStance: (asked) => {
      // A las piezas y a la lluvia se va desde el encuadre, no desde medio vuelo.
      if (flight && asked !== 'open') land();
      const next = touchScreen.matches ? asked : 'open';
      if (next === stance) return;
      const from = camera.position.clone().sub(controls.target);
      const target = controls.target.clone();
      // Se conserva el giro que haya elegido el jugador; el centro y el zoom vuelven a los de la vista.
      const { x, z } = glide?.to ?? from;
      stance = next;
      direction = directionFrom(adrift ? view.azimuth : MathUtils.radToDeg(Math.atan2(x, -z)), TILTS[stance]);
      adrift = false;
      stopInertia();
      glide = null;
      touched = false;
      left = null;
      refit();
      if (drifting || reducedMotion.matches) return;
      const to = camera.position.clone().sub(TARGET);
      // Si no, el límite de la vista nueva recortaría de golpe una distancia mayor.
      controls.maxDistance = Math.max(controls.maxDistance, from.length());
      glide = { from, to, target, goal: TARGET, seconds: STANCE_SECONDS[stance], time: 0 };
      stepGlide(0);
    },
    hold: (value) => {
      controls.enabled = !value;
    },
    quarterTurn: () => {
      const from = camera.position.clone().sub(controls.target);
      const target = controls.target.clone();
      // Un segundo toque se suma al giro en marcha, hasta media vuelta: más allá giraría al revés.
      noteMove();
      const to = new Spherical().setFromVector3(glide?.to ?? from);
      const goal = glide?.goal ?? target;
      to.theta += Math.PI / 2;
      const now = Math.atan2(from.x, from.z);
      if (MathUtils.euclideanModulo(to.theta - now, 2 * Math.PI) > Math.PI) return;
      stopInertia();
      touched = true;
      adrift = false;
      const seconds = reducedMotion.matches ? 1e-3 : QUARTER_SECONDS;
      glide = { from, to: new Vector3().setFromSpherical(to), target, goal, seconds, time: 0 };
    },
    bearing: () => Math.atan2(camera.position.x - controls.target.x, camera.position.z - controls.target.z),
    faceNorth: () => {
      noteMove();
      stopInertia();
      touched = true;
      adrift = false;
      const from = camera.position.clone().sub(controls.target);
      // Si iba de camino a un encuadre, se queda con su altura, su distancia y su centro.
      const to = new Spherical().setFromVector3(glide?.to ?? from);
      to.theta = 0;
      const target = controls.target.clone();
      const goal = glide?.goal ?? target;
      const seconds = reducedMotion.matches ? 1e-3 : NORTH_SECONDS;
      glide = { from, to: new Vector3().setFromSpherical(to), target, goal, seconds, time: 0 };
    },
    setPlacing: (value) => {
      placing = value;
      held.clear();
      setGestures();
    },
    setTurning: (value) => {
      turning = value;
    },
    onMoved: (listener) => {
      onMoved = listener;
    },
    update: (dt, real = dt) => {
      if (drifting) {
        // No cuenta como movimiento: basta con el ritmo de reposo, que ya redibuja el agua.
        if (!reducedMotion.matches) stepDrift(dt);
        return false;
      }
      let moved = stepFlight(real) || stepGlide(dt) || applyKeys(dt);
      if (resetPending) {
        stopInertia();
        flight = null;
        adrift = false;
        direction = directionFrom(view.azimuth, TILTS[stance]);
        reset();
        resetPending = false;
        moved = true;
      }
      moved = controls.update() || moved;
      if (moved || controls.target.y !== TARGET.y) clampPan();
      return moved;
    },
  };
}
