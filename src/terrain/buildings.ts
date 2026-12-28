import {
  BoxGeometry,
  BufferAttribute,
  Color,
  InstancedBufferAttribute,
  InstancedMesh,
  MeshStandardMaterial,
  Object3D,
  Vector3,
} from 'three';
import { COLORS, MODEL_SIZE, QUALITY, reducedMotion } from '../config/app';
import type { Footprint } from '../overlays/overlays';
import { packBlocks, type Block } from './blocks';
import { floodedBuildings } from './flooded';
import type { GroundSurface, MapPoint } from './ground';
import { glowAt, savedBuildings, WAVE_SECONDS, waveStarts } from './saved';

export interface Buildings {
  mesh: InstancedMesh;
  /** Retira los edificios que quedan debajo de una pieza; vuelven al quitarla. */
  makeRoom: (covers: (x: number, y: number, margin: number) => boolean) => void;
  /**
   * Pinta de carmesí los edificios inundados. Con `keep`, durante la tormenta, el agua tiene que
   * mantenerse un momento y los que ya están pintados siguen así.
   */
  wet: (depths: Uint16Array | null, keep?: boolean) => void;
  /** Compara dos resultados: pinta al instante los edificios inundados, sin transición. */
  peek: (depths: Uint16Array) => void;
  /** Dónde están los edificios a la vista que se mojan con `after` y con `before` no. */
  newlyWet: (before: Uint16Array, after: Uint16Array) => MapPoint[];
  /**
   * Ola dorada por los edificios secos con `mine` que se habrían mojado con `without`. `along` crece río abajo. Con
   * movimiento reducido no hay.
   */
  flashSaved: (mine: Uint16Array, without: Uint16Array, along: (point: MapPoint) => number) => void;
  /** Hunde los edificios en el suelo: 0 los esconde del todo y 1 los deja en su sitio. */
  rise: (amount: number) => void;
  /** Avanza las transiciones. Devuelve true mientras quede alguna. */
  update: (dt: number) => boolean;
}

/** Con la tormenta en marcha se mira uno de cada tantos fotogramas del motor, que da unos 30 por segundo. */
const CHECK_EVERY = 5;
/** Miradas seguidas con agua para dar un edificio por inundado: un tercio de segundo. */
const CHECKS_HELD = 3;
/** Metros que bajan los edificios para quedar enterrados, también en las laderas. */
const BURIED_M = 40;

/** Prisma de lado 1 apoyado en el suelo: paredes crema, tejado terracota y sin cara inferior. */
function prism(): BoxGeometry {
  const box = new BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const normals = box.getAttribute('normal');
  const colors = new Float32Array(normals.count * 3);
  const wall = new Color(COLORS.wall);
  const roof = new Color(COLORS.roof);
  for (let i = 0; i < normals.count; i++) (normals.getY(i) > 0.5 ? roof : wall).toArray(colors, i * 3);
  box.setAttribute('color', new BufferAttribute(colors, 3));
  const index = [...box.index!.array];
  box.setIndex(index.filter((_, i) => normals.getY(index[i - (i % 3)]) > -0.5));
  return box;
}

/** Edificios de maqueta: una sola malla con copias, sobre la huella urbana oficial. */
export function createBuildings(
  ground: GroundSurface,
  footprint: Footprint,
  river: Uint8Array | null,
): Buildings {
  const { size } = footprint;
  const n = QUALITY.segments;
  const { yPerMetre } = ground;
  /** Los edificios no siguen la exageración de cada relieve: así miden lo mismo en todas partes. */
  const wallPerMetre = (MODEL_SIZE / ground.sideM) * 1.6;
  /** Centro y esquinas de un edificio, en fracción del mapa. */
  const pointsOf = ({ x, y, halfLength, halfDepth, angle }: Block): MapPoint[] =>
    [[0, 0], [-1, -1], [-1, 1], [1, -1], [1, 1]].map(([i, j]) => {
      const u = i * halfLength;
      const v = j * halfDepth;
      return {
        x: (x + u * Math.cos(angle) - v * Math.sin(angle)) / size,
        y: (y + u * Math.sin(angle) + v * Math.cos(angle)) / size,
      };
    });
  const lowestLand = (points: readonly MapPoint[]): number | null => {
    let lowest = Infinity;
    for (const point of points) {
      const metres = ground.metresAt(point);
      if (metres < 0.5 || river?.[Math.floor(point.y * n) * n + Math.floor(point.x * n)]) return null;
      lowest = Math.min(lowest, metres);
    }
    return lowest;
  };
  /** De dónde puede venir una inundación: el cauce, la ría y el mar. */
  const source =
    river &&
    river.map((is, cell) => {
      const col = cell % n;
      const centre = { x: (col + 0.5) / n, y: ((cell - col) / n + 0.5) / n };
      return is || ground.metresAt(centre) <= 0 ? 1 : 0;
    });

  const helper = new Object3D();
  const spot = new Vector3();
  const placed = packBlocks(footprint.pixels, size).flatMap((block, k) => {
    const points = pointsOf(block);
    const lowest = lowestLand(points);
    if (lowest === null) return [];
    const map = { x: block.x / size, y: block.y / size };
    ground.place(map, spot);
    // Más alto donde el casco es más denso, con una variación fija para que no parezca una losa.
    const metres = 6 + 9 * block.density + 3.5 * ((k * 0.618) % 1);
    const base = lowest * yPerMetre - 0.01;
    helper.position.set(spot.x, base, spot.z);
    helper.rotation.y = -block.angle;
    helper.scale.set(
      ((2 * block.halfLength) / size) * MODEL_SIZE,
      spot.y + metres * wallPerMetre - base,
      ((2 * block.halfDepth) / size) * MODEL_SIZE,
    );
    helper.updateMatrix();
    return [
      { ...map, margin: block.halfDepth / size, matrix: helper.matrix.clone(), points, held: 0, wet: 0, goal: 0 },
    ];
  });

  const material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 });
  // Inundación y realce de cada edificio, de 0 a 1: se mezclan en la GPU sobre su color base.
  const geometry = prism();
  const state = new InstancedBufferAttribute(new Float32Array(Math.max(1, placed.length) * 2), 2);
  geometry.setAttribute('aState', state);
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      uFloodedWall: { value: new Color(COLORS.floodedWall) },
      uFloodedRoof: { value: new Color(COLORS.floodedRoof) },
      // Algo por encima de su color: brilla sin necesidad de otra luz.
      uSaved: { value: new Color(COLORS.saved).multiplyScalar(1.25) },
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        uniform vec3 uFloodedWall, uFloodedRoof, uSaved;
        attribute vec2 aState;`)
      .replace(
        '#include <color_vertex>',
        `#include <color_vertex>
        vColor.rgb = mix(vColor.rgb, normal.y > 0.5 ? uFloodedRoof : uFloodedWall, aState.x);
        vColor.rgb = mix(vColor.rgb, uSaved, aState.y);`,
      );
  };
  const mesh = new InstancedMesh(geometry, material, Math.max(1, placed.length));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  /** Edificio que ocupa cada copia dibujada. */
  let shown: typeof placed = [];
  /** Segundos que lleva la ola dorada y cuándo le toca a cada edificio. */
  let wave = WAVE_SECONDS;
  let starts = new Map<(typeof placed)[number], number>();
  const paint = (): void => {
    shown.forEach((building, slot) => state.setXY(slot, building.wet, 0.95 * glowAt(starts.get(building) ?? null, wave)));
    state.needsUpdate = true;
  };
  const outlines = placed.map(({ points }) => points);
  const flooded = (depths: Uint16Array): boolean[] => floodedBuildings(outlines, depths, n, source);
  /** Los dos resultados que se comparan no cambian: basta con mirarlos una vez. */
  const results = new WeakMap<Uint16Array, boolean[]>();
  const resultOf = (depths: Uint16Array): boolean[] => {
    const known = results.get(depths) ?? flooded(depths);
    results.set(depths, known);
    return known;
  };
  let frames = 0;

  const tint = new Color();
  const makeRoom: Buildings['makeRoom'] = (covers) => {
    let next = 0;
    shown = [];
    placed.forEach((building, k) => {
      const { x, y, margin, matrix } = building;
      if (covers(x, y, margin)) return;
      shown.push(building);
      mesh.setMatrixAt(next, matrix);
      mesh.setColorAt(next, tint.setScalar(0.93 + 0.1 * ((k * 0.382) % 1)));
      next++;
    });
    mesh.count = next;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    paint();
  };
  makeRoom(() => false);
  return {
    mesh,
    makeRoom,
    rise: (amount) => {
      mesh.position.y = (amount - 1) * BURIED_M * yPerMetre;
    },
    wet: (depths, keep = false) => {
      if (keep && depths) {
        if (++frames % CHECK_EVERY !== 0) return;
        const now = flooded(depths);
        placed.forEach((building, k) => {
          building.held = now[k] ? building.held + 1 : 0;
          if (building.held >= CHECKS_HELD) building.goal = 1;
        });
        return;
      }
      const now = depths && resultOf(depths);
      placed.forEach((building, k) => {
        building.held = 0;
        building.goal = now?.[k] ? 1 : 0;
      });
      // Al cambiar de vista se corta la ola.
      wave = WAVE_SECONDS;
      paint();
    },
    peek: (depths) => {
      const now = resultOf(depths);
      placed.forEach((building, k) => {
        building.held = 0;
        building.wet = building.goal = now[k] ? 1 : 0;
      });
      wave = WAVE_SECONDS;
      paint();
    },
    newlyWet: (before, after) => {
      const [was, is] = [resultOf(before), resultOf(after)];
      const visible = new Set(shown);
      return placed.filter((building, k) => is[k] && !was[k] && visible.has(building)).map(({ x, y }) => ({ x, y }));
    },
    flashSaved: (mine, without, along) => {
      if (reducedMotion.matches) return;
      const saved = savedBuildings(resultOf(without), resultOf(mine));
      const when = waveStarts(saved, placed.map(along));
      starts = new Map(placed.flatMap((building, k) => (when[k] === null ? [] : [[building, when[k]] as const])));
      if (starts.size > 0) wave = 0;
    },
    update: (dt) => {
      let busy = wave < WAVE_SECONDS;
      if (busy) wave += dt;
      for (const building of placed) {
        if (building.wet === building.goal) continue;
        const step = dt / 0.6;
        const gap = building.goal - building.wet;
        building.wet = Math.abs(gap) <= step ? building.goal : building.wet + Math.sign(gap) * step;
        busy = true;
      }
      if (busy) paint();
      return busy;
    },
  };
}
