/** Brújula: la aguja y la «N» señalan el norte de la maqueta según gira la cámara. */
export interface Compass {
  /** `bearing` en radianes: hacia dónde queda el norte en pantalla, en el sentido de las agujas del reloj. */
  turn: (bearing: number) => void;
}

/** Distancia de la «N» al centro, en unidades del dibujo. */
const LETTER_RADIUS = 15.5;

export function createCompass(onPress: () => void): Compass {
  const button = document.querySelector<HTMLButtonElement>('#compass')!;
  const dial = button.querySelector('.dial')!;
  const letter = button.querySelector('.north')!;
  button.addEventListener('click', onPress);
  let shown = NaN;
  return {
    turn: (bearing) => {
      if (Math.abs(bearing - shown) < 1e-3) return;
      shown = bearing;
      dial.setAttribute('transform', `rotate(${((bearing * 180) / Math.PI).toFixed(1)})`);
      // La letra va con la aguja, pero siempre derecha.
      const x = Math.sin(bearing) * LETTER_RADIUS;
      const y = -Math.cos(bearing) * LETTER_RADIUS;
      letter.setAttribute('transform', `translate(${x.toFixed(2)} ${y.toFixed(2)})`);
    },
  };
}
