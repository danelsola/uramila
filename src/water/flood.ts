import {
  Color,
  DataTexture,
  DataUtils,
  HalfFloatType,
  LinearFilter,
  Mesh,
  MeshStandardMaterial,
  RedFormat,
  RGFormat,
  type BufferGeometry,
} from 'three';
import { QUALITY, reducedMotion } from '../config/app';
import type { Piece } from '../sim/pieces';
import { FASTEST, noWater, STILL, type Water } from '../sim/wire';
import { toScene, type GroundSurface } from '../terrain/ground';
import { BLEND_GLSL } from '../terrain/materials';
import { waterMood } from './mood';
import { FOAM, WATER } from './palette';
import { RIPPLE_GLSL, waterClock } from './sea';
import { createStreaks } from './streaks';

/** Milímetros a metros en coma flotante de 16 bits, que la GPU sí sabe interpolar. */
const TO_HALF = Uint16Array.from({ length: 65536 }, (_, mm) => DataUtils.toHalfFloat(mm / 1000));

/** Velocidad en m/s con la que el agua empieza a oscurecerse y a la que es ya del azul más intenso; la honda cuenta algo más. */
const RUSH = { from: 0.45, to: 2.4, perMetre: 0.16 };
/** Al acabar la tormenta los trazos se quedan, más tenues: enseñan por dónde venía la crecida. */
const RESTING = 0.6;
/** Lo que tarda en asentarse el agua al acabar la tormenta, en segundos. */
const SETTLE_SECONDS = 1.2;

export interface Flood {
  mesh: Mesh;
  /** Muestra el agua recibida del motor. Con `anew`, es otra: los trazos de corriente empiezan de cero. */
  show: (water: Water, anew?: boolean) => void;
  /** Pasa poco a poco, en esos segundos, de lo que se ve a otra agua. */
  morphTo: (water: Water, seconds?: number) => void;
  /** Piezas que aclaran el agua o la hacen romper. */
  setPieces: (pieces: readonly Piece[]) => void;
  setOpacity: (value: number, now?: boolean) => void;
  /** Con la tormenta en marcha los trazos se ven enteros; con `paused`, se paran. */
  setFlowing: (storm: boolean, paused: boolean) => void;
  update: (dt: number) => boolean;
}

/** Dos bytes por celda, interpolados. */
function pairs(data: Uint8Array, n: number): DataTexture {
  const texture = new DataTexture(data, n, n, RGFormat);
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/** Agua simulada: comparte la malla del relieve y la levanta según el calado de cada celda. */
export function createFlood(terrain: BufferGeometry, ground: GroundSurface, n: number, sea: Mesh | null): Flood {
  const { yPerMetre } = ground;
  const texels = new Uint16Array(n * n);
  const texture = new DataTexture(texels, n, n, RedFormat, HalfFloatType);
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  const now = noWater(n);
  const currentMap = pairs(now.current, n);
  const mood = new Uint8Array(n * n * 2);
  const moodMap = pairs(mood, n);
  const opacity = { value: 0 };
  const streakOpacity = { value: 0 };
  /** Sin mar, nada queda por debajo de este nivel. */
  const seaY = { value: -10 };

  const material = new MeshStandardMaterial({
    roughness: 0.34,
    metalness: 0,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
  });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      uDepth: { value: texture },
      uCurrent: { value: currentMap },
      uMood: { value: moodMap },
      uOpacity: opacity,
      uSeaY: seaY,
      uTime: waterClock,
      uYPerMetre: { value: yPerMetre },
      uCyan: { value: new Color(WATER.calm) },
      uRiver: { value: new Color(WATER.river) },
      uClear: { value: new Color(WATER.clear) },
      uSwift: { value: new Color(WATER.swift) },
      uFoam: { value: new Color(FOAM) },
      uDeep: { value: new Color(WATER.deep) },
    });
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uDepth;
        uniform float uSeaY, uYPerMetre;
        varying vec2 vMapPos;
        varying float vUnder;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vMapPos = uv;
        float lift = texture2D(uDepth, vec2(uv.x, 1.0 - uv.y)).r;
        vUnder = (uSeaY - position.y) / uYPerMetre;
        transformed.y = max(position.y, uSeaY) + lift * uYPerMetre + 0.0015;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uDepth, uCurrent, uMood;
        uniform float uOpacity, uTime;
        uniform vec3 uCyan, uRiver, uDeep, uClear, uSwift, uFoam;
        varying vec2 vMapPos;
        varying float vUnder;
        ${BLEND_GLSL}
        ${RIPPLE_GLSL}
        float flecks(vec2 p) { return rippleNoise(p * 150.0) + 0.6 * rippleNoise(p * 340.0 + 17.0); }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec2 mapAt = vec2(vMapPos.x, 1.0 - vMapPos.y);
        float depth = texture2D(uDepth, mapAt).r;
        if (depth < 0.025) discard;
        // Hacia el este y hacia el sur, en m/s; y lo que hacen las piezas: calma y choque.
        vec2 current = (texture2D(uCurrent, mapAt).rg * 255.0 - ${STILL}.0) * ${(FASTEST / 127).toFixed(5)};
        vec2 mood = texture2D(uMood, mapAt).rg;
        float clash = mood.g * smoothstep(0.08, 0.5, depth);
        float rush = smoothstep(${RUSH.from.toFixed(2)}, ${RUSH.to.toFixed(2)}, length(current) * (1.0 + ${RUSH.perMetre.toFixed(2)} * min(depth, 5.0)));
        rush = max(rush, 0.75 * clash) * (1.0 - 0.8 * mood.r);
        vec3 water = blendLayer(uCyan, uRiver, smoothstep(0.05, 1.2, depth));
        water = blendLayer(water, uDeep, 0.55 * smoothstep(1.2, 6.0, depth));
        water = blendLayer(water, uClear, 0.45 * mood.r);
        water = blendLayer(water, uSwift, 0.7 * rush);
        float lather = max(smoothstep(0.8, 1.0, rush) * 0.5, clash);
        float foam = 0.0;
        if (lather > 0.02) {
          // La espuma va con la corriente: dos dibujos que se relevan, para que no se estiren.
          vec2 drift = vec2(current.x, -current.y) * 0.0035;
          float beat = fract(uTime * 0.7);
          float other = fract(beat + 0.5);
          float grain = mix(flecks(vMapPos - drift * beat), flecks(vMapPos + 0.37 - drift * other), abs(2.0 * beat - 1.0));
          foam = lather * smoothstep(0.1, 0.42, grain);
        }
        diffuseColor.rgb = blendLayer(water, uFoam, 0.85 * foam);
        diffuseColor.a = uOpacity * max(mix(0.4 + 0.2 * rush, 0.93 - 0.13 * mood.r, smoothstep(0.025, 0.5, depth)), 0.8 * foam);
        // La orilla se difumina en vez de cortarse celda a celda y, donde ya hay ría o mar, la crecida se funde con ella.
        diffuseColor.a *= smoothstep(0.025, 0.09, depth) * mix(1.0, smoothstep(0.05, 0.7, depth), smoothstep(0.0, 0.8, vUnder));`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `// El agua queda casi horizontal aunque la malla siga el terreno.
        normal = normalize(mix(normal, (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz, 0.7));
        // Remansada refleja como un espejo tranquilo; con prisa, se riza.
        vec2 tilt = ripple(vMapPos * 34.0, uTime * 2.2) * mix(0.045, 0.12, rush);
        normal = normalize(normal + (viewMatrix * vec4(tilt.x, 0.0, tilt.y, 0.0)).xyz);`,
      );
  };

  const mesh = new Mesh(terrain, material);
  mesh.name = 'uholdea';
  mesh.userData.textures = [texture, currentMap, moodMap];
  mesh.receiveShadow = true;
  mesh.renderOrder = 2;
  mesh.visible = false;

  /** Altura del agua que se ve, para lo que flota en ella. */
  const spot = { x: 0, y: 0 };
  const place = (x: number, y: number, out: Float32Array, at: number): void => {
    spot.x = x;
    spot.y = y;
    const cell = Math.min(n - 1, Math.max(0, Math.floor(y * n))) * n + Math.min(n - 1, Math.max(0, Math.floor(x * n)));
    out[at] = toScene(x);
    out[at + 1] = Math.max(ground.metresAt(spot) * yPerMetre, seaY.value) + (now.depths[cell] / 1000) * yPerMetre;
    out[at + 2] = toScene(y);
  };
  const streaks = createStreaks(n, QUALITY.streaks, streakOpacity, place);
  mesh.add(streaks.mesh);
  streaks.feed(now, mood, true);
  let strength = 1;
  let stopped = false;

  let from: Water | null = null;
  let to: Water | null = null;
  let progress = 0;
  let lasting = SETTLE_SECONDS;
  const upload = (): void => {
    for (let i = 0; i < texels.length; i++) texels[i] = TO_HALF[now.depths[i]];
    texture.needsUpdate = currentMap.needsUpdate = true;
  };
  const blend = (a: ArrayLike<number>, b: ArrayLike<number>, out: Uint16Array | Uint8Array): void => {
    for (let i = 0; i < out.length; i++) out[i] = a[i] + (b[i] - a[i]) * progress;
  };

  let target = 0;
  return {
    mesh,
    show: ({ depths, current }, anew = false) => {
      from = to = null;
      now.depths.set(depths);
      now.current.set(current);
      upload();
      if (anew) streaks.feed(now, mood, true);
    },
    morphTo: (water, seconds = SETTLE_SECONDS) => {
      from = { depths: now.depths.slice(), current: now.current.slice() };
      to = water;
      progress = 0;
      lasting = seconds;
    },
    setPieces: (pieces) => {
      mood.set(waterMood(pieces, ground.grid));
      moodMap.needsUpdate = true;
    },
    setFlowing: (storm, paused) => {
      strength = storm ? 1 : RESTING;
      stopped = paused;
    },
    setOpacity: (value, now = false) => {
      target = value;
      if (now) opacity.value = value;
      mesh.visible = opacity.value > 0 || target > 0;
    },
    update: (dt) => {
      if (sea) seaY.value = sea.position.y;
      let busy = false;
      if (from && to) {
        progress = Math.min(1, progress + dt / lasting);
        blend(from.depths, to.depths, now.depths);
        blend(from.current, to.current, now.current);
        upload();
        if (progress === 1) from = to = null;
        busy = true;
      }
      if (opacity.value !== target) {
        const step = dt / 0.5;
        opacity.value =
          opacity.value < target
            ? Math.min(target, opacity.value + step)
            : Math.max(target, opacity.value - step);
        mesh.visible = opacity.value > 0;
        busy = true;
      }
      streakOpacity.value = opacity.value * strength;
      // Con movimiento reducido el agua solo cambia de color.
      streaks.mesh.visible = !reducedMotion.matches;
      if (streaks.mesh.visible && mesh.visible && !stopped) streaks.update(dt);
      return busy;
    },
  };
}
