import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DynamicDrawUsage,
  MathUtils,
  Mesh,
  ShaderMaterial,
} from 'three';
import { BASE_Y } from '../config/app';
import type { Hydrology } from '../sim/hydrology';
import { blockSides } from '../terrain/geometry';
import { FALL } from './palette';
import { waterClock } from './sea';

export interface Falls {
  mesh: Mesh;
  /** Caudal del río entre 0 y 1, y calados en milímetros si hay simulación. */
  setFlow: (river: number, depths: Uint16Array | null) => void;
}

/** Cortina de agua por el corte del bloque, donde el agua llega al borde. */
export function createFalls(ground: BufferGeometry, { gates, sea, mouth }: Hydrology, n: number): Falls {
  const src = ground.getAttribute('position');
  const sides = blockSides(n);
  const positions: number[] = [];
  const coords: number[] = [];
  const indices: number[] = [];
  /** Celda del motor que alimenta cada columna de la cortina. */
  const feeders: number[] = [];
  sides.forEach((side, s) => {
    const first = positions.length / 3;
    side.index.forEach((v, i) => {
      const x = src.getX(v) + side.normal[0] * 0.012;
      const z = src.getZ(v) + side.normal[2] * 0.012;
      const top = Math.max(0, src.getY(v)) + 0.006;
      positions.push(x, top, z, x, BASE_Y, z);
      const along = s * 10 + (i / n) * 10;
      coords.push(along, 0, along, 1);
      const row = Math.min(n - 1, Math.floor(v / (n + 1)));
      const col = Math.min(n - 1, v % (n + 1));
      feeders.push(row * n + col);
      if (i === 0) return;
      const a = first + (i - 1) * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    });
  });

  const kind = feeders.map((cell) => {
    if (gates[cell]) return 'river';
    return sea[cell] ? 'sea' : 'land';
  });

  /** En el mar la cortina se concentra frente a la desembocadura. */
  const nearMouth = feeders.map((cell) => {
    if (!mouth) return 0;
    const far = Math.hypot((cell % n) / n - mouth.x, Math.floor(cell / n) / n - mouth.y);
    return 1 - MathUtils.smoothstep(far, 0.19, 0.42);
  });

  const flow = new BufferAttribute(new Float32Array(feeders.length * 2), 1);
  flow.setUsage(DynamicDrawUsage);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(coords), 2));
  geometry.setAttribute('flow', flow);
  geometry.setIndex(indices);

  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: waterClock,
      uLight: { value: new Color(FALL.light) },
      uBlue: { value: new Color(FALL.blue) },
    },
    vertexShader: `
      attribute float flow;
      varying float vFlow;
      varying vec2 vUv;
      void main() {
        vFlow = flow;
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uLight, uBlue;
      varying float vFlow;
      varying vec2 vUv;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
      }
      void main() {
        if (vFlow < 0.01) discard;
        // Hilos verticales que caen: el agua acelera, así que el dibujo se estira hacia abajo.
        float fall = sqrt(vUv.y);
        float threads = noise(vec2(vUv.x * 13.0, fall * 1.6 - uTime * 0.9));
        float fine = noise(vec2(vUv.x * 38.0, fall * 3.4 - uTime * 1.9));
        float water = smoothstep(0.6 - vFlow * 0.55, 1.0 - vFlow * 0.3, threads * 0.65 + fine * 0.45);
        // Cada hilo se deshace a una altura distinta; con más caudal llega más abajo.
        float reach = (0.35 + 0.8 * vFlow) * (0.7 + 0.5 * noise(vec2(vUv.x * 5.0, 3.0)));
        float body = 1.0 - smoothstep(reach * 0.25, reach, vUv.y);
        float lip = 1.0 - smoothstep(0.0, 0.07, vUv.y);
        float alpha = max(water, lip * 0.8) * body * smoothstep(0.0, 0.45, vFlow);
        gl_FragColor = vec4(mix(uBlue, uLight, fine * 0.7 + 0.15), alpha * 0.85);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new Mesh(geometry, material);
  mesh.renderOrder = 3;

  const setFlow = (river: number, depths: Uint16Array | null): void => {
    kind.forEach((type, i) => {
      let value = depths ? Math.min(1, depths[feeders[i]] / 700) : 0;
      if (type === 'river') value = Math.max(value, 0.25 + 0.75 * river);
      else if (type === 'sea') value = Math.max(value, nearMouth[i] * (0.4 + 0.6 * river));
      flow.setX(i * 2, value);
      flow.setX(i * 2 + 1, value);
    });
    flow.needsUpdate = true;
  };
  setFlow(0, null);
  return { mesh, setFlow };
}
