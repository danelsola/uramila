import {
  Color,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedMesh,
  PlaneGeometry,
  ShaderMaterial,
  type Matrix4,
} from 'three';
import { COLORS } from '../config/app';
import { MAX_PIECES } from '../sim/config';
import { waterClock } from '../water/sea';

/** Dos por pieza como mucho: la presa derrama por los dos lados de su coronación y el muro rompe por uno. */
const CAPACITY = MAX_PIECES * 2;

export interface Foam {
  mesh: InstancedMesh;
  /** Vacía la lista y, después, una tira por cada `add`: la base es su borde de abajo y `force` va de 0 a 1. */
  clear: () => void;
  add: (matrix: Matrix4, force: number) => void;
}

/** Tiras de espuma de presas y muros: una sola malla con copias que la GPU anima sola. */
export function createFoam(): Foam {
  const geometry = new PlaneGeometry(1, 1).translate(0, 0.5, 0);
  const force = new InstancedBufferAttribute(new Float32Array(CAPACITY), 1);
  force.setUsage(DynamicDrawUsage);
  geometry.setAttribute('force', force);
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: 2,
    uniforms: { uTime: waterClock, uColor: { value: new Color(COLORS.foam) } },
    vertexShader: `
      attribute float force;
      varying float vForce;
      varying vec2 vAt;
      void main() {
        vForce = force;
        // Mismo grano en todas: el largo cuenta en unidades de escena.
        vAt = vec2(uv.x * length(instanceMatrix[0].xyz), uv.y);
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uColor;
      varying float vForce;
      varying vec2 vAt;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
      }
      void main() {
        if (vForce < 0.02) discard;
        // El borde de arriba sube y baja a trozos; por dentro, burbujas que corren.
        float crest = (0.25 + 0.75 * noise(vec2(vAt.x * 42.0, uTime * 2.6))) * (0.45 + 0.55 * vForce);
        float body = 1.0 - smoothstep(crest * 0.45, crest, vAt.y);
        float grain = 0.55 + 0.45 * noise(vec2(vAt.x * 95.0, vAt.y * 4.0 - uTime * 3.4));
        gl_FragColor = vec4(uColor, 0.9 * body * grain * smoothstep(0.0, 0.35, vForce));
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new InstancedMesh(geometry, material, CAPACITY);
  mesh.frustumCulled = false;
  mesh.renderOrder = 3; // Sobre el agua.
  mesh.count = 0;
  return {
    mesh,
    clear: () => {
      mesh.count = 0;
    },
    add: (matrix, value) => {
      if (mesh.count >= CAPACITY || value < 0.02) return;
      mesh.setMatrixAt(mesh.count, matrix);
      force.setX(mesh.count++, value);
      mesh.instanceMatrix.needsUpdate = force.needsUpdate = true;
    },
  };
}
