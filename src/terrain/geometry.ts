import { BufferAttribute, BufferGeometry, PlaneGeometry } from 'three';
import { BASE_Y, MODEL_SIZE } from '../config/app';

/** Plano horizontal del tamaño de la maqueta: +X es el este y -Z el norte. */
export function flatPlane(segments = 1): PlaneGeometry {
  const plane = new PlaneGeometry(MODEL_SIZE, MODEL_SIZE, segments, segments);
  plane.rotateX(-Math.PI / 2);
  return plane;
}

export function terrainGeometry(heights: Float32Array, segments: number, yPerMetre: number): PlaneGeometry {
  const geometry = flatPlane(segments);
  const position = geometry.getAttribute('position');
  for (let i = 0; i < heights.length; i++) position.setY(i, heights[i] * yPerMetre);
  geometry.computeVertexNormals();
  return geometry;
}

/** Los cuatro lados del bloque, cada uno recorrido de izquierda a derecha visto desde fuera. */
export function blockSides(segments: number): { normal: [number, number, number]; index: number[] }[] {
  const n = segments + 1;
  const run = Array.from({ length: n }, (_, i) => i);
  return [
    { normal: [0, 0, -1], index: run.map((i) => segments - i) },
    { normal: [-1, 0, 0], index: run.map((i) => i * n) },
    { normal: [0, 0, 1], index: run.map((i) => segments * n + i) },
    { normal: [1, 0, 0], index: run.map((i) => (segments - i) * n + segments) },
  ];
}

/** Corte del bloque: cuatro paredes que siguen el borde exacto del relieve hasta la base. */
export function skirtGeometry(terrain: PlaneGeometry, segments: number): BufferGeometry {
  const src = terrain.getAttribute('position');
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  for (const side of blockSides(segments)) {
    const first = positions.length / 3;
    side.index.forEach((v, i) => {
      positions.push(src.getX(v), src.getY(v), src.getZ(v), src.getX(v), BASE_Y, src.getZ(v));
      normals.push(...side.normal, ...side.normal);
      if (i === 0) return;
      const a = first + (i - 1) * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    });
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
  geometry.setIndex(indices);
  return geometry;
}
