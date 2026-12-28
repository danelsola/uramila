import { Color, InstancedBufferAttribute, InstancedMesh, PlaneGeometry, ShaderMaterial, Vector3 } from 'three';
import { MODEL_SIZE } from '../config/app';
import type { GroundSurface } from '../terrain/ground';
import { DUST_SECONDS, LANDING } from './birth';

/** Motas del halo y hasta dónde se abre, en unidades de escena. */
const PUFFS = 22;
const REACH = 0.17;

export interface Dust {
  mesh: InstancedMesh;
  /** Prepara el halo de una pieza de `length` unidades que acaba de soltarse. */
  raise: (piece: { x: number; y: number; angle: number }, length: number) => void;
  /** `age`: segundos desde que se soltó la pieza. Devuelve true mientras quede polvo por ver. */
  show: (age: number) => boolean;
}

/** Halo de polvo al caer una presa o un muro. Una sola malla, siempre la misma: solo hay una pieza cayendo cada vez. */
export function createDust(ground: GroundSurface): Dust {
  const geometry = new PlaneGeometry(1, 1);
  /** De dónde sale cada mota y hacia dónde se abre, en la escena. */
  const [from, out] = [0, 1].map(() => new InstancedBufferAttribute(new Float32Array(PUFFS * 3), 3));
  geometry.setAttribute('from', from);
  geometry.setAttribute('out1', out);
  const age = { value: 1 };
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uAge: age, uColor: { value: new Color('#EADFCB') } },
    vertexShader: `
      uniform float uAge;
      attribute vec3 from;
      attribute vec3 out1;
      varying vec2 vUv;
      void main() {
        vUv = uv * 2.0 - 1.0;
        float open = 1.0 - (1.0 - uAge) * (1.0 - uAge);
        vec4 centre = modelViewMatrix * vec4(from + out1 * open, 1.0);
        centre.xy += position.xy * mix(0.05, 0.15, open);
        gl_Position = projectionMatrix * centre;
      }`,
    fragmentShader: `
      uniform float uAge;
      uniform vec3 uColor;
      varying vec2 vUv;
      void main() {
        float soft = 1.0 - smoothstep(0.1, 1.0, length(vUv));
        gl_FragColor = vec4(uColor, 0.5 * soft * (1.0 - uAge) * (1.0 - uAge * 0.4));
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new InstancedMesh(geometry, material, PUFFS);
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  mesh.visible = false;
  const spot = new Vector3();
  return {
    mesh,
    raise: ({ x, y, angle }, length) => {
      const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
      for (let k = 0; k < PUFFS; k++) {
        // Repartidas por los dos lados largos; las de las puntas se abren también hacia fuera.
        const along = ((k >> 1) / (PUFFS / 2 - 1) - 0.5) * length;
        const side = k & 1 ? 1 : -1;
        const push = REACH * (0.7 + 0.3 * ((k * 0.618) % 1));
        const lean = (along / length) * push;
        ground.place({ x: x + (along * cos) / MODEL_SIZE, y: y + (along * sin) / MODEL_SIZE }, spot);
        from.setXYZ(k, spot.x, spot.y + 0.02, spot.z);
        out.setXYZ(k, lean * cos - side * push * sin, 0.03, lean * sin + side * push * cos);
      }
      from.needsUpdate = out.needsUpdate = true;
    },
    show: (since) => {
      age.value = Math.min(1, Math.max(0, (since - LANDING) / DUST_SECONDS));
      mesh.visible = since >= LANDING && age.value < 1;
      return since < LANDING + DUST_SECONDS;
    },
  };
}
