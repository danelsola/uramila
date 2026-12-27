/** Cuentas de la colocación con el dedo, sin DOM: las usan la maqueta y la barra, y se prueban aparte. */

/** Movimiento máximo, en píxeles, para que un toque con el dedo no cuente como desplazar la cámara. */
export const TOUCH_SLOP_PX = 12;
/** Lo que sube el punto de caída sobre el dedo mientras se apunta: así el dedo no lo tapa. */
export const AIM_LIFT_PX = 52;
/** Con el dedo quieto este tiempo, el toque pasa a apuntar. */
export const AIM_DELAY_MS = 180;

interface Point {
  x: number;
  y: number;
}

/** ¿Se ha movido el dedo lo bastante para que el gesto sea de cámara? */
export const isPan = (from: Point, to: Point): boolean => Math.hypot(to.x - from.x, to.y - from.y) > TOUCH_SLOP_PX;

/** Dónde cae la pieza: un toque corto, bajo el dedo; al apuntar o arrastrar, por encima de él. */
export const dropPoint = ({ x, y }: Point, aiming: boolean): Point => ({ x, y: aiming ? y - AIM_LIFT_PX : y });
