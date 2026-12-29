/**
 * Colores del agua simulada. Licencia artística: siempre azul, como en una maqueta, también con prisa o contra el hormigón.
 * Ría, mar y río en calma (COLORS, en src/config/app.ts) son de la misma familia: al juntarse no se nota el cambio.
 * En todos manda el azul y el rojo es el que menos pesa, así que ninguna mezcla entre ellos puede salir verde, ocre ni marrón.
 */
export const WATER = {
  /** Azul claro: poca agua y serena. */
  calm: '#83CAE6',
  /** Entre árboles y sobre suelo permeable, más clara aún. */
  clear: '#9BDBF0',
  /** Con más fondo. */
  river: '#3790C2',
  deep: '#1F4E79',
  /** Deprisa o rompiendo contra un muro: azul intenso. */
  swift: '#1558A6',
} as const;

/** Cascadas del borde: el hilo claro y el fondo. */
export const FALL = { light: '#EAF5FB', blue: '#5AAAD2' } as const;

/** Espuma y crestas. */
export const FOAM = '#FBFDFB';
