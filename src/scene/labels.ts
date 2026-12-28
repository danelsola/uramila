import {
  CanvasTexture,
  Group,
  MathUtils,
  Ray,
  SRGBColorSpace,
  Sprite,
  SpriteMaterial,
  Vector3,
  type PerspectiveCamera,
} from 'three';
import { COLORS } from '../config/app';
import riverTable from '../data/ibai-bideak.json';
import type { GroundSurface, MapPoint } from '../terrain/ground';
import { HOME, type Town } from '../town/frame';
import { riverName, townName } from '../ui/i18n';

/** Altura en pantalla del rótulo completo, con su margen. */
const HEIGHT_PX = 26;
const SCALE = 4;

/** Topónimo en fracción del lado: x hacia el este, y hacia el sur. Los dos cambian de idioma. */
interface Place extends MapPoint {
  name: string;
  kind: 'town' | 'river';
}

/** Puntos del río de cada localidad donde puede ir su nombre, según la red oficial de URA (`tools/ibaiak.mjs`). */
const RIVERS = riverTable as unknown as Record<string, [number, number][] | undefined>;

/** Como en los mapas, las localidades van en letra recta y el río en cursiva azul. */
const HOME_PLACES: readonly Place[] = [
  { name: '• Ondarroa', kind: 'town', x: 0.79, y: 0.452 },
  { name: 'Artibai', kind: 'river', x: 0.21, y: 0.57 },
];

const townLabel = (town: Town): string => `• ${townName(town)}`;

/** Separación, en fracción del lado, con la que dos rótulos no se pisan ni en un móvil: a lo ancho o a lo hondo. */
const CLEAR = { across: 0.45, deep: 0.15 };
/** Lo que se puede apartar un rótulo del centro, a lo ancho, sin que un móvil lo corte. */
const SIDE = 0.42;

/** ¿Hay agua por todos lados? El eje de las rías sigue mar adentro, y ahí el nombre ya no es el del río. */
const isOpenWater = (ground: GroundSurface, { x, y }: MapPoint): boolean =>
  [0, 1, 2, 3, 4, 5, 6, 7].filter((k) => {
    const angle = (k * Math.PI) / 4;
    return ground.metresAt({ x: x + 0.05 * Math.cos(angle), y: y + 0.05 * Math.sin(angle) }) <= 0;
  }).length >= 6;

/** Coloca el pueblo en su centro (`spot`) y el río en un tramo despejado de su cauce. */
function findPlaces(ground: GroundSurface, town: Town, spot: MapPoint, azimuth: number): Place[] {
  if (town.id === HOME.id) return [...HOME_PLACES];
  const places: Place[] = [{ name: townLabel(town), kind: 'town', ...spot }];
  const name = riverName(town);
  const [sin, cos] = [Math.sin(MathUtils.degToRad(azimuth)), Math.cos(MathUtils.degToRad(azimuth))];
  if (name) {
    let best = -Infinity;
    let place: Place | null = null;
    for (const [x, y] of RIVERS[town.id] ?? []) {
      const [dx, dy] = [x - spot.x, y - spot.y];
      // Tal como se ven desde el punto de vista inicial.
      const apart = Math.max(Math.abs(dx * cos + dy * sin) / CLEAR.across, Math.abs(dx * sin - dy * cos) / CLEAR.deep);
      const outside = Math.max(0, Math.abs((x - 0.5) * cos + (y - 0.5) * sin) - SIDE);
      const margin = Math.min(0.18, x, y, 1 - x, 1 - y);
      const adrift = isOpenWater(ground, { x, y }) ? 0.15 : 0;
      const score = 0.3 * Math.min(1, apart) + margin - outside - adrift;
      if (score > best) [best, place] = [score, { name, kind: 'river', x, y }];
    }
    if (place) places.push(place);
  }
  return places;
}

const STYLES: Record<Place['kind'], { font: string; color: string }> = {
  town: { font: '600', color: COLORS.label },
  river: { font: 'italic 600', color: COLORS.riverLabel },
};

function draw({ name, kind }: Place): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  const font = `${STYLES[kind].font} ${15 * SCALE}px 'Avenir Next', Avenir, 'Segoe UI', system-ui, sans-serif`;
  ctx.font = font;
  canvas.width = Math.ceil(ctx.measureText(name).width) + 12 * SCALE;
  canvas.height = HEIGHT_PX * SCALE;
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // Halo crema: separa la letra del fondo sin necesidad de caja.
  ctx.shadowColor = COLORS.halo;
  ctx.shadowBlur = 5 * SCALE;
  ctx.fillStyle = STYLES[kind].color;
  for (let i = 0; i < 3; i++) ctx.fillText(name, canvas.width / 2, canvas.height / 2);
  return canvas;
}

export interface Labels {
  group: Group;
  /** Ajusta tamaño y transparencia a la cámara y a la ventana. `shown`, de 0 a 1: se apartan cuando manda la cámara. */
  update: (camera: PerspectiveCamera, viewHeight: number, shown: number) => void;
  /** Vuelve a escribir los nombres de la localidad y del río en el idioma actual. */
  translate: () => void;
}

function write(place: Place): { map: CanvasTexture; ratio: number } {
  const canvas = draw(place);
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  return { map, ratio: canvas.width / canvas.height };
}

/** Topónimos fijos: siempre del mismo tamaño en pantalla y discretos de cerca. */
export function createLabels(
  ground: GroundSurface,
  town: Town,
  centre: MapPoint,
  azimuth: number,
): Labels {
  const group = new Group();
  const sprites = findPlaces(ground, town, centre, azimuth).map((place) => {
    const { map, ratio } = write(place);
    const sprite = new Sprite(
      new SpriteMaterial({
        map,
        sizeAttenuation: false,
        // Sin prueba de profundidad: si no, las laderas cortarían letras sueltas.
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
        transparent: true,
      }),
    );
    ground.place(place, sprite.position);
    sprite.position.y += 0.3;
    sprite.renderOrder = 4;
    group.add(sprite);
    return { place, sprite, ratio };
  });

  const ray = new Ray();
  const hitPoint = new Vector3();
  /** ¿Hay un monte entre la cámara y el rótulo? */
  const isHidden = (camera: PerspectiveCamera, sprite: Sprite): boolean => {
    ray.origin.copy(camera.position);
    ray.direction.subVectors(sprite.position, camera.position).normalize();
    const hit = ground.raycast(ray);
    if (!hit) return false;
    const reach = ground.place(hit, hitPoint).distanceTo(camera.position);
    return reach < camera.position.distanceTo(sprite.position) - 0.05;
  };

  return {
    group,
    translate: () => {
      for (const label of sprites) {
        const { kind } = label.place;
        const name = kind === 'town' ? townLabel(town) : kind === 'river' ? riverName(town) : null;
        if (!name || name === label.place.name) continue;
        label.place = { ...label.place, name };
        label.sprite.material.map?.dispose();
        const { map, ratio } = write(label.place);
        label.sprite.material.map = map;
        label.ratio = ratio;
      }
    },
    update: (camera, viewHeight, shown) => {
      group.visible = shown > 0;
      if (!group.visible) return;
      const height = (HEIGHT_PX / viewHeight) * 2 * Math.tan(MathUtils.degToRad(camera.fov / 2));
      for (const { sprite, ratio } of sprites) {
        sprite.scale.set(height * ratio, height, 1);
        const distance = camera.position.distanceTo(sprite.position);
        sprite.material.opacity = shown * (0.2 + 0.8 * MathUtils.smoothstep(distance, 5.5, 9));
        sprite.visible = !isHidden(camera, sprite);
      }
    },
  };
}
