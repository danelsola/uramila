import {
  Color,
  DataTexture,
  LinearFilter,
  Mesh,
  MeshStandardMaterial,
  RedFormat,
  Vector4,
  type BufferGeometry,
  type Texture,
} from 'three';
import { MAX_PIECES } from '../sim/config';

/** Suelo permeable que se dibuja: centro en fracción del lado, radio en metros y brillo (1, el normal). */
export interface PavedSpot {
  x: number;
  y: number;
  radiusM: number;
  tint: Color;
  /** Fuerza, de 0 a 1, de la onda clara que lleva en el borde mientras se despliega. */
  wave: number;
}

export interface Paving {
  mesh: Mesh<BufferGeometry, MeshStandardMaterial>;
  show: (spots: readonly PavedSpot[]) => void;
  /** Apaga los colores: fuera del casco no se puede poner. */
  mute: (muted: boolean) => void;
  /** Celdas selladas, donde la pieza actúa: fuera de ellas casi no se pinta. Null, se pinta el círculo entero. */
  setSealed: (cells: Uint8Array | null) => void;
  /** ¿Se recorta a lo sellado? */
  trim: (trimmed: boolean) => void;
}

/** Relleno, barras y borde de la rejilla: los suyos y, apagada, los de un papel gris cálido. */
const TONES = {
  live: ['#A5E3C2', '#3F9B72', '#14573A'],
  muted: ['#D8CFC1', '#B3A898', '#8B7F70'],
} as const;

/** Lado de cada hueco de la rejilla y mitad del grosor de sus barras, en metros. */
const CELL_M = 25;
const BAR_M = 2.6;
/** Ancho del borde que cierra cada pieza, en metros. Nunca baja de `RIM_PX` píxeles. */
const RIM_M = 13;
const RIM_PX = 2.4;
/** Ancho de la onda con la que se despliega, en metros. */
const WAVE_M = 90;
/** Lo que queda a la vista donde la pieza no actúa: nada de la rejilla y un hilo del borde, para ver hasta dónde llega. */
const OUTSIDE = { fill: 0, rim: 0.4 };
const glsl = (value: number): string => value.toFixed(2);

/**
 * Pavimento permeable: una rejilla drenante con el borde marcado, pintada sobre la misma malla del relieve, sin
 * grosor. Así sigue cada cuesta, y las casas, que salen del suelo, la atraviesan y quedan siempre a la vista. El
 * agua se dibuja después, encima.
 */
export function createPaving(terrain: BufferGeometry, sideM: number, ghost: boolean): Paving {
  const spots = { value: Array.from({ length: MAX_PIECES }, () => new Vector4()) };
  const tints = { value: Array.from({ length: MAX_PIECES }, () => new Color()) };
  const count = { value: 0 };
  const sealed = { value: null as Texture | null };
  const trimmed = { value: 0 };
  let trims = true;
  const applyTrim = (): void => {
    trimmed.value = trims && sealed.value ? 1 : 0;
  };
  const [fill, bar, rim] = TONES.live.map((hex) => ({ value: new Color(hex) }));
  const material = new MeshStandardMaterial({
    roughness: 0.9,
    metalness: 0,
    transparent: true,
    opacity: ghost ? 0.62 : 0.94,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      uSpots: spots,
      uTints: tints,
      uCount: count,
      uSealed: sealed,
      uTrimmed: trimmed,
      uSide: { value: sideM },
      uFill: fill,
      uBar: bar,
      uRim: rim,
    });
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vSpot;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vSpot = vec3(uv.x, 1.0 - uv.y, position.y);
        transformed.y += 0.001;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec4 uSpots[${MAX_PIECES}];
        uniform vec3 uTints[${MAX_PIECES}];
        uniform vec3 uFill, uBar, uRim;
        uniform int uCount;
        uniform float uSide, uTrimmed;
        uniform sampler2D uSealed;
        varying vec3 vSpot;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        // Metros sobre el mapa y metros que ocupa un píxel. Las derivadas, antes de cualquier salto.
        vec2 ground = vSpot.xy * uSide;
        float pixel = max(fwidth(ground.x), fwidth(ground.y));
        // La textura mezcla celdas vecinas: a la mitad queda un contorno suave, sin escalones.
        float acts = mix(1.0, smoothstep(0.35, 0.65, texture2D(uSealed, vSpot.xy).r), uTrimmed);
        if (vSpot.z <= 0.0) discard;
        float cover = 0.0;
        float rim = 0.0;
        float wave = 0.0;
        vec3 glow = vec3(1.0);
        float rimWidth = max(${glsl(RIM_M)}, pixel * ${glsl(RIM_PX)});
        for (int i = 0; i < uCount; i++) {
          // Metros hasta el borde de la pieza, hacia dentro.
          float inside = uSpots[i].z - distance(vSpot.xy, uSpots[i].xy) * uSide;
          float within = smoothstep(-0.5 * pixel, 0.5 * pixel, inside);
          if (within <= 0.0) continue;
          // Donde dos piezas se pisan se ven los dos bordes: se sigue sabiendo cuál es cuál.
          float edge = within * (1.0 - smoothstep(rimWidth - 0.5 * pixel, rimWidth + 0.5 * pixel, inside));
          if (cover == 0.0 || edge > rim) glow = uTints[i];
          rim = max(rim, edge);
          cover = max(cover, within);
          wave = max(wave, uSpots[i].w * within * (1.0 - smoothstep(0.0, ${glsl(WAVE_M)}, inside)));
        }
        if (cover < 0.01) discard;
        // La rejilla va fija al mapa, así que casa entre piezas vecinas.
        vec2 toBar = abs(fract(ground / ${glsl(CELL_M)} - 0.5) - 0.5) * ${glsl(CELL_M)};
        float near = min(toBar.x, toBar.y);
        float bar = 1.0 - smoothstep(${glsl(BAR_M)} - 0.5 * pixel, ${glsl(BAR_M)} + 0.5 * pixel, near);
        // De lejos las barras son más finas que un píxel: se funden en vez de centellear.
        bar = mix(bar, ${glsl((4 * BAR_M) / CELL_M)}, smoothstep(${glsl(CELL_M * 0.25)}, ${glsl(CELL_M * 0.6)}, pixel));
        diffuseColor.rgb *= mix(mix(uFill, uBar, bar), uRim, rim * (1.0 - wave)) * glow;
        diffuseColor.rgb = mix(diffuseColor.rgb, uFill * 1.25, 0.7 * wave);
        // El fondo deja ver algo el terreno, para que siga pareciendo parte de la maqueta.
        diffuseColor.a *= cover * mix(0.82, 1.0, max(bar, rim));
        // En prados y huertas no actúa: ahí solo se insinúa hasta dónde llega.
        diffuseColor.a *= mix(mix(${glsl(OUTSIDE.fill)}, ${glsl(OUTSIDE.rim)}, rim), 1.0, acts);`,
      );
  };

  const mesh = new Mesh(terrain, material);
  mesh.receiveShadow = !ghost;
  mesh.renderOrder = 1; // Sobre el terreno y bajo el agua.
  mesh.visible = false;
  return {
    mesh,
    mute: (muted) => {
      const tones = TONES[muted ? 'muted' : 'live'];
      [fill, bar, rim].forEach((uniform, k) => uniform.value.set(tones[k]));
    },
    setSealed: (cells) => {
      sealed.value?.dispose();
      sealed.value = null;
      if (cells) {
        const size = Math.sqrt(cells.length);
        const texture = new DataTexture(cells.map((is) => is * 255), size, size, RedFormat);
        texture.minFilter = texture.magFilter = LinearFilter;
        texture.unpackAlignment = 1;
        texture.needsUpdate = true;
        sealed.value = texture;
        mesh.userData.textures = [texture]; // Se libera con la maqueta.
      }
      applyTrim();
    },
    trim: (on) => {
      trims = on;
      applyTrim();
    },
    show: (shown) => {
      count.value = Math.min(MAX_PIECES, shown.length);
      mesh.visible = count.value > 0;
      shown.slice(0, MAX_PIECES).forEach(({ x, y, radiusM, tint, wave }, i) => {
        spots.value[i].set(x, y, radiusM, wave);
        tints.value[i].copy(tint);
      });
    },
  };
}
