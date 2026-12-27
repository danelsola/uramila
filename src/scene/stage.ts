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
import { BASE_Y, COLORS, MODEL_SIZE, QUALITY, isDesktopView, reducedMotion } from '../config/app';
import { HOME_AZIMUTH } from '../town/scale';

/** La vista sube unos píxeles para dejar sitio al botón inferior. */
export const VIEW_SHIFT_PX = 28;
/** Por debajo de este ancho la tarjeta final va centrada al pie, salvo en pantallas muy bajas. */
const NARROW_PX = 900;
const LOW_PX = 480;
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

export interface Stage {
  renderer: WebGLRenderer;
  scene: Scene;
  camera: PerspectiveCamera;
  resize: () => void;
  /** Gira las luces con el punto de vista: así todas las maquetas tienen la luz de Ondarroa. */
  lightFrom: (azimuth: number) => void;
  /** Sitio de la tarjeta final en px, o null: en vertical la maqueta sube o baja para no quedar tapada. */
  setCover: (card: { top: number; bottom: number } | null) => void;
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
  scene.background = new Color(COLORS.studio);

  const sky = new HemisphereLight('#FBF9F5', '#CBBEAA', 1.9);

  // Sol rasante desde el oeste-suroeste, a 28° de altura: esculpe los pliegues del valle.
  const sun = new DirectionalLight('#FFF0DC', 2.4);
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
  const fill = new DirectionalLight('#DCE9F2', 1.2);
  fill.position.set(6, 5, -9);

  const shadow = contactShadow();
  scene.add(sky, sun, fill, shadow);
  const lit = [sun, fill, shadow].map((object: Object3D) => ({ object, home: object.position.clone() }));
  const UP = new Vector3(0, 1, 0);

  const camera = new PerspectiveCamera(30, 1, 0.5, 160);

  let maxRatio: number = QUALITY.maxPixelRatio;
  let cover: { top: number; bottom: number } | null = null;
  let lift = 0;
  const liftGoal = (): number => {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (cover === null || w >= NARROW_PX || h <= LOW_PX) return 0;
    const middle = h / 2 - VIEW_SHIFT_PX;
    if (cover.top - HEADER_PX >= h - cover.bottom) return Math.max(0, middle - (HEADER_PX + cover.top) / 2);
    return Math.min(0, middle - (cover.bottom + h) / 2);
  };
  // En escritorio la vista va más cerca: sube algo más para que el bloque quede en pantalla.
  const viewShift = (): number =>
    VIEW_SHIFT_PX + (isDesktopView(canvas.clientWidth) ? canvas.clientHeight * 0.042 : 0);
  const resize = (): void => {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (w === 0 || h === 0) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio, maxRatio));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.setViewOffset(w, h, 0, viewShift() + lift, w, h);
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
    update: (dt) => {
      const gap = liftGoal() - lift;
      if (gap === 0) return false;
      lift = reducedMotion.matches || Math.abs(gap) < 0.5 ? lift + gap : lift + gap * Math.min(1, dt * 7);
      const { view } = camera;
      if (view) camera.setViewOffset(view.fullWidth, view.fullHeight, 0, viewShift() + lift, view.width, view.height);
      return true;
    },
    reportFrame,
  };
}
