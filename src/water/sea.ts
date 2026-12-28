import {
  Color,
  DataTexture,
  DataUtils,
  HalfFloatType,
  LinearFilter,
  Mesh,
  MeshStandardMaterial,
  RedFormat,
} from 'three';
import { COLORS, reducedMotion } from '../config/app';
import { overlayUniforms } from '../overlays/overlays';
import { SEA_LEVEL, type Epoch } from '../sim/config';
import { flatPlane } from '../terrain/geometry';
import type { Scale } from '../town/scale';
import { BLEND_GLSL, LEVELS_GLSL } from '../terrain/materials';

/** Reloj compartido por todas las animaciones de agua. */
export const waterClock = { value: 0 };

/** Ondulación decorativa: inclina la normal, sin mover la superficie. El ruido evita que se vea una trama. */
export const RIPPLE_GLSL = `
  float rippleHash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 23758.5453); }
  float rippleNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(rippleHash(i), rippleHash(i + vec2(1.0, 0.0)), f.x),
      mix(rippleHash(i + vec2(0.0, 1.0)), rippleHash(i + vec2(1.0, 1.0)), f.x), f.y) - 0.5;
  }
  vec2 ripple(vec2 p, float t) {
    vec2 a = p * mat2(0.8, 0.6, -0.6, 0.8);
    return vec2(
      rippleNoise(a * vec2(3.0, 7.0) + vec2(t * 0.35, t * 0.2)) + 0.6 * rippleNoise(p * 13.0 - t * 0.5),
      rippleNoise(a * vec2(3.4, 6.0) + vec2(37.0 - t * 0.3, t * 0.25)) + 0.6 * rippleNoise(p * 12.0 + 51.0 + t * 0.45)
    );
  }`;

/** Metros hasta la costa más próxima. El DEM no trae batimetría: es la mejor pista de la hondura. */
function coastDistance(cells: Float32Array, n: number, sideM: number): DataTexture {
  const distance = Float32Array.from(cells, (z) => (z > 0 ? 0 : 1e6));
  const relax = (i: number, row: number, col: number, dr: number, dc: number, cost: number): void => {
    const r = row + dr;
    const c = col + dc;
    if (r >= 0 && c >= 0 && r < n && c < n) {
      distance[i] = Math.min(distance[i], distance[r * n + c] + cost);
    }
  };
  for (const dir of [1, -1]) {
    for (let k = 0; k < n * n; k++) {
      const i = dir === 1 ? k : n * n - 1 - k;
      const row = Math.floor(i / n);
      const col = i % n;
      relax(i, row, col, 0, -dir, 1);
      relax(i, row, col, -dir, 0, 1);
      relax(i, row, col, -dir, -dir, Math.SQRT2);
      relax(i, row, col, -dir, dir, Math.SQRT2);
    }
  }
  const half = Uint16Array.from(distance, (d) =>
    DataUtils.toHalfFloat(Math.min(6000, (d * sideM) / n)),
  );
  const texture = new DataTexture(half, n, n, RedFormat, HalfFloatType);
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export interface Sea {
  mesh: Mesh;
  /** El mar sube o baja a su ritmo hasta el nivel de la época o, con `seconds`, en ese tiempo justo; con 0, al instante. */
  setEpoch: (epoch: Epoch, seconds?: number) => void;
  /** Avanza la subida o bajada. Devuelve true mientras se mueva. */
  update: (dt: number) => boolean;
}

export function createSea(cells: Float32Array, n: number, { sideM, yPerMetre }: Scale): Sea {
  const coast = coastDistance(cells, n, sideM);
  const material = new MeshStandardMaterial({
    roughness: 0.32,
    metalness: 0,
    transparent: true,
  });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, overlayUniforms, {
      uTime: waterClock,
      uCoast: { value: coast },
      uShore: { value: new Color(COLORS.seaShore) },
      uMiddle: { value: new Color(COLORS.seaMiddle) },
      uDeep: { value: new Color(COLORS.seaDeep) },
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vMapPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMapPos = uv;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uCoast;
        uniform float uTime;
        uniform vec3 uShore, uMiddle, uDeep;
        varying vec2 vMapPos;
        ${BLEND_GLSL}
        ${LEVELS_GLSL}
        ${RIPPLE_GLSL}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float coast = texture2D(uCoast, vec2(vMapPos.x, 1.0 - vMapPos.y)).r;
        vec3 water = blendLayer(uShore, uMiddle, smoothstep(20.0, 900.0, coast));
        water = blendLayer(water, uDeep, smoothstep(800.0, 1900.0, coast));
        vec4 levels = uraLevels(vMapPos);
        diffuseColor.rgb = blendLayer(water, levels.rgb, levels.a);
        diffuseColor.a = mix(mix(0.82, 1.0, smoothstep(0.0, 90.0, coast)), 1.0, levels.a);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        vec2 tilt = ripple(vMapPos * 16.0, uTime) * 0.11;
        normal = normalize(normal + (viewMatrix * vec4(tilt.x, 0.0, tilt.y, 0.0)).xyz);`,
      );
  };
  const mesh = new Mesh(flatPlane(), material);
  mesh.userData.textures = [coast];
  mesh.receiveShadow = true;
  mesh.renderOrder = 1;

  let target = 0;
  /** Cambio con el tiempo contado: de dónde sale, lo que dura y la parte hecha, de 0 a 1. */
  let timed: { from: number; seconds: number; done: number } | null = null;
  return {
    mesh,
    setEpoch: (epoch, seconds) => {
      target = SEA_LEVEL[epoch] * yPerMetre;
      timed = seconds ? { from: mesh.position.y, seconds, done: 0 } : null;
      if (seconds === 0 || reducedMotion.matches) mesh.position.y = target;
    },
    update: (dt) => {
      const gap = target - mesh.position.y;
      if (gap === 0) return false;
      if (timed) {
        // Lineal, como el agua de la crecida: suben y bajan a la vez.
        timed.done = Math.min(1, timed.done + dt / timed.seconds);
        mesh.position.y = timed.done === 1 ? target : timed.from + (target - timed.from) * timed.done;
        return true;
      }
      mesh.position.y =
        Math.abs(gap) < 1e-5 ? target : mesh.position.y + gap * (1 - Math.exp(-dt * 2.6));
      return true;
    },
  };
}
