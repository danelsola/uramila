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
import type { Neighbour } from '../town/neighbours';
import { riverName, townName } from '../ui/i18n';
import { fitting, type Box } from './declutter';

/** Altura en pantalla del rótulo completo, con su margen. */
const HEIGHT_PX = 26;
const SCALE = 4;

/** Topónimo en fracción del lado: x hacia el este, y hacia el sur. Los dos cambian de idioma. */
interface Place extends MapPoint {
  /** Lo que se lee, en el idioma actual. */
  name: () => string;
  /** `next`: un pueblo vecino, en segundo plano. */
  kind: 'town' | 'river' | 'next';
}

/** Puntos del río de cada localidad donde puede ir su nombre, según la red oficial de URA (`tools/ibaiak.mjs`). */
const RIVERS = riverTable as unknown as Record<string, [number, number][] | undefined>;

/** Como en los mapas, las localidades van en letra recta y el río en cursiva azul. */
const HOME_PLACES: readonly Place[] = [
  { name: () => '• Ondarroa', kind: 'town', x: 0.79, y: 0.452 },
  { name: () => 'Artibai', kind: 'river', x: 0.21, y: 0.57 },
];

const townLabel = (town: Town): string => `• ${townName(town)}`;

/** Separación, en fracción del lado, con la que dos rótulos no se pisan ni en un móvil: a lo ancho o a lo hondo. */
const CLEAR = { across: 0.45, deep: 0.15 };
/** Lo que se penaliza que el río caiga junto a un pueblo vecino: si tiene otro tramo casi igual de bueno, le deja el sitio. */
const CROWDED = 0.1;
/** Lo que se puede apartar un rótulo del centro, a lo ancho, sin que un móvil lo corte. */
const SIDE = 0.42;

/** ¿Hay agua por todos lados? El eje de las rías sigue mar adentro, y ahí el nombre ya no es el del río. */
const isOpenWater = (ground: GroundSurface, { x, y }: MapPoint): boolean =>
  [0, 1, 2, 3, 4, 5, 6, 7].filter((k) => {
    const angle = (k * Math.PI) / 4;
    return ground.metresAt({ x: x + 0.05 * Math.cos(angle), y: y + 0.05 * Math.sin(angle) }) <= 0;
  }).length >= 6;

/** Coloca el pueblo en su centro (`spot`) y el río en un tramo despejado de su cauce. */
function findPlaces(
  ground: GroundSurface,
  town: Town,
  spot: MapPoint,
  azimuth: number,
  neighbours: readonly MapPoint[],
): Place[] {
  if (town.id === HOME.id) return [...HOME_PLACES];
  const places: Place[] = [{ name: () => townLabel(town), kind: 'town', ...spot }];
  const [sin, cos] = [Math.sin(MathUtils.degToRad(azimuth)), Math.cos(MathUtils.degToRad(azimuth))];
  if (riverName(town)) {
    let best = -Infinity;
    let place: Place | null = null;
    for (const [x, y] of RIVERS[town.id] ?? []) {
      // De 0 a 1, lo despejado que queda de otro rótulo, tal como se ven desde el punto de vista inicial.
      const apart = (other: MapPoint): number => {
        const [dx, dy] = [x - other.x, y - other.y];
        return Math.min(1, Math.max(Math.abs(dx * cos + dy * sin) / CLEAR.across, Math.abs(dx * sin - dy * cos) / CLEAR.deep));
      };
      const crowd = 1 - Math.min(1, ...neighbours.map(apart));
      const outside = Math.max(0, Math.abs((x - 0.5) * cos + (y - 0.5) * sin) - SIDE);
      const margin = Math.min(0.18, x, y, 1 - x, 1 - y);
      const adrift = isOpenWater(ground, { x, y }) ? 0.15 : 0;
      const score = 0.3 * apart(spot) + margin - outside - adrift - CROWDED * crowd;
      if (score > best) [best, place] = [score, { name: () => riverName(town) ?? '', kind: 'river', x, y }];
    }
    if (place) places.push(place);
  }
  return places;
}

/**
 * Los vecinos van en letra algo menor, más clara y translúcida: orientan sin competir con el pueblo que se juega. El halo
 * va más cargado, porque caen sobre tejados. `halo`: pasadas con las que se pinta.
 */
const STYLES: Record<Place['kind'], { font: string; px: number; color: string; halo: number; opacity: number }> = {
  town: { font: '600', px: 15, color: COLORS.label, halo: 3, opacity: 1 },
  river: { font: 'italic 600', px: 15, color: COLORS.riverLabel, halo: 3, opacity: 1 },
  next: { font: '600', px: 13, color: COLORS.nextLabel, halo: 6, opacity: 0.88 },
};

function draw(name: string, kind: Place['kind']): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  const font = `${STYLES[kind].font} ${STYLES[kind].px * SCALE}px 'Avenir Next', Avenir, 'Segoe UI', system-ui, sans-serif`;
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
  for (let i = 0; i < STYLES[kind].halo; i++) ctx.fillText(name, canvas.width / 2, canvas.height / 2);
  return canvas;
}

export interface Labels {
  group: Group;
  /** Ajusta tamaño y transparencia a la cámara y a la ventana. `shown`, de 0 a 1: se apartan cuando manda la cámara. */
  update: (camera: PerspectiveCamera, viewHeight: number, shown: number) => void;
  /** Vuelve a escribir los nombres en el idioma actual. */
  translate: () => void;
}

function write(name: string, kind: Place['kind']): { map: CanvasTexture; ratio: number } {
  const canvas = draw(name, kind);
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  return { map, ratio: canvas.width / canvas.height };
}

/** Topónimos fijos: siempre del mismo tamaño en pantalla y discretos de cerca. `neighbours`, por orden de preferencia. */
export function createLabels(
  ground: GroundSurface,
  town: Town,
  centre: MapPoint,
  azimuth: number,
  neighbours: readonly Neighbour[],
): Labels {
  const group = new Group();
  const next = neighbours.map(({ town: other, x, y }): Place => ({ name: () => townName(other), kind: 'next', x, y }));
  const sprites = [...findPlaces(ground, town, centre, azimuth, neighbours), ...next].map((place) => {
    const { map, ratio } = write(place.name(), place.kind);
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
    sprite.name = place.name();
    ground.place(place, sprite.position);
    sprite.position.y += 0.3;
    sprite.renderOrder = 4;
    group.add(sprite);
    return { place, sprite, ratio };
  });

  const secondary = sprites.filter(({ place }) => place.kind === 'next');
  const onScreen = new Vector3();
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
        const name = label.place.name();
        if (name === label.sprite.name) continue;
        label.sprite.name = name;
        label.sprite.material.map?.dispose();
        const { map, ratio } = write(name, label.place.kind);
        label.sprite.material.map = map;
        label.ratio = ratio;
      }
    },
    update: (camera, viewHeight, shown) => {
      group.visible = shown > 0;
      if (!group.visible) return;
      const height = (HEIGHT_PX / viewHeight) * 2 * Math.tan(MathUtils.degToRad(camera.fov / 2));
      // La proyección se lee antes de dibujar: sin esto sería la del fotograma anterior.
      camera.updateMatrixWorld();
      const view = { width: viewHeight * camera.aspect, height: viewHeight };
      const fixed: Box[] = [];
      const others: (Box | null)[] = [];
      const seen = secondary.map(({ sprite }) => sprite.visible);
      for (const { place, sprite, ratio } of sprites) {
        sprite.scale.set(height * ratio, height, 1);
        const distance = camera.position.distanceTo(sprite.position);
        sprite.material.opacity = shown * STYLES[place.kind].opacity * (0.2 + 0.8 * MathUtils.smoothstep(distance, 5.5, 9));
        const { x, y, z } = onScreen.copy(sprite.position).project(camera);
        const box = { x: ((x + 1) / 2) * view.width, y: ((1 - y) / 2) * view.height, w: HEIGHT_PX * ratio, h: HEIGHT_PX };
        sprite.visible = Math.abs(z) < 1 && !isHidden(camera, sprite);
        if (place.kind === 'next') others.push(sprite.visible ? box : null);
        else if (sprite.visible) fixed.push(box);
      }
      fitting(fixed, others, seen, view).forEach((fits, k) => (secondary[k].sprite.visible = fits));
    },
  };
}
