import {
  NeutralToneMapping,
  CanvasTexture,
  Color,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  SRGBColorSpace,
  Scene,
  Vector3,
  MathUtils,
  WebGLRenderer,
  type Object3D,
} from 'three';
import { BASE_Y, MODEL_SIZE, QUALITY, isDesktopView, isLowView, reducedMotion } from '../config/app';
import type { Rain } from '../sim/config';
import { HOME_AZIMUTH } from '../town/scale';
import {
  CLEAR_SECONDS,
  CLEAR_SKY,
  FLASH_GAP,
  FLASH_POWER,
  FLASH_SECONDS,
  flashAt,
  MOODS,
  SKY_SECONDS,
  SUNBREAK,
  sunbreakAt,
  type Mood,
} from './weather';

/** La vista sube unos píxeles para dejar sitio al botón inferior. */
export const VIEW_SHIFT_PX = 28;
/** En el móvil apaisado la barra va a un lado y casi no hace falta subirla. */
export const LOW_SHIFT_PX = 8;
/** Por debajo de este ancho la tarjeta final va centrada al pie, salvo en pantallas muy bajas. */
const NARROW_PX = 900;
const LOW_PX = 500;
/** Alto del título, que tampoco se tapa. */
const HEADER_PX = 90;

/** Sombra de contacto: un cuadrado difuminado dibujado una sola vez. */
function contactShadow(): Mesh {
  const px = 512;
  /** Parte del lienzo que ocupa el bloque; el resto es difuminado. */
  const core = 0.68;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = px;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Se dibuja fuera del lienzo y solo entra su sombra (ctx.filter no existe en Safari).
    const side = px * core;
    const offset = px * 2;
    ctx.shadowColor = 'rgba(96, 66, 36, 0.5)';
    ctx.shadowBlur = px * 0.11;
    ctx.shadowOffsetX = offset;
    ctx.fillRect((px - side) / 2 - offset, (px - side) / 2, side, side);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  const size = MODEL_SIZE / core;
  const mesh = new Mesh(
    new PlaneGeometry(size, size),
    new MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, toneMapped: false }),
  );
  mesh.rotation.x = -Math.PI / 2;
  // Desplazada hacia el este-nordeste, al lado contrario del sol.
  mesh.position.set(0.35, BASE_Y, -0.15);
  return mesh;
}

interface Cover {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

export interface Stage {
  renderer: WebGLRenderer;
  scene: Scene;
  camera: PerspectiveCamera;
  resize: () => void;
  /** Gira las luces con el punto de vista: así todas las maquetas tienen la luz de Ondarroa. */
  lightFrom: (azimuth: number) => void;
  /**
   * Sitio de la tarjeta final en px, o null: la maqueta se aparta para no quedar tapada, arriba o abajo en
   * vertical y hacia un lado en el móvil apaisado.
   */
  setCover: (card: Cover | null) => void;
  /** Cielo y luz de la lluvia que cae; con null sale el sol y vuelven los de siempre: con movimiento reducido, de golpe. */
  setWeather: (rain: Rain | null) => void;
  /** Un relámpago suave en la luz ambiental. Con movimiento reducido no hay. */
  flash: () => void;
  update: (dt: number) => boolean;
  /** Recibe la duración de cada fotograma en movimiento y baja la resolución si no va fluido. */
  reportFrame: (ms: number) => void;
}

/** Renderer, luces de estudio y cámara. Lanza una excepción si no hay WebGL. */
export function createStage(canvas: HTMLCanvasElement): Stage {
  const renderer = new WebGLRenderer({ canvas, antialias: true });
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  // three r188 ya no incluye PCFSoftShadowMap: PCFShadowMap con radio es su sustituto suave.
  renderer.shadowMap.type = PCFShadowMap;
  // La escena es estática: basta con calcular las sombras cuando cambia la maqueta.
  renderer.shadowMap.autoUpdate = false;

  const scene = new Scene();
  const studio = new Color(CLEAR_SKY.studio);
  scene.background = studio;

  const sky = new HemisphereLight(CLEAR_SKY.sky, CLEAR_SKY.ground, CLEAR_SKY.skyPower);

  // Sol rasante desde el oeste-suroeste, a 28° de altura: esculpe los pliegues del valle.
  const sun = new DirectionalLight(CLEAR_SKY.sun, CLEAR_SKY.sunPower);
  sun.position.set(-12.2, 7.0, 5.05);
  sun.castShadow = true;
  sun.shadow.mapSize.set(QUALITY.shadowMap, QUALITY.shadowMap);
  sun.shadow.radius = 3;
  sun.shadow.normalBias = 0.03;
  sun.shadow.bias = -0.0005;
  const area = sun.shadow.camera;
  area.left = area.bottom = -8;
  area.right = area.top = 8;
  area.near = 4;
  area.far = 28;

  // Relleno suave desde el lado de la cámara, para que el corte de madera no quede negro.
  const fill = new DirectionalLight('#DCE9F2', CLEAR_SKY.fillPower);
  fill.position.set(6, 5, -9);

  const shadow = contactShadow();
  scene.add(sky, sun, fill, shadow);
  const lit = [sun, fill, shadow].map((object: Object3D) => ({ object, home: object.position.clone() }));
  const UP = new Vector3(0, 1, 0);

  const camera = new PerspectiveCamera(30, 1, 0.5, 160);

  /** El cielo de ahora, de dónde viene y a dónde va; `turned` va de 0 a 1. */
  const tones = (mood: Mood) => ({
    colors: [mood.studio, mood.sky, mood.ground, mood.sun].map((color) => new Color(color)),
    powers: [mood.skyPower, mood.sunPower, mood.fillPower],
  });
  const now = tones(CLEAR_SKY);
  let from = tones(CLEAR_SKY);
  let to = tones(CLEAR_SKY);
  let turned = 1;
  let weather: Rain | null = null;
  /** Segundos desde el último relámpago. */
  let sinceFlash = Infinity;
  const WHITE = new Color('#FFFFFF');
  const WARM = new Color(SUNBREAK.sun);
  const stepWeather = (dt: number): boolean => {
    const flashing = sinceFlash < FLASH_SECONDS;
    sinceFlash += dt;
    if (turned === 1 && !flashing) return false;
    turned = Math.min(1, turned + dt / (weather ? SKY_SECONDS : reducedMotion.matches ? 1e-3 : CLEAR_SECONDS));
    const t = MathUtils.smoothstep(turned, 0, 1);
    now.colors.forEach((color, k) => color.lerpColors(from.colors[k], to.colors[k], t));
    now.powers.forEach((_, k) => (now.powers[k] = MathUtils.lerp(from.powers[k], to.powers[k], t)));
    const flash = flashAt(sinceFlash);
    const [background, above, below, light] = now.colors;
    studio.lerpColors(background, WHITE, flash * FLASH_POWER.studio);
    sky.color.copy(above);
    sky.groundColor.copy(below);
    const sunbreak = weather ? 0 : sunbreakAt(turned);
    sun.color.copy(light).lerp(WARM, SUNBREAK.tint * sunbreak);
    sky.intensity = now.powers[0] * (1 + flash * FLASH_POWER.sky);
    sun.intensity = now.powers[1] * (1 + SUNBREAK.power * sunbreak);
    fill.intensity = now.powers[2];
    return true;
  };

  let maxRatio: number = QUALITY.maxPixelRatio;
  let cover: Cover | null = null;
  let lift = 0;
  let slide = 0;
  const liftGoal = (): number => {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (cover === null || w >= NARROW_PX || h <= LOW_PX) return 0;
    const middle = h / 2 - VIEW_SHIFT_PX;
    if (cover.top - HEADER_PX >= h - cover.bottom) return Math.max(0, middle - (HEADER_PX + cover.top) / 2);
    return Math.min(0, middle - (cover.bottom + h) / 2);
  };
  /** Móvil apaisado: la maqueta se centra en el lado que deja libre la tarjeta; plegada, no estorba. */
  const slideGoal = (): number => {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (cover === null || !isLowView(w, h) || cover.bottom - cover.top < h / 2) return 0;
    return w - cover.right >= cover.left ? -cover.right / 2 : (w - cover.left) / 2;
  };
  // En escritorio la vista va más cerca: sube algo más para que el bloque quede en pantalla.
  const viewShift = (): number => {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (isLowView(w, h)) return LOW_SHIFT_PX;
    return VIEW_SHIFT_PX + (isDesktopView(w) ? h * 0.042 : 0);
  };
  const resize = (): void => {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (w === 0 || h === 0) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio, maxRatio));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.setViewOffset(w, h, slide, viewShift() + lift, w, h);
  };
  resize();

  let frames = 0;
  let elapsed = 0;
  /** Media anterior a la última bajada de resolución; null si no se está probando ninguna. */
  let before: number | null = null;
  let tuning = true;
  const setMaxRatio = (ratio: number): void => {
    maxRatio = ratio;
    resize();
  };
  const reportFrame = (ms: number): void => {
    if (!tuning) return;
    frames++;
    elapsed += ms;
    if (frames < 20) return;
    const average = elapsed / frames;
    frames = elapsed = 0;
    if (before !== null && average > before * 0.9) {
      // No ha servido: el límite es la pantalla o el navegador, no la resolución.
      tuning = false;
      setMaxRatio(QUALITY.maxPixelRatio);
      return;
    }
    const ratio = renderer.getPixelRatio();
    if (average > 21 && ratio > 1) {
      before = average;
      setMaxRatio(Math.max(1, ratio * 0.75));
    } else {
      before = null;
    }
  };

  return {
    renderer,
    scene,
    camera,
    resize,
    lightFrom: (azimuth) => {
      const turn = -MathUtils.degToRad(azimuth - HOME_AZIMUTH);
      for (const { object, home } of lit) object.position.copy(home).applyAxisAngle(UP, turn);
    },
    setCover: (card) => {
      cover = card;
    },
    setWeather: (rain) => {
      if (rain === weather) return;
      weather = rain;
      from = { colors: now.colors.map((color) => color.clone()), powers: [...now.powers] };
      to = tones(rain ? MOODS[rain] : CLEAR_SKY);
      turned = 0;
    },
    flash: () => {
      if (!reducedMotion.matches && sinceFlash >= FLASH_GAP) sinceFlash = 0;
    },
    update: (dt) => {
      const changing = stepWeather(dt);
      const up = liftGoal() - lift;
      const aside = slideGoal() - slide;
      if (up === 0 && aside === 0) return changing;
      const step = (gap: number): number =>
        reducedMotion.matches || Math.abs(gap) < 0.5 ? gap : gap * Math.min(1, dt * 7);
      lift += step(up);
      slide += step(aside);
      const { view } = camera;
      if (view) camera.setViewOffset(view.fullWidth, view.fullHeight, slide, viewShift() + lift, view.width, view.height);
      return true;
    },
    reportFrame,
  };
}
