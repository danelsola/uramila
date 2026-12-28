import {
  CanvasTexture,
  Color,
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  NoColorSpace,
  RedFormat,
  SRGBColorSpace,
  Texture,
  Vector3,
} from 'three';
import { COLORS, URA_LEVELS, URA_OPACITY, reducedMotion } from '../config/app';
import type { Shores } from '../terrain/relief';
import { layerUrls, type Frame } from '../town/frame';
import { areasOf, separateLevels, type UraAreas } from './levels';
import { coversTown, mostlyMask, toMask, touchMask, townArea, townFromBuildings, urbanVertices, type Alpha } from './masks';

const TIMEOUT_MS = 15000;
/** El juego no espera más de esto por las máscaras; las capas lentas aún se verán al llegar. */
const MASK_WAIT_MS = 10000;

/** Textura transparente que ocupa el sitio de cada capa mientras no llega. */
const blank = new DataTexture(new Uint8Array(4), 1, 1);
blank.needsUpdate = true;

/** Uniforms compartidos por los materiales del terreno y del mar. */
export const overlayUniforms = {
  /** Mapa oficial de URA: un nivel de riesgo por canal, y la opacidad con que se ve cada uno. */
  uUraLevels: { value: blank as Texture },
  uUraReveal: { value: new Vector3() },
  uUraColors: { value: URA_LEVELS.map((hex) => new Color(hex)) },
  uUrban: { value: blank as Texture },
  uRivers: { value: blank as Texture },
  uStreets: { value: blank as Texture },
  /** Cauce donde cabe la presa y cuánto brilla. Solo lo mira el terreno en pantallas táctiles. */
  uBed: { value: blank as Texture },
  uBedGlow: { value: 0 },
};
const LAYER_UNIFORMS = ['uUraLevels', 'uUrban', 'uRivers', 'uStreets', 'uBed'] as const;

/** Libera las capas de la localidad anterior. */
export function clearOverlays(): void {
  for (const name of LAYER_UNIFORMS) {
    const uniform = overlayUniforms[name];
    if (uniform.value !== blank) uniform.value.dispose();
    uniform.value = blank;
  }
  setUraSteps(0);
  fades.fill(0);
  bedLit = false;
  overlayUniforms.uBedGlow.value = 0;
  overlayUniforms.uUraReveal.value.set(0, 0, 0);
}

function loadImage(url: string, signal: AbortSignal): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    const finish = (error?: Error): void => {
      clearTimeout(timer);
      signal.removeEventListener('abort', abort);
      image.onload = image.onerror = null;
      if (!error) {
        resolve(image);
        return;
      }
      image.removeAttribute('src'); // Corta la descarga si seguía en marcha.
      reject(error);
    };
    const abort = (): void => finish(new DOMException('Cancelado', 'AbortError'));
    const timer = window.setTimeout(() => finish(new Error('Tiempo agotado')), TIMEOUT_MS);
    if (signal.aborted) {
      abort();
      return;
    }
    signal.addEventListener('abort', abort);
    image.crossOrigin = 'anonymous';
    image.onload = () => finish();
    image.onerror = () => finish(new Error('Imagen no disponible'));
    image.src = url;
  });
}

function asTexture(source: HTMLImageElement | HTMLCanvasElement): Texture {
  const texture =
    source instanceof HTMLCanvasElement ? new CanvasTexture(source) : new Texture(source);
  texture.colorSpace = SRGBColorSpace;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

/** Tiñe las calles de sepia: en origen son casi blancas. */
function sepiaStreets(image: HTMLImageElement): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1024;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.drawImage(image, 0, 0);
    ctx.globalCompositeOperation = 'source-in';
    ctx.fillStyle = COLORS.streets;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  return canvas;
}

function readAlpha(image: HTMLImageElement): Alpha {
  const { naturalWidth: w, naturalHeight: h } = image;
  const alpha = new Uint8Array(w * h);
  const canvas =
    typeof OffscreenCanvas === 'undefined'
      ? Object.assign(document.createElement('canvas'), { width: w, height: h })
      : new OffscreenCanvas(w, h);
  const ctx = canvas.getContext('2d', { willReadFrequently: true }) as
    | CanvasRenderingContext2D
    | OffscreenCanvasRenderingContext2D
    | null;
  if (ctx) {
    ctx.drawImage(image, 0, 0);
    const { data } = ctx.getImageData(0, 0, w, h);
    for (let i = 0; i < alpha.length; i++) alpha[i] = data[i * 4 + 3];
  }
  return { w, h, alpha };
}

/** Imagen con la opacidad de una máscara; el terreno solo mira su alfa. */
function drawAlpha({ w, h, alpha }: Alpha): HTMLCanvasElement {
  const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h });
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const image = ctx.createImageData(w, h);
    for (let i = 0; i < alpha.length; i++) image.data[i * 4 + 3] = alpha[i];
    ctx.putImageData(image, 0, 0);
  }
  return canvas;
}

export interface Footprint {
  pixels: Uint8Array;
  size: number;
}

/** Lo que el juego necesita de las capas, ya en la rejilla del motor. Es lo que guarda la caché. */
export interface Masks {
  /** null si la capa no está: el juego funciona, pero sin porcentajes. */
  urban: Uint8Array | null;
  river: Uint8Array | null;
  /** Calles; null si la capa no está: entonces solo cuentan como suelo sellado los edificios. */
  streets: Uint8Array | null;
}

export interface Layers {
  /** Agua y casco; se espera antes de construir el terreno. */
  shores: Promise<Shores>;
  /** Máscaras para el motor. */
  masks: Promise<Masks>;
  /** Huella urbana a la resolución de la imagen, para encajar los edificios; puede llegar tarde. */
  footprint: Promise<Footprint | null>;
  /** Se cumple en cuanto una capa falla o no llega a tiempo; si llegan todas, nunca. */
  incomplete: Promise<void>;
  /** Pone cada capa en la maqueta según llega. Solo cuando la localidad ya es la que se ve. */
  show: (onReady: () => void) => void;
}

/**
 * Capas base (huella urbana, cauces, láminas de agua y calles). Son opcionales: la que falle,
 * simplemente no se usa. La del mar solo se pide si `coast`.
 */
export function loadBaseLayers(frame: Frame, n: number, coast: boolean, signal: AbortSignal): Layers {
  const urls = layerUrls(frame);
  let lose = (): void => {};
  const incomplete = new Promise<void>((resolve) => {
    lose = resolve;
  });
  const layer = (url: string, name: string): Promise<HTMLImageElement | null> =>
    loadImage(url, signal).catch(() => {
      if (!signal.aborted) {
        console.info(`${name}: capa no disponible; la maqueta sigue sin ella.`);
        lose();
      }
      return null;
    });
  const late = new Promise<null>((resolve) => setTimeout(() => resolve(null), MASK_WAIT_MS));
  const inTime = <T>(work: Promise<T | null>): Promise<T | null> => {
    let done = false;
    void work.then(() => {
      done = true;
    });
    // Llegue o no después, el motor ya ha empezado sin ella.
    void late.then(() => {
      if (!done && !signal.aborted) lose();
    });
    return Promise.race([work, late]);
  };

  const streetsImage = layer(urls.streets, 'Calles');
  const urbanImage = layer(urls.urban, 'Huella urbana');
  const riversImage = layer(urls.rivers, 'Cauces');
  const waterImage = layer(urls.water, 'Lámina de agua');
  const seaImage = coast ? layer(urls.sea, 'Mar y puertos') : Promise.resolve(null);

  /** Huella urbana y la imagen que la dibuja: la oficial o, si no cubre el pueblo, la de sus edificios. */
  const urbanLayer = urbanImage.then(async (image) => {
    if (!image) return null;
    const official = readAlpha(image);
    if (coversTown(official, frame.sideM, frame.core)) return { alpha: official, picture: image };
    const buildings = await layer(urls.buildings, 'Edificios');
    if (!buildings) {
      // Queda la huella oficial, aunque sea la de un barrio. Si está vacía, es como si faltara.
      return official.alpha.some((a) => a >= 64) ? { alpha: official, picture: image } : null;
    }
    const alpha = townFromBuildings(readAlpha(buildings), official, frame.sideM);
    return { alpha, picture: drawAlpha(alpha) };
  });
  const town = urbanLayer.then((found) => found && found.alpha);
  const urban = inTime(town.then((alpha) => alpha && toMask(alpha, n)));
  const river = inTime(riversImage.then((image) => image && toMask(readAlpha(image), n)));
  const streets = inTime(streetsImage.then((image) => image && toMask(readAlpha(image), n)));
  const water = inTime(waterImage.then((image) => image && readAlpha(image)));
  const sea = inTime(seaImage.then((image) => image && readAlpha(image)));

  return {
    incomplete,
    masks: Promise.all([urban, river, streets]).then(([cells, streams, ways]) => ({ urban: cells, river: streams, streets: ways })),
    footprint: town.then((alpha) => alpha && { pixels: toMask(alpha, alpha.w), size: alpha.w }),
    shores: Promise.all([urban, water, sea]).then(([cells, alpha, open]) => ({
      cells: { water: alpha && touchMask(alpha, n, n, 0), sea: open && mostlyMask(open, n, n, 0), urban: cells },
      vertices: {
        water: alpha && touchMask(alpha, n, n + 1, 0.5),
        sea: open && mostlyMask(open, n, n + 1, 0.5),
        urban: cells && urbanVertices(cells, n),
      },
      sheets: [alpha, open],
    })),
    show: (onReady) => {
      const put = (
        name: (typeof LAYER_UNIFORMS)[number],
        image: Promise<HTMLImageElement | HTMLCanvasElement | null>,
      ): void =>
        void image.then((found) => {
          if (!found || signal.aborted) return;
          overlayUniforms[name].value = asTexture(found);
          onReady();
        });
      put('uUrban', urbanLayer.then((found) => found && found.picture));
      put('uRivers', riversImage);
      put('uStreets', streetsImage.then((image) => image && sepiaStreets(image)));
    },
  };
}

/**
 * Capa oficial de URA, ya separada en niveles: se descarga una vez por localidad. Devuelve cuánto ocupa cada
 * escalón dentro del casco, que se busca en `footprint`; sin huella, en el centro del encuadre.
 */
export async function loadUra(frame: Frame, footprint: Promise<Footprint | null>, signal: AbortSignal): Promise<UraAreas> {
  const [image, town] = await Promise.all([loadImage(layerUrls(frame).ura, signal), footprint]);
  const official = separateLevels(image);
  if (!official) throw new Error('Mapa oficial ilegible');
  const masks = asTexture(official.masks);
  masks.colorSpace = NoColorSpace;
  overlayUniforms.uUraLevels.value = masks;
  return areasOf(official.levels, image.naturalWidth, image.naturalHeight, townArea(town, frame.sideM), frame.sideM);
}

const FADE_SECONDS = 0.5;
/** Escalones que se ven: 0 ninguno, 1 T=10, 2 suma T=100 y 3 suma T=500. */
let uraSteps = 0;
/** ¿Se ilumina el cauce de la presa? */
let bedLit = false;
/** Cauce en el que cabe la presa, de 0 a 255 por celda (`damBed`). */
export function setBed(glow: Uint8Array, n: number): void {
  const texture = new DataTexture(glow, n, n, RedFormat);
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;
  overlayUniforms.uBed.value = texture;
}
export function lightBed(on: boolean): void {
  bedLit = on;
}

/** Avance del fundido de cada nivel, de 0 a 1. */
const fades = [0, 0, 0];

export function setUraSteps(steps: number): void {
  uraSteps = steps;
}

/** Lo que tapa ahora el mapa oficial, de 0 a 1. */
export const uraCover = (): number => fades[0];

/** Avanza el fundido de la capa. Devuelve true mientras quede animación. */
export function stepOverlays(dt: number): boolean {
  let busy = false;
  fades.forEach((fade, k) => {
    const goal = k < uraSteps ? 1 : 0;
    if (fade === goal) return;
    const step = reducedMotion.matches ? 1 : dt / FADE_SECONDS;
    const next = goal > fade ? Math.min(1, fade + step) : Math.max(0, fade - step);
    fades[k] = next;
    overlayUniforms.uUraReveal.value.setComponent(k, URA_OPACITY * next * next * (3 - 2 * next));
    busy = true;
  });
  const glow = overlayUniforms.uBedGlow;
  const lit = bedLit ? 1 : 0;
  if (glow.value !== lit) {
    const step = reducedMotion.matches ? 1 : dt / FADE_SECONDS;
    glow.value = lit > glow.value ? Math.min(1, glow.value + step) : Math.max(0, glow.value - step);
    busy = true;
  }
  return busy;
}
