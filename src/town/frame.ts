/** Encuadre de una localidad: el cuadrado de terreno que enseña la maqueta. Sin dependencias del navegador. */

export type Province = 'Araba' | 'Bizkaia' | 'Gipuzkoa';

/** Municipio tal como viene en `public/data/municipios-euskadi.json`. */
export interface Town {
  id: string;
  /** En euskera. Para enseñarlo, `townName` de `src/ui/i18n.ts`. */
  name: string;
  /** Nombre oficial, el que se enseña en castellano: «Donostia / San Sebastián», «Bilbao». */
  nameEs?: string;
  /** Otros nombres con los que se puede buscar. */
  alt?: string[];
  province: Province;
  lat: number;
  lon: number;
  isCoastal: boolean;
  /** Casco en una cubeta sin salida en superficie ni río que entre: en la realidad desagua bajo tierra (véase el README). */
  closedBasin?: boolean;
  featured?: boolean;
  river?: string;
  /** El río en castellano, si no se llama igual: «Nervión». */
  riverEs?: string;
  sideKm?: number;
  /** Centro del casco, [lat, lon], cuando el encuadre se ha desplazado y ya no está en `lat` y `lon`. */
  core?: [number, number];
  /** Lluvia media anual en mm (Escenarios proyectados de cambio climático en el País Vasco, 1971-2000). Da el color del terreno. */
  precipitacionAnualMm?: number;
}

/** Recorte cuadrado en EPSG:3857 (metros Mercator). */
export interface Bbox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface Frame {
  bbox: Bbox;
  /** Lado real en metros. */
  sideM: number;
  /** Centro real del municipio, en fracción del lado: x hacia el este, y hacia el sur. Casi siempre, el del encuadre. */
  core: { x: number; y: number };
}

const EARTH_R = 6378137;
const SIDE_KM = 3.8;

/** Localidad con la que se abre la web, y reserva si el índice no llega. */
export const HOME: Town = {
  id: 'ondarroa',
  name: 'Ondarroa',
  province: 'Bizkaia',
  lat: 43.320499,
  lon: -2.435503,
  isCoastal: true,
  featured: true,
  river: 'Artibai',
  sideKm: 3.8,
  precipitacionAnualMm: 1488,
};

/** Ondarroa conserva el recorte y el lado con los que se calibró el motor en el Paso 3. */
const HOME_FRAME: Frame = {
  bbox: { minX: -273731, minY: 5358271, maxX: -268507, maxY: 5363495 },
  sideM: 3796.4,
  // Lo más denso del casco, de donde ya salían los rumbos de la colocación asistida.
  core: { x: 0.592, y: 0.498 },
};

const mercator = (lat: number, lon: number): [number, number] => [
  (EARTH_R * lon * Math.PI) / 180,
  EARTH_R * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)),
];

/** Punto del terreno en fracción del lado de un encuadre: x hacia el este, y hacia el sur. Fuera de 0 a 1, no se ve. */
export function spotIn({ minX, minY, maxX, maxY }: Bbox, lat: number, lon: number): { x: number; y: number } {
  const [x, y] = mercator(lat, lon);
  return { x: (x - minX) / (maxX - minX), y: (maxY - y) / (maxY - minY) };
}

/** Mercator es conforme: un cuadrado en EPSG:3857 también lo es sobre el terreno. */
export function computeFrame({ lat, lon, sideKm = SIDE_KM, core = [lat, lon] }: Town): Frame {
  const [x, y] = mercator(lat, lon);
  const half = (sideKm * 500) / Math.cos((lat * Math.PI) / 180);
  const bbox = { minX: x - half, minY: y - half, maxX: x + half, maxY: y + half };
  return { bbox, sideM: sideKm * 1000, core: spotIn(bbox, ...core) };
}

export const frameOf = (town: Town): Frame => (town.id === HOME.id ? HOME_FRAME : computeFrame(town));

/** A partir de este lado, el servicio ya no dibuja las calles del casco (MaxScaleDenominator 18.898). */
const STREETS_MAX_M = 4000;

/** Direcciones de las capas oficiales para un encuadre. */
export function layerUrls({ bbox, sideM }: Frame) {
  const box = [bbox.minX, bbox.minY, bbox.maxX, bbox.maxY].map((v) => v.toFixed(1)).join(',');
  const wms = (service: string, layers: string, px = 1024): string =>
    `https://www.geo.euskadi.eus/${service}?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=${layers}` +
    `&STYLES=&CRS=EPSG:3857&BBOX=${box}&WIDTH=${px}&HEIGHT=${px}&FORMAT=image/png&TRANSPARENT=TRUE`;
  return {
    ura: wms('WMS_URA', 'inundabilidad_inundabilidad_CAPV_500,has_rios'),
    /** Solo los cauces: capa base siempre visible. */
    rivers: wms('WMS_URA', 'has_rios'),
    /** Lámina de agua oficial de rías y puertos: corrige el relieve, que los da por tierra firme. */
    water: wms('WMS_URA', 'has_masas_agua_transicion_CAPV', 512),
    /**
     * Mar abierto y puertos de costa, con sus espigones y dársenas recortados. Son las mismas masas de
     * agua que `has_masas_agua_costeras_CAPV`, pero en color liso: aquella las dibuja con una trama de puntos.
     */
    sea: wms('WMS_URA', 'eema_costeras'),
    urban: wms('WMS_KARTOGRAFIA', 'EDI_FONDO_URBANO'),
    /** Edificios uno a uno: sustituyen a la huella urbana donde no la hay. */
    buildings: wms('WMS_KARTOGRAFIA', 'EDI_GENERICAS'),
    /** Calles del casco; en los encuadres grandes, los ejes de la red viaria. */
    streets: wms('WMS_KARTOGRAFIA', sideM > STREETS_MAX_M ? 'RED_TRANS_EJES_RED_VIARIA' : 'RED_TRANS_VIA_URBANA'),
  };
}
