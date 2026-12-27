import { Color, MeshStandardMaterial, SRGBColorSpace, Vector2 } from 'three';
import {
  BASE_Y,
  COLORS,
  RIVERS_OPACITY,
  STREETS_OPACITY,
  URBAN_STRENGTH,
} from '../config/app';
import { overlayUniforms } from '../overlays/overlays';
import type { Scale } from '../town/scale';
import { paletteFor } from './palette';
import type { Relief } from './relief';

/** Alturas entre las que el terreno pasa del color del valle al de la cima en la costa, en metros. */
const COAST_RAMP = [20, 320] as const;

/**
 * Mezcla una capa en sRGB, como cualquier mapa con opacidad. En espacio lineal
 * los colores de URA saldrían pastel y dejarían de parecerse a los de la leyenda.
 */
export const BLEND_GLSL = `
  vec3 blendLayer(vec3 base, vec3 layer, float amount) {
    vec4 a = sRGBTransferOETF(vec4(base, 1.0));
    vec4 b = sRGBTransferOETF(vec4(layer, 1.0));
    return sRGBTransferEOTF(mix(a, b, amount)).rgb;
  }`;

/** Mapa oficial de URA: color y opacidad en un punto, según los niveles que se estén viendo. */
export const LEVELS_GLSL = `
  uniform sampler2D uUraLevels;
  uniform vec3 uUraReveal;
  uniform vec3 uUraColors[3];
  vec4 uraLevels(vec2 at) {
    if (uUraReveal.x <= 0.0) return vec4(0.0);
    vec3 seen = texture2D(uUraLevels, at).rgb * uUraReveal;
    float amount = seen.r + seen.g + seen.b;
    vec3 tint = seen.r * uUraColors[0] + seen.g * uUraColors[1] + seen.b * uUraColors[2];
    return vec4(tint / max(amount, 1e-4), min(1.0, amount));
  }`;

const colorOf = ([r, g, b]: readonly [number, number, number]): Color =>
  new Color().setRGB(r / 255, g / 255, b / 255, SRGBColorSpace);

/**
 * Relieve de papel: altura, laderas, casco, calles, cauces y capa URA, antes de la iluminación.
 * Los colores del papel dependen de `rain`, la lluvia anual del municipio en mm.
 */
export function terrainMaterial({ coastal, low, high }: Relief, scale: Scale, rain?: number): MeshStandardMaterial {
  const palette = paletteFor(rain);
  // En el interior la rampa va del fondo del valle a la cima local, esté a la cota que esté.
  const ramp = coastal ? COAST_RAMP : ([low, high] as const);
  const material = new MeshStandardMaterial({ roughness: 0.95, metalness: 0 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, overlayUniforms, {
      uYPerMetre: { value: scale.yPerMetre },
      uExaggeration: { value: scale.exaggeration },
      uRamp: { value: new Vector2(...ramp) },
      uPaperLow: { value: colorOf(palette.low) },
      uPaperHigh: { value: colorOf(palette.high) },
      uSlope: { value: colorOf(palette.slope) },
      uSlopeCover: { value: palette.cover },
      uUrbanTint: { value: new Color(COLORS.urban).convertLinearToSRGB() },
      uUrbanStrength: { value: URBAN_STRENGTH },
      uStreetsOpacity: { value: STREETS_OPACITY },
      uRiverTint: { value: new Color(COLORS.river) },
      uRiverOpacity: { value: RIVERS_OPACITY },
    });
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uYPerMetre, uExaggeration;
        varying float vMetres;
        varying float vSlope;
        varying vec2 vMapPos;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vMetres = position.y / uYPerMetre;
        // Pendiente real en grados, sin la exageración vertical.
        vSlope = degrees(atan(length(normal.xz) / max(normal.y, 0.001) / uExaggeration));
        vMapPos = uv;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uPaperLow, uPaperHigh, uSlope, uUrbanTint, uRiverTint;
        uniform float uSlopeCover, uUrbanStrength, uStreetsOpacity, uRiverOpacity;
        uniform vec2 uRamp;
        uniform sampler2D uUrban, uRivers, uStreets;
        varying float vMetres;
        varying float vSlope;
        varying vec2 vMapPos;
        ${BLEND_GLSL}
        ${LEVELS_GLSL}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 ground = mix(uPaperLow, uPaperHigh, smoothstep(uRamp.x, uRamp.y, vMetres));
        ground = blendLayer(ground, uSlope, smoothstep(5.0, 28.0, vSlope) * uSlopeCover);
        // Multiplicación en sRGB (2.2 aproxima la curva), para que la intensidad sea la percibida.
        ground *= pow(mix(vec3(1.0), uUrbanTint, texture2D(uUrban, vMapPos).a * uUrbanStrength), vec3(2.2));
        // El refuerzo compensa lo que se diluyen los trazos finos al verse pequeños.
        vec4 street = texture2D(uStreets, vMapPos, -0.7);
        vec3 sepia = street.a > 0.0 ? sRGBTransferOETF(vec4(street.rgb / street.a, 1.0)).rgb : vec3(1.0);
        ground *= pow(mix(vec3(1.0), sepia, min(1.0, street.a * 1.8) * uStreetsOpacity), vec3(2.2));
        // Solo en tierra: bajo cota 0 ya hay agua, y el trazo oficial sigue mar adentro.
        float river = min(1.0, texture2D(uRivers, vMapPos, -0.7).a * 2.0) * step(0.0, vMetres);
        ground = blendLayer(ground, uRiverTint, river * uRiverOpacity);
        vec4 levels = uraLevels(vMapPos);
        diffuseColor.rgb = blendLayer(ground, levels.rgb, levels.a);`,
      );
  };
  return material;
}

/** Corte de madera: degradado de arriba abajo con tres vetas muy suaves. */
export function woodMaterial(): MeshStandardMaterial {
  const material = new MeshStandardMaterial({ roughness: 0.85, metalness: 0 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      uWoodTop: { value: new Color(COLORS.woodTop) },
      uWoodBottom: { value: new Color(COLORS.woodBottom) },
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBlock;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBlock = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform vec3 uWoodTop, uWoodBottom;\nvarying vec3 vBlock;',
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float along = vBlock.x + vBlock.z;
        float depth = (vBlock.y + 0.018 * sin(along * 1.3) + 0.01 * sin(along * 3.1 + 1.0)) / (${BASE_Y.toFixed(2)});
        vec3 wood = mix(uWoodTop, uWoodBottom, smoothstep(0.0, 1.0, depth));
        float strata = smoothstep(0.02, 0.0, abs(depth - 0.28)) + smoothstep(0.035, 0.0, abs(depth - 0.55)) * 0.8
          + smoothstep(0.02, 0.0, abs(depth - 0.8));
        diffuseColor.rgb = wood * (1.0 - 0.13 * strata);`,
      );
  };
  return material;
}
