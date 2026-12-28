import { BufferAttribute, BufferGeometry, Color, LineSegments, ShaderMaterial } from 'three';
import { MODEL_SIZE, QUALITY, reducedMotion } from '../config/app';
import type { Rain as Kind } from '../sim/config';

const TOP = 5;
/** Cómo cae cada lluvia: largo de los trazos, velocidad, color y opacidad. Sobre un cielo más oscuro, más clara. */
const LOOKS: Record<Kind, { long: number; speed: number; color: string; alpha: number }> = {
  zirimiriLuzea: { long: 0.2, speed: 0.8, color: '#8DB4CC', alpha: 0.36 },
  zaparrada: { long: 0.34, speed: 1.2, color: '#F1F7FB', alpha: 0.44 },
  euriJasa: { long: 0.4, speed: 1.35, color: '#E4F0F8', alpha: 0.42 },
};

export interface Rain {
  mesh: LineSegments;
  /** Densidad entre 0 y 1. Con movimiento reducido no llueve. */
  setDensity: (value: number) => void;
  /** Cambia el aspecto de la lluvia. La densidad va aparte. */
  setKind: (kind: Kind) => void;
  update: (dt: number) => void;
}

/** Lluvia: segmentos finos que la GPU mueve sola; la CPU solo cambia el tiempo y la densidad. */
export function createRain(): Rain {
  const count = QUALITY.raindrops;
  const seeds = new Float32Array(count * 2 * 4);
  for (let i = 0; i < count; i++) {
    const drop = [Math.random() - 0.5, Math.random(), Math.random() - 0.5];
    for (const end of [0, 1]) seeds.set([...drop, end], (i * 2 + end) * 4);
  }
  const order = new Float32Array(count * 2);
  for (let i = 0; i < order.length; i++) order[i] = Math.floor(i / 2) / count;

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(count * 2 * 3), 3));
  geometry.setAttribute('seed', new BufferAttribute(seeds, 4));
  geometry.setAttribute('order', new BufferAttribute(order, 1));
  const uniforms = {
    uTime: { value: 0 },
    uDensity: { value: 0 },
    uColor: { value: new Color() },
    uLong: { value: 0 },
    uAlpha: { value: 0 },
  };
  let pace = 1;
  const material = new ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: `
      uniform float uTime, uDensity, uLong;
      attribute vec4 seed;
      attribute float order;
      varying float vFade;
      void main() {
        float speed = 5.5 + 2.5 * fract(order * 57.0);
        float y = fract(seed.y - uTime * speed / ${TOP.toFixed(1)}) * ${TOP.toFixed(1)};
        vec3 p = vec3(seed.x * ${MODEL_SIZE.toFixed(1)}, y, seed.z * ${MODEL_SIZE.toFixed(1)});
        p += seed.w * uLong * vec3(-0.115, 1.0, 0.058);
        vFade = smoothstep(${TOP.toFixed(1)}, ${(TOP - 1).toFixed(1)}, y);
        gl_Position = order < uDensity
          ? projectionMatrix * modelViewMatrix * vec4(p, 1.0)
          : vec4(2.0, 2.0, 2.0, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uAlpha;
      varying float vFade;
      void main() {
        gl_FragColor = vec4(uColor, uAlpha * vFade);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new LineSegments(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  mesh.visible = false;
  return {
    mesh,
    setDensity: (value) => {
      uniforms.uDensity.value = value;
      mesh.visible = value > 0 && !reducedMotion.matches;
    },
    setKind: (kind) => {
      const { long, speed, color, alpha } = LOOKS[kind];
      uniforms.uLong.value = long;
      uniforms.uColor.value.set(color);
      uniforms.uAlpha.value = alpha;
      pace = speed;
    },
    update: (dt) => {
      uniforms.uTime.value = (uniforms.uTime.value + dt * pace) % 1000;
    },
  };
}
