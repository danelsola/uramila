import { GRID } from '../sim/config.ts';

/** Configuración común a todas las localidades. Lo propio de cada una está en `src/town/`. */

/** Lado de la maqueta en unidades de escena. */
export const MODEL_SIZE = 10;
/** Cota de escena de la base del bloque. */
export const BASE_Y = -0.85;

export const TILE_URL = 'https://tiles.mapterhorn.com/{z}/{x}/{y}.webp';
export const ZOOM = { desktop: 14, light: 13 } as const;

/** Colores oficiales de la capa: T=10, T=100 y T=500. Los cauces van dibujados encima. */
export const URA_LEVELS = ['#FF5500', '#FFAA00', '#0070FF'] as const;
export const URA_RIVER = '#005CE6';
export const URA_OPACITY = 0.78;
export const URBAN_STRENGTH = 0.24;
export const STREETS_OPACITY = 0.24;
export const RIVERS_OPACITY = 0.55;
/** En pantallas táctiles, los cauces van más marcados y algo más gruesos: lo que se ensanchan a cada lado, en píxeles. */
export const BOLD_RIVERS = { color: '#2B86BA', opacity: 0.82, widen: 0.8 } as const;
/** Luz del cauce donde cabe la presa de madera, con ella en la mano. */
export const BED_LIGHT = { color: '#8CF0FF', opacity: 0.9 } as const;
/** Opacidad del agua simulada mientras se ve el mapa oficial. */
export const SIMULATED_WATER_UNDER_MAP = 0.22;

export const COLORS = {
  /** Corcho claro: sostiene la maqueta sin pesar más que el pueblo. */
  woodTop: '#DDBE93',
  woodBottom: '#C79F6E',
  /** Misma familia que el río y la crecida (src/water/palette.ts): azul limpio, sin virar a turquesa. */
  seaShore: '#69B7D8',
  seaMiddle: '#2A6A9C',
  seaDeep: '#1F4E79',
  urban: '#A68B6B',
  streets: '#A68B6B',
  river: '#4A9CC8',
  wall: '#EFE6D5',
  roof: '#C99573',
  /** Edificios a los que llega el agua. */
  floodedWall: '#B83232',
  floodedRoof: '#D63B3B',
  /** Ola de los edificios salvados. */
  saved: '#FFC83D',
  label: '#3D352B',
  /** Pueblos vecinos: el mismo marrón, más claro. */
  nextLabel: '#52483B',
  riverLabel: '#1F6F93',
  halo: '#FFF8EA',
} as const;

/** Perfil de calidad: móvil (táctil, pantalla estrecha o gama baja) o PC. */
const { deviceMemory = 8 } = navigator as Navigator & { deviceMemory?: number };
const isMobile =
  matchMedia('(pointer:coarse)').matches ||
  innerWidth < 768 ||
  navigator.hardwareConcurrency <= 2 ||
  deviceMemory <= 2;
/** Escritorio: pantalla ancha que no es táctil (un móvil girado puede superar los 900 px). */
export const isDesktopView = (width: number): boolean => !isMobile && width >= 900;
export const QUALITY = isMobile
  ? { segments: GRID.mobile.size, dtSim: GRID.mobile.dtSim, maxPixelRatio: 1.5, shadowMap: 1024, raindrops: 600, streaks: 80 }
  : { segments: GRID.desktop.size, dtSim: GRID.desktop.dtSim, maxPixelRatio: 2, shadowMap: 2048, raindrops: 1500, streaks: 170 };

/** Pantalla táctil: cambia los gestos de la cámara, la colocación con el dedo y la brújula. */
export const touchScreen = matchMedia('(pointer: coarse)');
/** Modo móvil de la interfaz: el mismo corte que en `style.css`. */
export const compactView = matchMedia(
  '(pointer: coarse) and (max-width: 932px), (max-width: 639px), (max-height: 500px)',
);
/** Móvil apaisado: poca altura, con las piezas en una columna a la derecha. */
export const isLowView = (width: number, height: number): boolean => compactView.matches && width > height;

export const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

/** Zoom de teselas: el ligero en móvil, con ahorro de datos o con red lenta. */
export function pickZoom(): number {
  const net = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } })
    .connection;
  const slow = net?.saveData === true || ['slow-2g', '2g', '3g'].includes(net?.effectiveType ?? '');
  return isMobile || slow ? ZOOM.light : ZOOM.desktop;
}
