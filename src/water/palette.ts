/**
 * Colores del agua simulada. Licencia artística: siempre azul, como en una maqueta, también con prisa o contra el hormigón.
 * En todos manda el azul y el rojo es el que menos pesa, así que ninguna mezcla entre ellos puede salir verde, ocre ni marrón.
 */
export const WATER = {
  /** Turquesa claro: poca agua y serena. */
  calm: '#7DD2E0',
  /** Entre árboles y sobre suelo permeable, más clara aún. */
  clear: '#93DEEA',
  /** Con más fondo. */
  river: '#2F93BE',
  deep: '#1F4E79',
  /** Deprisa o rompiendo contra un muro: azul intenso. */
  swift: '#1558A6',
  /** Lo que el agua gana en 2100 respecto a hoy: turquesa casi blanco, el más claro de todos. Solo mientras se comparan. */
  gained: '#9AF5FF',
} as const;

/** Espuma y crestas. */
export const FOAM = '#FBFDFB';
