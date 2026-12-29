import { Group, Material, Mesh, Sprite, Texture, type BufferGeometry, type InstancedMesh } from 'three';
import { MODEL_SIZE, QUALITY } from '../config/app';
import { asphalted } from '../overlays/masks';
import type { Masks } from '../overlays/overlays';
import { mainCourse, toEdges, type Route } from '../scene/flight';
import { createFlowMarks, type FlowMarks } from '../scene/flowMarks';
import { createLabels, type Labels } from '../scene/labels';
import { VIEW_TILT } from '../scene/controls';
import { FORCING_DT, isBig } from '../sim/config';
import type { Terrain } from '../sim/engine';
import { inletCrossings, otherExits, riverCrossings, type Crossing } from '../sim/course';
import { planHydrology, type Hydrology, type Inlet } from '../sim/hydrology';
import { surveyGround } from '../sim/orient';
import { findStreams } from '../sim/snap';
import { bigRiverLand, riverLand } from '../sim/reach';
import { challengeFor, type Challenge } from '../game/challenge';
import { DAM_REACH_M, type Board } from '../game/rules';
import { townCentre, ZoneMap } from '../game/zones';
import riverTable from '../data/ibai-bideak.json';
import inletTable from '../data/ibai-sarrerak.json';
import { skirtGeometry, terrainGeometry } from '../terrain/geometry';
import { smoothShore } from '../terrain/shore';
import { GroundSurface, toFraction, type MapPoint } from '../terrain/ground';
import { terrainMaterial, woodMaterial } from '../terrain/materials';
import { createFalls, type Falls } from '../water/falls';
import { createFlood, type Flood } from '../water/flood';
import { createSea, type Sea } from '../water/sea';
import { HOME, type Town } from './frame';
import type { TownData } from './loader';
import { neighboursIn } from './neighbours';
import { bestAzimuth, HOME_AZIMUTH, scaleOf } from './scale';

/** Lo que solo se puede preparar cuando llegan las capas de ríos y casco. */
export interface Waterways {
  falls: Falls;
  board: Board;
  terrain: Terrain;
  river: Uint8Array;
  /** Celdas cuyo cauce más próximo es un río grande y encajonado. */
  bigRiver: Uint8Array;
  /** Celdas próximas a los ríos que entran en el encuadre. */
  riverside: Uint8Array;
  challenge: Challenge;
  /** Zonas de la colocación asistida. */
  zones: ZoneMap;
  /** Centro del casco urbano, en fracción del lado. */
  centre: MapPoint;
}

/** Maqueta de una localidad: todo lo suyo cuelga de `root`, para poder liberarlo de una vez. */
export interface World {
  town: Town;
  coastal: boolean;
  root: Group;
  ground: GroundSurface;
  /** Malla del relieve, para lo que se pinta pegado a él. */
  terrain: BufferGeometry;
  /** Solo en la costa: en el interior no hay plano de mar. */
  sea: Sea | null;
  flood: Flood;
  /** Punto de vista: giro en grados y altura del borde de la maqueta, en unidades de escena. */
  view: { azimuth: number; rim: number };
  /** Por dónde va el vuelo de bienvenida. */
  route: Route;
  addWaterways: (masks: Masks) => Waterways;
  /** Rótulos; null hasta que llegan las capas. */
  labels: Labels | null;
  /** Por dónde entra y sale el río principal o, si no lo hay, por dónde entra el agua; null si no se marca nada. */
  flow: FlowMarks | null;
}

const RIVERS = riverTable as unknown as Record<string, [number, number][] | undefined>;
const INLETS = inletTable as unknown as Record<string, Inlet[] | undefined>;
/** Alto que se reserva en Ondarroa para encuadrar la maqueta. */
const HOME_RIM = 0.8;

/** `towns`: el índice de municipios, de donde salen los rótulos de los vecinos. */
export function createWorld({ town, frame, relief }: TownData, towns: readonly Town[]): World {
  const n = QUALITY.segments;
  const manual = town.id === HOME.id;
  const { heights, cells, coastal } = relief;
  const inlets = INLETS[town.id] ?? [];
  const km2 = inlets.reduce((sum, inlet) => sum + inlet[2], 0);
  const big = !manual && isBig(frame.sideM, km2);
  const scale = scaleOf(relief, frame.sideM, MODEL_SIZE);
  if (manual) Object.assign(scale, { exaggeration: 1.6, yPerMetre: (MODEL_SIZE / frame.sideM) * 1.6 });

  const geometry = terrainGeometry(coastal ? smoothShore(heights, n + 1) : heights, n, scale.yPerMetre);
  const terrain = new Mesh(geometry, terrainMaterial(relief, scale, town.precipitacionAnualMm));
  const skirt = new Mesh(skirtGeometry(geometry, n), woodMaterial());
  for (const mesh of [terrain, skirt]) mesh.castShadow = mesh.receiveShadow = true;
  const sea = coastal ? createSea(cells, n, scale) : null;
  const ground = new GroundSurface(heights, n, scale, !manual);
  const flood = createFlood(geometry, ground, n, sea?.mesh ?? null);

  const course = mainCourse(RIVERS[town.id] ?? [], inlets, (point) => ground.metresAt(point), frame.sideM);

  const root = new Group();
  root.add(terrain, skirt, flood.mesh);
  if (sea) root.add(sea.mesh);

  let edge = 0;
  for (let k = 0; k <= n; k++) {
    for (const v of [k, k * (n + 1), k * (n + 1) + n, n * (n + 1) + k]) edge = Math.max(edge, heights[v]);
  }

  const world: World = {
    town,
    coastal,
    labels: null,
    flow: null,
    root,
    ground,
    terrain: geometry,
    sea,
    flood,
    view: {
      azimuth: manual ? HOME_AZIMUTH : bestAzimuth(relief, n, scale, VIEW_TILT),
      rim: manual ? HOME_RIM : edge * scale.yPerMetre,
    },
    route: {
      course: course && toEdges(course, inlets),
      top: ground.top,
      heightAt: (x, z) => Math.max(0, ground.metresAt({ x: toFraction(x), y: toFraction(z) })) * scale.yPerMetre,
    },
    addWaterways: ({ urban, river, streets }) => {
      const casco = urban ?? new Uint8Array(n * n);
      const paved = streets ? casco.map((is, cell) => is | streets[cell]) : casco;
      const plan = planHydrology({
        n,
        sideM: frame.sideM,
        cells,
        river,
        paved,
        coastal,
        inlets,
        manual,
      });
      const falls = createFalls(geometry, plan, n);
      const centre = townCentre(casco, n, frame.sideM, frame.core);
      const labels = createLabels(ground, town, centre, world.view.azimuth, neighboursIn(towns, town, frame, centre));
      world.labels = labels;
      root.add(falls.mesh, labels.group);
      const named = RIVERS[town.id];
      let crossings: Crossing[] = [];
      if (!named) crossings = inletCrossings(plan.routes.map(({ path }) => path), n, frame.sideM);
      // Si el río acaba en el mar o en una ría, el sentido ya se ve y la marea lo invierte: sin flechas.
      else if (!coastal && !plan.sea.includes(1)) {
        const rivers = { n, sideM: frame.sideM, cells, river: plan.river, named, inlets };
        const main = riverCrossings(rivers);
        // En las divisorias de aguas, también la salida de los demás cauces parecidos.
        crossings = [...main, ...otherExits(rivers, main)];
      }
      if (crossings.length > 0) {
        world.flow = createFlowMarks(ground, crossings);
        root.add(world.flow.group);
      }
      const survey = surveyGround(cells, plan.river, { n, sideM: frame.sideM, wide: !manual });
      const board = {
        ...survey,
        cells,
        urban: casco,
        soil: asphalted(casco, plan.river.map((is, cell) => is | plan.channel[cell]), n, frame.sideM),
        streams: findStreams(survey),
        damMax: damLimit(plan, manual),
      };
      return {
        falls,
        river: plan.river,
        bigRiver: bigRiverLand(plan, n, frame.sideM),
        riverside: riverLand(plan, n, frame.sideM),
        challenge: challengeFor({
          home: manual,
          big,
          km2,
          urban: casco.reduce((sum, is) => sum + is, 0) / casco.length,
          sea: plan.sea.some((is) => is > 0),
          slope: meanSlope(cells, n, frame.sideM),
        }),
        board,
        centre,
        zones: new ZoneMap(board, plan.course, centre),
        terrain: engineTerrain(plan, casco, paved, frame.sideM, manual),
      };
    },
  };
  return world;
}

/** Pendiente media, en metros por metro. */
function meanSlope(cells: Float32Array, n: number, sideM: number): number {
  let sum = 0;
  for (let row = 0; row < n - 1; row++) {
    for (let col = 0; col < n - 1; col++) {
      const i = row * n + col;
      sum += Math.hypot(cells[i + 1] - cells[i], cells[i + n] - cells[i]);
    }
  }
  return sum / (n - 1) ** 2 / (sideM / n);
}

/** Las presas se admiten hasta cierta altura sobre el río; en Ondarroa, sobre el mar. */
const damLimit = ({ course, zBase }: Hydrology, manual: boolean): number =>
  DAM_REACH_M + (manual || course.length === 0 ? 0 : Math.max(0, zBase[course[0]]));

const engineTerrain = (
  { zBase, channel, rough, sea, closed, sources, flowScale }: Hydrology,
  urban: Uint8Array,
  paved: Uint8Array,
  sideM: number,
  manual: boolean,
): Terrain => ({
  n: QUALITY.segments,
  // Con el paso largo del móvil, los ríos rápidos desaguan de más (Tolosa inundaba un tercio menos que en
  // PC). Con el corto se hacen las mismas cuentas. Ondarroa conserva el de su calibración manual.
  dtSim: manual ? QUALITY.dtSim : FORCING_DT,
  sideM,
  wide: !manual,
  zBase,
  channel,
  urban,
  paved,
  rough,
  sea,
  closed,
  sources,
  flowScale,
  manual,
});

/**
 * Libera la memoria de la GPU de una localidad: geometrías, materiales y las texturas que cada malla
 * declara en `userData.textures`. Las capas oficiales se liberan aparte, con `clearOverlays`.
 */
export function disposeTownGroup(root: Group): void {
  root.traverse((object) => {
    if (!(object instanceof Mesh || object instanceof Sprite)) return;
    object.geometry.dispose();
    for (const material of [object.material].flat() as Material[]) {
      const { map } = material as Material & { map?: Texture | null };
      map?.dispose();
      material.dispose();
    }
    for (const texture of (object.userData.textures ?? []) as Texture[]) texture.dispose();
    (object as Partial<InstancedMesh>).dispose?.();
  });
  root.removeFromParent();
  root.clear();
}
