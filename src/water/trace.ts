import {
  BufferAttribute,
  Color,
  DataTexture,
  DataUtils,
  DoubleSide,
  HalfFloatType,
  LinearFilter,
  Mesh,
  RGFormat,
  ShaderMaterial,
  Vector2,
  type BufferGeometry,
  type Texture,
} from 'three';
import { REACH, type Outline } from './outline';
import { WATER } from './palette';

/** Azul casi blanco, translúcido, con un halo azul muy tenue para que también se lea sobre la tierra clara. */
const LINE = { color: '#EDF9FF', opacity: 0.92, halo: 0.34 };
/** Grosor en unidades de escena, con un mínimo y un máximo en píxeles de pantalla: siempre un hilo, también en un móvil. El halo, a cada lado, en veces el grosor. */
const WIDTH = { scene: 0.02, least: 1, most: 1.7, halo: 1.3 };
const FADE_SECONDS = 0.6;
/** Lo que se acerca a la cámara, en unidades de escena, sin moverse en pantalla: así los escalones de la orilla no la muerden. */
const AHEAD = 0.05;

export interface Trace {
  mesh: Mesh;
  /** Cambia la línea; null la borra. */
  set: (outline: Outline | null) => void;
  /** La esconde o la vuelve a enseñar, al instante. */
  show: (shown: boolean) => void;
  update: (dt: number) => boolean;
}

/** Lo que comparte con la lámina de agua: calado, nivel del mar, escala vertical y opacidad. */
interface Surface {
  depth: Texture;
  seaY: { value: number };
  yPerMetre: number;
  opacity: { value: number };
}

/** Altura de cada vértice, media con los de alrededor: una orilla tallada a escalones no hace dientes en la línea. */
function evenHeights(terrain: BufferGeometry): BufferAttribute {
  const position = terrain.getAttribute('position');
  const side = Math.sqrt(position.count);
  const even = new Float32Array(position.count);
  const inside = (k: number): number => Math.min(side - 1, Math.max(0, k));
  for (let row = 0; row < side; row++) {
    for (let col = 0; col < side; col++) {
      let sum = 0;
      for (let k = 0; k < 9; k++) sum += position.getY(inside(row + Math.floor(k / 3) - 1) * side + inside(col + (k % 3) - 1));
      even[row * side + col] = sum / 9;
    }
  }
  return new BufferAttribute(even, 1);
}

/**
 * Hasta dónde llegó antes el agua: una línea sobre la misma malla que la crecida, a la altura de su lámina. En seco va
 * pegada al relieve y, cuando el agua la rebasa, flota en su superficie.
 */
export function createTrace(terrain: BufferGeometry, { depth, seaY, yPerMetre, opacity }: Surface): Trace {
  terrain.setAttribute('evenY', evenHeights(terrain));
  const map = { value: null as Texture | null };
  const shade = { value: 0 };
  const pixel = { value: 1 };
  /** Alto del dibujo, en píxeles de pantalla. */
  const tall = { value: 1 };
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    // Por el talud que mira al otro lado también pasa la línea.
    side: DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
    uniforms: {
      uDepth: { value: depth },
      uTrace: map,
      uSeaY: seaY,
      uYPerMetre: { value: yPerMetre },
      uOpacity: opacity,
      uShade: shade,
      uPixel: pixel,
      uTall: tall,
      uLine: { value: new Color(LINE.color) },
      uHalo: { value: new Color(WATER.swift) },
    },
    vertexShader: `
      uniform sampler2D uDepth;
      uniform float uSeaY, uYPerMetre, uTall;
      attribute float evenY;
      varying vec2 vMapAt;
      varying float vWide;
      void main() {
        vMapAt = vec2(uv.x, 1.0 - uv.y);
        vec3 at = position;
        // El calado también salta de una celda a otra en un talud: la misma media.
        vec2 cell = 1.0 / vec2(textureSize(uDepth, 0));
        float lift = 0.0;
        for (int k = 0; k < 9; k++) lift += texture2D(uDepth, vMapAt + cell * vec2(k % 3 - 1, k / 3 - 1)).r / 9.0;
        at.y = max(evenY, uSeaY) + lift * uYPerMetre + 0.003;
        vec4 seen = modelViewMatrix * vec4(at, 1.0);
        seen.xyz *= 1.0 - ${AHEAD} / length(seen.xyz);
        gl_Position = projectionMatrix * seen;
        vWide = clamp(${WIDTH.scene} * projectionMatrix[1][1] * uTall * 0.5 / gl_Position.w, ${WIDTH.least.toFixed(2)}, ${WIDTH.most.toFixed(2)});
      }`,
    fragmentShader: `
      uniform sampler2D uTrace;
      uniform float uOpacity, uShade, uPixel;
      uniform vec3 uLine, uHalo;
      varying vec2 vMapAt;
      varying float vWide;
      void main() {
        vec2 trace = texture2D(uTrace, vMapAt).rg;
        // De celdas a píxeles de pantalla, en la dirección en que se aleja de la línea.
        float perPixel = length(vec2(dFdx(trace.r), dFdy(trace.r)));
        if (abs(trace.r) > ${(REACH * 0.95).toFixed(2)}) discard;
        float away = abs(trace.r) / max(perPixel, 1e-4) / uPixel;
        float line = ${LINE.opacity.toFixed(2)} * (1.0 - smoothstep(0.5 * vWide - 0.45, 0.5 * vWide + 0.45, away));
        float halo = ${LINE.halo.toFixed(2)} * (1.0 - smoothstep(0.5 * vWide, ${(0.5 + WIDTH.halo).toFixed(2)} * vWide, away));
        float alpha = line + halo * (1.0 - line);
        // Donde la orilla es solo mar, sin crecida al lado, la línea se desvanece.
        float force = uOpacity * uShade * smoothstep(0.12, 0.34, trace.g);
        if (alpha * force < 0.004) discard;
        gl_FragColor = vec4(mix(uHalo, uLine, line / alpha), alpha * force);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new Mesh(terrain, material);
  mesh.name = 'gaurko-arrastoa';
  mesh.renderOrder = 3;
  mesh.visible = false;
  const size = new Vector2();
  mesh.onBeforeRender = (renderer) => {
    pixel.value = renderer.getPixelRatio();
    tall.value = renderer.getSize(size).y;
  };

  return {
    mesh,
    set: (outline) => {
      map.value?.dispose();
      map.value = null;
      mesh.visible = outline !== null;
      shade.value = 0;
      if (outline) {
        const { size, field } = outline;
        const texture = new DataTexture(Uint16Array.from(field, DataUtils.toHalfFloat), size, size, RGFormat, HalfFloatType);
        texture.minFilter = texture.magFilter = LinearFilter;
        texture.needsUpdate = true;
        map.value = texture;
      }
      mesh.userData.textures = map.value ? [map.value] : [];
    },
    show: (shown) => {
      mesh.visible = shown && map.value !== null;
      if (mesh.visible) shade.value = 1;
    },
    update: (dt) => {
      if (!mesh.visible || shade.value === 1) return false;
      shade.value = Math.min(1, shade.value + dt / FADE_SECONDS);
      return true;
    },
  };
}
