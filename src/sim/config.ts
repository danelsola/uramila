/** Parámetros del juego y del motor de agua. Todo lo recalibrable está aquí. */

export const GRID = {
  desktop: { size: 256, dtSim: 0.35 },
  mobile: { size: 192, dtSim: 0.45 },
} as const;

/** Escala global de lluvia y caudal. Valor calibrado el 23/12/2026 (véase el README). */
export const GLOBAL_FORCING_SCALE = 0.95;
/**
 * Sección de cada tubería virtual, en múltiplos del lado de celda. Con el 0,35 inicial la crecida
 * del Artibai no llegaba al casco en los 60 s; con 12 llega hacia el segundo 25-30, en pleno pico.
 */
export const PIPE_AREA_FACTOR = 12;
/** La lluvia y el caudal usan siempre este paso: PC y móvil reciben el mismo volumen de agua. */
export const FORCING_DT = 0.35;

export const GRAVITY = 9.81;
export const STEPS_PER_SECOND = 60;
export const SUBSTEPS = 5;
/** Duración de la tormenta, en segundos de juego. */
export const STORM_SECONDS = 60;

/**
 * Ritmo al que se ve la tormenta: arranca a cuatro segundos de juego por segundo real, para que el
 * agua baje enseguida, y se queda en dos. Solo cambia la reproducción, nunca las cuentas del motor.
 */
export function playbackRate(time: number): number {
  const t = Math.min(1, Math.max(0, (time - 6) / 8));
  return 4 - 2 * t * t * (3 - 2 * t);
}
/** Segundos reales, a velocidad normal, hasta cada cuarto de segundo de la tormenta. */
const WATCHED = [0];
for (let i = 0; i < STORM_SECONDS * 4; i++) {
  WATCHED.push(WATCHED[i] + 0.25 / playbackRate((i + 0.5) / 4));
}
export const WATCH_SECONDS = WATCHED[WATCHED.length - 1];
/** Parte de la tormenta ya vista, entre 0 y 1. */
export const watched = (time: number): number =>
  WATCHED[Math.min(WATCHED.length - 1, Math.round(time * 4))] / WATCH_SECONDS;

export const BASE_DRAG = 0.04;
export const SOIL_INFILTRATION = 8; // mm/h
export const URBAN_INFILTRATION = 2; // mm/h
/**
 * Casco sellado (edificios y calles) en las lluvias cortas, Zaparrada y Euri-jasa: el asfalto no absorbe
 * nada. En el casco en ladera, además, las manzanas estorban el agua que baja por las calles, que va más despacio
 * y sube más (`drag`). Es ladera si el entorno, `aroundM` metros a cada lado, tiene de media esta pendiente
 * (`slope`, en metros por metro): así cuenta también una plaza llana entre cuestas. No se aplica en las
 * vegas, donde el agua ya se remansa sola, ni a menos de `riverM` metros de los ríos que entran en el
 * encuadre o de un arroyo que recoge `streamKm2` o más, porque ahí doblaba la crecida de algunos pueblos.
 * Ondarroa conserva su calibración manual. Calibrado el 26/12/2026.
 */
export const PAVED = { infiltration: 0, drag: 0.4, slope: 0.18, aroundM: 100, riverM: 200, streamKm2: 1 };
/**
 * Hondonadas del casco (plazas hundidas, cruces en vaguada): se respetan las que no pasan de `depth` metros
 * ni de `area` m². Las mayores son pasos inferiores, valles cortados por un terraplén o dolinas que en
 * realidad desaguan por debajo: esas se siguen rellenando, como las de fuera del casco.
 */
export const HOLLOW = { depth: 2, area: 15000 };
/** Lámina que admite el terreno sin piezas, en metros: en una tormenta corta no se llena. */
export const GROUND_CAPACITY = 10;
/**
 * Lluvia persistente: varios días de zirimiri comprimidos en una tormenta. El suelo natural empieza
 * absorbiendo `dry` mm/h y va perdiendo capacidad hasta `wet` cuando han caído `storage` mm.
 * El bosque y el suelo permeable no se saturan así: conservan su infiltración y su depósito.
 */
export const SOAK = { rain: 'zirimiriLuzea', dry: 45, wet: 1, storage: 80 } as const;
/** Calado máximo a partir del cual una celda urbana cuenta como afectada, en metros. */
export const AFFECTED_DEPTH = 0.15;
/** Calado medio con el que un edificio se pinta como inundado, en metros. No cambia los porcentajes. */
export const FLOODED_DEPTH = 0.25;

export type Epoch = 'gaur' | 'e2050' | 'e2100';
export type Rain = 'zirimiriLuzea' | 'zaparrada' | 'euriJasa';
export interface Scenario {
  epoch: Epoch;
  rain: Rain;
}
export const EPOCHS: readonly Epoch[] = ['gaur', 'e2050', 'e2100'];
export const RAINS: readonly Rain[] = ['zirimiriLuzea', 'zaparrada', 'euriJasa'];

export const SEA_LEVEL: Record<Epoch, number> = { gaur: 0, e2050: 0.26, e2100: 0.75 };

/** Picos de lluvia (mm/h de juego) y caudal (m³/s de juego); ya incluyen el factor climático. */
export const PEAKS: Record<Epoch, Record<Rain, { rain: number; inflow: number }>> = {
  gaur: {
    zirimiriLuzea: { rain: 101, inflow: 251 },
    zaparrada: { rain: 175, inflow: 162 },
    euriJasa: { rain: 240, inflow: 260 },
  },
  e2050: {
    zirimiriLuzea: { rain: 107, inflow: 262 },
    zaparrada: { rain: 192, inflow: 179 },
    euriJasa: { rain: 274, inflow: 296 },
  },
  e2100: {
    zirimiriLuzea: { rain: 112, inflow: 268 },
    zaparrada: { rain: 210, inflow: 195 },
    euriJasa: { rain: 312, inflow: 338 },
  },
};

/**
 * Los caudales de arriba son los del Artibai, con el cauce de Ondarroa ajustado a mano. En los demás
 * municipios el caudal de entrada se multiplica por la raíz de (cuenca / 93 km²), la ley habitual de
 * los caudales punta, con este tope. Es el único coeficiente calibrado: con 0,5, «Gaur · Euri-jasa»
 * inunda parecido al mapa oficial de 100 años en Tolosa, Gernika-Lumo y Balmaseda; con 1, la Zirimiri
 * luzea ya mojaba una quinta parte de esos cascos. Calibrado el 23/12/2026 (véase el README).
 */
export const MAX_FLOW_SCALE = 0.5;
const ARTIBAI_KM2 = 93.4;
export const flowScale = (km2: number): number => Math.min(MAX_FLOW_SCALE, Math.sqrt(km2 / ARTIBAI_KM2));

/**
 * Fuera de Ondarroa, la Zirimiri luzea reparte el agua de otra forma: con la lluvia tal cual, las
 * laderas del encuadre pesaban más que el río y mojaban de más Gasteiz o Gernika-Lumo. En varios días
 * de lluvia floja manda el río, que recoge toda la cuenca. Con estos factores los siete municipios
 * destacados se acercan a la vez al mapa oficial de 10 años. Calibrado el 24/12/2026.
 */
export const PERSISTENT = { rain: 0.45, flow: 2 } as const;

export type PieceType = 'basoa' | 'presa' | 'lurzorua' | 'horma';
export const PIECE_TYPES: readonly PieceType[] = ['basoa', 'presa', 'lurzorua', 'horma'];
export const MAX_PIECES = 6;
/** Presas de madera por partida: es un apoyo en cabecera, no la solución. Las demás piezas solo tienen el máximo total. */
export const MAX_DAMS = 1;

export interface PieceSpec {
  /** Radio en metros, para las piezas circulares. */
  radius?: number;
  /** Largo y grosor en celdas según el tamaño de rejilla, para las lineales. */
  cells?: Record<number, [number, number]>;
  raise: number;
  drag: number;
  infiltration: number;
  capacity: number;
}

/**
 * Las tres piezas naturales retienen un 40 % más que en la primera calibración. La presa, que antes solo
 * desviaba, guarda además agua en su remanso: sin eso, puesta donde toca no se notaba (véase el README).
 */
export const PIECES: Record<PieceType, PieceSpec> = {
  basoa: { radius: 110, raise: 0, drag: 0.7, infiltration: 90, capacity: 0.63 },
  presa: { cells: { 256: [7, 2], 192: [5, 2] }, raise: 3.5, drag: 0.12, infiltration: 20000, capacity: 40 },
  lurzorua: { radius: 100, raise: 0, drag: 0.14, infiltration: 560, capacity: 2.8 },
  horma: { cells: { 256: [6, 1], 192: [4, 1] }, raise: 2.6, drag: BASE_DRAG, infiltration: 0, capacity: 0 },
};
/**
 * Piezas fuera de Ondarroa, que conserva las de su calibración manual. En los demás municipios, con los
 * valores de arriba, seis piezas apenas cambiaban la inundación. El suelo permeable
 * es más ancho, absorbe más y no frena el agua que ya está en el casco; el bosque es más ancho, absorbe más
 * y frena poco, porque con el rozamiento de Ondarroa uno en la orilla baja hacía de tapón y subía el agua;
 * la presa retiene más; y el muro protege todo el largo con que se dibuja. En el cauce solo actúa la presa.
 * Calibrado el 24/12/2026. El 27/12/2026 el bosque pasa de 155 a 180 m, absorbe algo más del doble y frena menos
 * (antes, 0,12): el suelo permeable ya solo va en el casco, y aguas arriba el bosque tiene que notarse. El 30/12/2026
 * el suelo solo absorbe en edificios y calles (`storeCells`) y algo menos, y el bosque llega a 210 m, absorbe más y
 * frena más que el prado: en un pueblo pequeño ganaban los suelos puestos sobre el campo (véase el README).
 */
const WIDE_PIECES: Record<PieceType, PieceSpec> = {
  basoa: { radius: 210, raise: 0, drag: 0.09, infiltration: 4800, capacity: 9.6 },
  presa: { ...PIECES.presa, infiltration: 90000, capacity: 160 },
  lurzorua: { radius: 200, raise: 0, drag: BASE_DRAG, infiltration: 3800, capacity: 7.6 },
  horma: { ...PIECES.horma, cells: { 256: [12, 1], 192: [8, 1] } },
};
const BIG_SIDE_M = 4500;
const BIG_BASIN_KM2 = 80;
export const isBigRiver = (km2: number): boolean => km2 >= BIG_BASIN_KM2;
/** ¿Encuadre o río grande? `km2` es la cuenca de todos los ríos que entran. */
export const isBig = (sideM: number, km2: number): boolean => sideM >= BIG_SIDE_M || isBigRiver(km2);
export const pieceSpec = (type: PieceType, wide: boolean): PieceSpec => (wide ? WIDE_PIECES : PIECES)[type];

/** Canal liso que deja el muro en el lado del cauce. */
export const WALL_CHANNEL_DRAG = 0.01;
