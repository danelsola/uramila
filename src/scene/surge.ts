import { CanvasTexture, InstancedMesh, MeshBasicMaterial, Object3D, PlaneGeometry } from 'three';
import { MODEL_SIZE, reducedMotion } from '../config/app';
import type { GroundSurface, MapPoint } from '../terrain/ground';
import { chevrons } from './flowMarks';

/** Lo que dura el empuje a la vista y lo que tarda en llegar del muro a la salida. */
export const SURGE_SECONDS = 3.2;
const REACH_SECONDS = 1.1;
const FADE_SECONDS = 0.45;
/** Unidades de escena: lado de cada marca, distancia entre dos, y lo que avanzan por segundo. */
const SIZE = 0.66;
const GAP = 0.6;
const SPEED = 1.9;
/** Aire entre el agua y las marcas. */
const LIFT = 0.07;
const MOST = 40;

export interface Surge {
  mesh: InstancedMesh;
  /** Marcas que bajan por un recorrido, de aguas arriba a aguas abajo. `depths`: calado, en milímetros. */
  show: (path: readonly MapPoint[], depths: Uint16Array) => void;
  hide: () => void;
  /** Devuelve true mientras haya que redibujar. */
  update: (dt: number) => boolean;
}

/** Punto del recorrido, ya en la escena, con la distancia desde el muro y hacia dónde va. */
interface Station {
  x: number;
  y: number;
  z: number;
  turn: number;
}

/** El empuje del agua río abajo cuando un muro la acelera. Con movimiento reducido, las mismas marcas, quietas. */
export function createSurge(ground: GroundSurface): Surge {
  const map: CanvasTexture = chevrons();
  const material = new MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false });
  const mesh = new InstancedMesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), material, MOST);
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  mesh.visible = false;
  const helper = new Object3D();
  /** Puestos repartidos cada `GAP` / 8, para no volver a medir el recorrido en cada fotograma. */
  const STEP = GAP / 8;
  let stations: Station[] = [];
  let time = 0;

  const draw = (): void => {
    const still = reducedMotion.matches;
    const length = (stations.length - 1) * STEP;
    const front = still ? length : (length * Math.min(1, time / REACH_SECONDS));
    let used = 0;
    for (let at = still ? GAP / 2 : (time * SPEED) % GAP; at < length && used < MOST; at += GAP) {
      if (at > front) break;
      const { x, y, z, turn } = stations[Math.floor(at / STEP)];
      // Nacen junto al muro y se van en el borde, sin aparecer de golpe.
      const grown = Math.min(1, at / GAP, (length - at) / GAP);
      helper.position.set(x, y, z);
      helper.rotation.set(0, turn, 0);
      helper.scale.setScalar(Math.max(1e-3, SIZE * grown));
      helper.updateMatrix();
      mesh.setMatrixAt(used++, helper.matrix);
    }
    mesh.count = used;
    mesh.instanceMatrix.needsUpdate = true;
    material.opacity = still ? 1 : Math.min(1, time / 0.2, Math.max(0, SURGE_SECONDS - time) / FADE_SECONDS);
  };

  const hide = (): void => {
    mesh.visible = false;
  };

  return {
    mesh,
    hide,
    show: (path, depths) => {
      const { n } = ground.grid;
      const spots = resample(path, STEP / MODEL_SIZE);
      if (spots.length * STEP < 2 * GAP) return hide();
      stations = spots.map((spot, k) => {
        const cell = Math.min(n - 1, Math.floor(spot.y * n)) * n + Math.min(n - 1, Math.floor(spot.x * n));
        const { x, y, z } = ground.place(spot);
        const [from, to] = [spots[Math.max(0, k - 4)], spots[Math.min(spots.length - 1, k + 4)]];
        return { x, y: y + (depths[cell] / 1000) * ground.yPerMetre + LIFT, z, turn: -Math.atan2(to.y - from.y, to.x - from.x) };
      });
      time = 0;
      mesh.visible = true;
      draw();
    },
    update: (dt) => {
      if (!mesh.visible) return false;
      time += dt;
      if (time >= SURGE_SECONDS) hide();
      else if (!reducedMotion.matches) draw();
      else return false;
      return true;
    },
  };
}

/** Puntos a la misma distancia, dentro de la maqueta y con los quiebros suavizados. */
function resample(path: readonly MapPoint[], step: number): MapPoint[] {
  const even: MapPoint[] = [];
  let left = 0;
  for (let k = 1; k < path.length; k++) {
    const [a, b] = [path[k - 1], path[k]];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    for (; left < length; left += step) {
      const part = left / length;
      even.push({ x: a.x + part * (b.x - a.x), y: a.y + part * (b.y - a.y) });
    }
    left -= length;
  }
  const inside = ({ x, y }: MapPoint): boolean => x >= 0 && y >= 0 && x <= 1 && y <= 1;
  const REACH = 5;
  return even.filter(inside).map((_, k, all) => {
    const near = all.slice(Math.max(0, k - REACH), k + REACH + 1);
    return { x: near.reduce((sum, { x }) => sum + x, 0) / near.length, y: near.reduce((sum, { y }) => sum + y, 0) / near.length };
  });
}
