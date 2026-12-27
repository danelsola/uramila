import {
  Color,
  DataTexture,
  DataUtils,
  HalfFloatType,
  LinearFilter,
  Mesh,
  MeshStandardMaterial,
  RedFormat,
  type BufferGeometry,
} from 'three';
import { COLORS } from '../config/app';
import { BLEND_GLSL } from '../terrain/materials';
import { RIPPLE_GLSL, waterClock } from './sea';

/** Milímetros a metros en coma flotante de 16 bits, que la GPU sí sabe interpolar. */
const TO_HALF = Uint16Array.from({ length: 65536 }, (_, mm) => DataUtils.toHalfFloat(mm / 1000));

export interface Flood {
  mesh: Mesh;
  /** Muestra los calados recibidos del motor, en milímetros. */
  show: (depths: Uint16Array) => void;
  /** Pasa poco a poco de lo que se ve a otros calados. */
  morphTo: (depths: Uint16Array) => void;
  setOpacity: (value: number, now?: boolean) => void;
  update: (dt: number) => boolean;
}

/** Agua simulada: comparte la malla del relieve y la levanta según el calado de cada celda. */
export function createFlood(ground: BufferGeometry, n: number, yPerMetre: number, sea: Mesh | null): Flood {
  const texels = new Uint16Array(n * n);
  const texture = new DataTexture(texels, n, n, RedFormat, HalfFloatType);
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  const opacity = { value: 0 };
  /** Sin mar, nada queda por debajo de este nivel. */
  const seaY = { value: -10 };

  const material = new MeshStandardMaterial({
    roughness: 0.28,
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
      uOpacity: opacity,
      uSeaY: seaY,
      uTime: waterClock,
      uYPerMetre: { value: yPerMetre },
      uCyan: { value: new Color('#7FD3DC') },
      uRiver: { value: new Color('#2F8FBF') },
      uDeep: { value: new Color(COLORS.seaMiddle) },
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
        uniform sampler2D uDepth;
        uniform float uOpacity, uTime;
        uniform vec3 uCyan, uRiver, uDeep;
        varying vec2 vMapPos;
        ${BLEND_GLSL}
        ${RIPPLE_GLSL}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float depth = texture2D(uDepth, vec2(vMapPos.x, 1.0 - vMapPos.y)).r;
        if (depth < 0.025) discard;
        vec3 water = blendLayer(uCyan, uRiver, smoothstep(0.05, 1.2, depth));
        diffuseColor.rgb = blendLayer(water, uDeep, smoothstep(1.2, 6.0, depth));
        diffuseColor.a = uOpacity * mix(0.35, 0.93, smoothstep(0.025, 0.5, depth));`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `// El agua queda casi horizontal aunque la malla siga el terreno.
        normal = normalize(mix(normal, (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz, 0.7));
        vec2 tilt = ripple(vMapPos * 34.0, uTime * 2.2) * 0.12;
        normal = normalize(normal + (viewMatrix * vec4(tilt.x, 0.0, tilt.y, 0.0)).xyz);`,
      );
  };

  const mesh = new Mesh(ground, material);
  mesh.userData.textures = [texture];
  mesh.receiveShadow = true;
  mesh.renderOrder = 2;
  mesh.visible = false;

  const current = new Uint16Array(n * n);
  let from: Uint16Array | null = null;
  let to: Uint16Array | null = null;
  let progress = 0;
  const upload = (): void => {
    for (let i = 0; i < texels.length; i++) texels[i] = TO_HALF[current[i]];
    texture.needsUpdate = true;
  };

  let target = 0;
  return {
    mesh,
    show: (depths) => {
      from = to = null;
      current.set(depths);
      upload();
    },
    morphTo: (depths) => {
      from = current.slice();
      to = depths;
      progress = 0;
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
        for (let i = 0; i < current.length; i++) current[i] = from[i] + (to[i] - from[i]) * progress;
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
      return busy;
    },
  };
}
