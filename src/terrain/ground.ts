import { Vector3, type Ray } from 'three';
import { MODEL_SIZE } from '../config/app';
import type { Grid } from '../sim/pieces';
import type { Scale } from '../town/scale';

/** Punto de la maqueta en fracción del lado: x hacia el este, y hacia el sur. */
export interface MapPoint {
  x: number;
  y: number;
}

export const toScene = (fraction: number): number => (fraction - 0.5) * MODEL_SIZE;
export const toFraction = (scene: number): number => scene / MODEL_SIZE + 0.5;

/** Relieve consultable: altura en un punto y cruce con un rayo, sin recorrer triángulos. */
export class GroundSurface {
  private readonly heights: Float32Array;
  private readonly segments: number;
  /** Cota más alta, en unidades de escena. */
  readonly top: number;
  /** Lado en metros y unidades de escena por metro de altura. */
  readonly sideM: number;
  readonly yPerMetre: number;
  /** Fuera de Ondarroa, las piezas alcanzan más. */
  readonly wide: boolean;

  constructor(heights: Float32Array, segments: number, { sideM, yPerMetre }: Scale, wide: boolean) {
    this.wide = wide;
    this.sideM = sideM;
    this.yPerMetre = yPerMetre;
    this.heights = heights;
    this.segments = segments;
    this.top = heights.reduce((a, b) => Math.max(a, b), 0) * yPerMetre;
  }

  /** La misma rejilla que usa el motor. */
  get grid(): Grid {
    return { n: this.segments, sideM: this.sideM, wide: this.wide };
  }

  /** Altura en metros. */
  metresAt({ x, y }: MapPoint): number {
    const { heights, segments } = this;
    const n = segments + 1;
    const px = Math.min(segments - 1e-4, Math.max(0, x * segments));
    const py = Math.min(segments - 1e-4, Math.max(0, y * segments));
    const col = Math.floor(px);
    const row = Math.floor(py);
    const fx = px - col;
    const fy = py - row;
    const i = row * n + col;
    return (
      (heights[i] * (1 - fx) + heights[i + 1] * fx) * (1 - fy) +
      (heights[i + n] * (1 - fx) + heights[i + n + 1] * fx) * fy
    );
  }

  /** Posición en la escena de un punto del mapa, sobre el terreno o el mar. */
  place(point: MapPoint, target = new Vector3()): Vector3 {
    const y = Math.max(0, this.metresAt(point)) * this.yPerMetre;
    return target.set(toScene(point.x), y, toScene(point.y));
  }

  /** Primer punto del mapa que toca el rayo, o null si no da en la maqueta. */
  raycast(ray: Ray): MapPoint | null {
    const { origin, direction } = ray;
    if (direction.y >= -1e-4) return null;
    const point = new Vector3();
    const above = (t: number): number => {
      ray.at(t, point);
      const map = { x: toFraction(point.x), y: toFraction(point.z) };
      if (map.x < 0 || map.x > 1 || map.y < 0 || map.y > 1) return 1;
      return point.y - Math.max(0, this.metresAt(map)) * this.yPerMetre;
    };
    let near = Math.max(0, (this.top - origin.y) / direction.y);
    const end = -origin.y / direction.y;
    const step = 0.03;
    for (let t = near; t <= end + step; t += step) {
      if (above(Math.min(t, end)) > 1e-5) {
        near = t;
        continue;
      }
      let far = Math.min(t, end);
      for (let k = 0; k < 8; k++) {
        const middle = (near + far) / 2;
        if (above(middle) > 0) near = middle;
        else far = middle;
      }
      ray.at(far, point);
      return { x: toFraction(point.x), y: toFraction(point.z) };
    }
    return null;
  }
}
