import { BufferAttribute, BufferGeometry, Color, DoubleSide, DynamicDrawUsage, Mesh, ShaderMaterial, Vector2 } from 'three';
import { Currents, POINTS } from './currents';
import type { Water } from '../sim/wire';

/** Los trazos van algo por encima del agua, en unidades de escena, para que la lámina no los corte. */
const LIFT = 0.008;
/** Ancho, en unidades de escena, y mínimo en píxeles: de lejos siguen siendo un hilo y no centellean. */
const WIDTH = 0.012;
const MIN_PX = 1.25;

export interface Streaks {
  mesh: Mesh;
  feed: (water: Water, mood: Uint8Array | null, anew: boolean) => void;
  update: (dt: number) => void;
}

/**
 * Filetes blancos que se deslizan con la corriente: una sola malla de cintas, siempre la misma, de la que solo cambian
 * las posiciones. `place` da el punto de la escena sobre el agua.
 */
export function createStreaks(
  n: number,
  count: number,
  opacity: { value: number },
  place: (x: number, y: number, out: Float32Array, at: number) => void,
): Streaks {
  const currents = new Currents(n, count);
  const vertices = count * POINTS * 2;
  const attribute = (size: number): BufferAttribute => {
    const made = new BufferAttribute(new Float32Array(vertices * size), size);
    return made.setUsage(DynamicDrawUsage);
  };
  const [position, way, force] = [attribute(3), attribute(3), attribute(1)];
  /** Lado de la cinta, -1 o 1, y sitio en el trazo, de 0 en la cabeza a 1 en la cola. */
  const strand = new BufferAttribute(new Float32Array(vertices * 2), 2);
  const index: number[] = [];
  for (let v = 0; v < vertices; v += 2) {
    const j = (v / 2) % POINTS;
    strand.setXY(v, -1, j / (POINTS - 1));
    strand.setXY(v + 1, 1, j / (POINTS - 1));
    if (j < POINTS - 1) index.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', position);
  geometry.setAttribute('way', way);
  geometry.setAttribute('force', force);
  geometry.setAttribute('strand', strand);
  geometry.setIndex(index);

  const size = { value: new Vector2(1, 1) };
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    uniforms: { uOpacity: opacity, uSize: size, uColor: { value: new Color('#F6FCFC') } },
    vertexShader: `
      uniform vec2 uSize;
      attribute vec3 way;
      attribute float force;
      attribute vec2 strand;
      varying float vForce;
      varying float vSide;
      void main() {
        vec4 here = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        vec4 next = projectionMatrix * modelViewMatrix * vec4(position + way, 1.0);
        vec2 run = (next.xy / next.w - here.xy / here.w) * uSize;
        float far = length(run);
        vec2 across = far > 1e-5 ? vec2(-run.y, run.x) / far : vec2(0.0);
        // Ancho en píxeles, con un mínimo; la cola se afila.
        float wide = max(${MIN_PX.toFixed(2)}, ${WIDTH.toFixed(4)} * projectionMatrix[1][1] * uSize.y * 0.5 / here.w);
        here.xy += across * strand.x * wide * mix(1.0, 0.45, strand.y) / uSize * here.w;
        vForce = force * smoothstep(1.0, 0.25, strand.y) * smoothstep(0.0, 0.12, strand.y + 0.04);
        vSide = strand.x;
        gl_Position = force > 0.0 ? here : vec4(2.0, 2.0, 2.0, 1.0);
      }`,
    fragmentShader: `
      uniform float uOpacity;
      uniform vec3 uColor;
      varying float vForce;
      varying float vSide;
      void main() {
        gl_FragColor = vec4(uColor, 0.62 * uOpacity * vForce * (1.0 - 0.5 * vSide * vSide));
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 3; // Sobre el agua.
  mesh.onBeforeRender = (renderer) => {
    renderer.getSize(size.value);
    material.uniformsNeedUpdate = true;
  };

  const spots = new Float32Array(POINTS * 3);
  const fill = (): void => {
    const { trail, alpha } = currents;
    const at = position.array as Float32Array;
    const to = way.array as Float32Array;
    const shown = force.array as Float32Array;
    for (let k = 0; k < count; k++) {
      const first = k * POINTS * 2;
      shown.fill(alpha[k], first, first + POINTS * 2);
      if (alpha[k] === 0) continue;
      for (let j = 0; j < POINTS; j++) place(trail[first + j * 2], trail[first + j * 2 + 1], spots, j * 3);
      for (let j = 0; j < POINTS; j++) {
        const [a, b] = [Math.max(0, j - 1) * 3, Math.min(POINTS - 1, j + 1) * 3];
        for (let c = 0; c < 3; c++) {
          const v = (first + j * 2) * 3 + c;
          at[v] = at[v + 3] = spots[j * 3 + c] + (c === 1 ? LIFT : 0);
          to[v] = to[v + 3] = spots[b + c] - spots[a + c];
        }
      }
    }
    for (const changed of [position, way, force]) changed.needsUpdate = true;
  };
  return {
    mesh,
    feed: (water, mood, anew) => currents.feed(water, mood, anew),
    update: (dt) => {
      currents.step(dt);
      fill();
    },
  };
}
