/** Parpadeo entre Gaur y 2100 al acabar la tormenta: qué lado toca en cada momento. Sin dependencias del navegador. */
import type { Epoch } from '../sim/config';

export type Side = Extract<Epoch, 'gaur' | 'e2100'>;

const PULSES = 3;
/**
 * Lo que dura cada lado, en segundos: da tiempo a leer el año y a ver qué ha cambiado, y 2100, que es lo nuevo, algo más.
 * Son menos de 1,4 cambios por segundo; el límite de WCAG 2.3.1 son tres destellos (ida y vuelta) por segundo.
 */
export const SIDE_SECONDS: Readonly<Record<Side, number>> = { gaur: 0.75, e2100: 0.85 };
export const BLINK_SECONDS = PULSES * (SIDE_SECONDS.gaur + SIDE_SECONDS.e2100);

export class Blink {
  private turn = -1;
  private held = 0;

  /**
   * Avanza con cada fotograma. Devuelve el lado que hay que enseñar cuando cambia, «end» al acabar y null si todo sigue
   * igual. Cada lado cuenta desde que se enseña: si un fotograma se retrasa, el siguiente cambio también, y nunca se acelera.
   */
  step(dt: number): Side | 'end' | null {
    this.held += dt;
    if (this.turn >= 0 && this.held < SIDE_SECONDS[this.side()]) return null;
    this.held = 0;
    this.turn++;
    return this.turn >= 2 * PULSES ? 'end' : this.side();
  }

  private side(): Side {
    return this.turn % 2 === 0 ? 'gaur' : 'e2100';
  }
}
