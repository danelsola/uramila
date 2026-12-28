/** Cómo viajan los calados y la corriente del motor a la pantalla. */

/** Velocidad que llega al tope de un byte, en m/s. Más deprisa se dibuja igual. */
export const FASTEST = 6;
/** Valor de un byte con el agua quieta. */
export const STILL = 128;

/** Componente de la velocidad en m/s, de este a oeste o de sur a norte en negativo. */
export const speedOf = (byte: number): number => ((byte - STILL) / 127) * FASTEST;

/** Bytes de un fotograma: calado en milímetros (2 por celda) y, detrás, velocidad hacia el este y hacia el sur. */
export const frameBytes = (n: number): number => n * n * 4;
export const depthsIn = (buffer: ArrayBuffer): Uint16Array => new Uint16Array(buffer, 0, buffer.byteLength / 4);
export const currentIn = (buffer: ArrayBuffer): Uint8Array => new Uint8Array(buffer, buffer.byteLength / 2);

/** Agua de la maqueta: calados en milímetros y su corriente. */
export interface Water {
  depths: Uint16Array;
  current: Uint8Array;
}
export const waterIn = (buffer: ArrayBuffer): Water => ({ depths: depthsIn(buffer), current: currentIn(buffer) });
export const noWater = (n: number): Water => ({ depths: new Uint16Array(n * n), current: new Uint8Array(n * n * 2).fill(STILL) });
