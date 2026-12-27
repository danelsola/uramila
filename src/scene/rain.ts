import { BufferAttribute, BufferGeometry, Color, LineSegments, ShaderMaterial } from 'three';
import { MODEL_SIZE, QUALITY, reducedMotion } from '../config/app';

const TOP = 5;

export interface Rain {
  mesh: LineSegments;
  /** Densidad entre 0 y 1. Con movimiento reducido no llueve. */
  setDensity: (value: number) => void;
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
    uColor: { value: new Color('#93BCD6') },
  };
  const material = new ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: `
      uniform float uTime, uDensity;
      attribute vec4 seed;
      attribute float order;
      varying float vFade;
      void main() {
        float speed = 5.5 + 2.5 * fract(order * 57.0);
        float y = fract(seed.y - uTime * speed / ${TOP.toFixed(1)}) * ${TOP.toFixed(1)};
        vec3 p = vec3(seed.x * ${MODEL_SIZE.toFixed(1)}, y, seed.z * ${MODEL_SIZE.toFixed(1)});
        p += seed.w * vec3(-0.03, 0.26, 0.015);
        vFade = smoothstep(${TOP.toFixed(1)}, ${(TOP - 1).toFixed(1)}, y);
        gl_Position = order < uDensity
          ? projectionMatrix * modelViewMatrix * vec4(p, 1.0)
          : vec4(2.0, 2.0, 2.0, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 uColor;
      varying float vFade;
      void main() {
        gl_FragColor = vec4(uColor, 0.35 * vFade);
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
    update: (dt) => {
      uniforms.uTime.value = (uniforms.uTime.value + dt) % 1000;
    },
  };
}
