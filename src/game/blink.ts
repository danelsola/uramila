/** Parpadeo entre Gaur y 2100 al acabar la tormenta: qué lado toca en cada momento. Sin dependencias del navegador. */
import type { Epoch } from '../sim/config';

export type Side = Extract<Epoch, 'gaur' | 'e2100'>;

const PULSES = 3;
/**
 * Lo que dura cada lado, en segundos. Algo más de medio: así nunca se llega a dos cambios por segundo, y cada destello
 * (ida y vuelta) pasa del segundo. El límite de WCAG 2.3.1 son tres destellos por segundo.
 */
export const SIDE_SECONDS = 0.52;
export const BLINK_SECONDS = 2 * PULSES * SIDE_SECONDS;

export class Blink {
  private turn = -1;
  private held = 0;

  /**
   * Avanza con cada fotograma. Devuelve el lado que hay que enseñar cuando cambia, «end» al acabar y null si todo sigue
   * igual. Cada lado cuenta desde que se enseña: si un fotograma se retrasa, el siguiente cambio también, y nunca se acelera.
   */
  step(dt: number): Side | 'end' | null {
    this.held += dt;
    if (this.turn >= 0 && this.held < SIDE_SECONDS) return null;
    this.held = 0;
    this.turn++;
    if (this.turn >= 2 * PULSES) return 'end';
    return this.turn % 2 === 0 ? 'gaur' : 'e2100';
  }
}
