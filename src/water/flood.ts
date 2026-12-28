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
/** Lo que tarda en apagarse el resalte de las áreas ganadas, en segundos. */
const GAINED_FADE = 0.5;

export interface Flood {
  mesh: Mesh;
  /** Muestra el agua recibida del motor. Con `anew`, es otra: los trazos de corriente empiezan de cero. */
  show: (water: Water, anew?: boolean) => void;
  /** Pasa poco a poco de lo que se ve a otra agua. */
  morphTo: (water: Water) => void;
  /** Piezas que aclaran el agua o la hacen romper. */
  setPieces: (pieces: readonly Piece[]) => void;
  setOpacity: (value: number, now?: boolean) => void;
  /** Celdas que el agua gana respecto a otra crecida, con un 1. No se ven hasta que se encienden. */
  setGained: (cells: Uint8Array) => void;
  /** Las enciende al instante en turquesa muy claro y, pasados esos segundos, se apagan poco a poco; con 0, en el acto y sin fundido. */
  lightGained: (seconds: number) => void;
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
  const gained = new Uint8Array(n * n);
  const gainedMap = new DataTexture(gained, n, n, RedFormat);
  gainedMap.minFilter = gainedMap.magFilter = LinearFilter;
  gainedMap.needsUpdate = true;
  /** Fuerza del resalte de las áreas ganadas, de 0 a 1, y segundos que le quedan antes de apagarse. */
  const light = { value: 0 };
  let lit = 0;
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
      uGained: { value: gainedMap },
      uLight: light,
      uOpacity: opacity,
      uSeaY: seaY,
      uTime: waterClock,
      uYPerMetre: { value: yPerMetre },
      uCyan: { value: new Color(WATER.calm) },
      uRiver: { value: new Color(WATER.river) },
      uClear: { value: new Color(WATER.clear) },
      uSwift: { value: new Color(WATER.swift) },
      uGlow: { value: new Color(WATER.gained) },
      uFoam: { value: new Color(FOAM) },
      uDeep: { value: new Color(WATER.deep) },
    });
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uDepth;
        uniform float uSeaY, uYPerMetre;
        varying vec2 vMapPos;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vMapPos = uv;
        float lift = texture2D(uDepth, vec2(uv.x, 1.0 - uv.y)).r;
        transformed.y = max(position.y, uSeaY) + lift * uYPerMetre + 0.0015;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uDepth, uCurrent, uMood, uGained;
        uniform float uOpacity, uTime, uLight;
        uniform vec3 uCyan, uRiver, uDeep, uClear, uSwift, uFoam, uGlow;
        varying vec2 vMapPos;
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
        // Lo que el agua gana respecto a hoy: un solo turquesa muy claro, liso y sin espuma.
        float gained = uLight * smoothstep(0.3, 0.6, texture2D(uGained, mapAt).r);
        diffuseColor.rgb = mix(diffuseColor.rgb, uGlow * 0.25, gained);
        diffuseColor.a = mix(diffuseColor.a, uOpacity * 0.96, gained);`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        // El color sale casi todo de luz propia: igual de claro en sombra que al sol, sin que la luz cálida lo ensucie.
        totalEmissiveRadiance += uGlow * 0.85 * gained;`,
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
  // Lo encendidas que están las áreas ganadas: lo miran las pruebas.
  mesh.userData.light = light;
  mesh.userData.textures = [texture, currentMap, moodMap, gainedMap];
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
    morphTo: (water) => {
      from = { depths: now.depths.slice(), current: now.current.slice() };
      to = water;
      progress = 0;
    },
    setPieces: (pieces) => {
      mood.set(waterMood(pieces, ground.grid));
      moodMap.needsUpdate = true;
    },
    setGained: (cells) => {
      cells.forEach((is, cell) => (gained[cell] = is * 255));
      gainedMap.needsUpdate = true;
    },
    lightGained: (seconds) => {
      lit = seconds;
      light.value = seconds > 0 ? 1 : 0;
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
        progress = Math.min(1, progress + dt / 1.2);
        blend(from.depths, to.depths, now.depths);
        blend(from.current, to.current, now.current);
        upload();
        if (progress === 1) from = to = null;
        busy = true;
      }
      if (light.value > 0) {
        if (lit > 0) lit -= dt;
        else light.value = Math.max(0, light.value - dt / GAINED_FADE);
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
