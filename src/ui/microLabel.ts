import type { Point } from '../game/touch';
import { freeArea, wholeWindow } from './freeArea';
import { setText } from './i18n';

/**
 * Micro-etiqueta de la cámara narrativa: tres o cuatro palabras sobre lo que se enseña, sin caja que tape ni toques que
 * robe. Para los lectores de pantalla no existe: lo mismo lo cuentan ya los avisos de la tormenta.
 */
export interface MicroLabel {
  show: (key: string) => void;
  hide: () => void;
  /** Sigue a un punto de la ventana, a `gap` píxeles por encima. */
  follow: (at: Point, gap: number) => void;
}

export function createMicroLabel(): MicroLabel {
  const label = document.querySelector<HTMLElement>('#micro')!;
  const text = label.querySelector<HTMLElement>('span')!;
  let area = wholeWindow();
  let shown = false;
  const measure = (): void => {
    if (shown) area = freeArea();
  };
  new ResizeObserver(measure).observe(document.querySelector('#app')!);
  return {
    show: (key) => {
      setText(text, key);
      shown = true;
      measure();
      label.classList.add('show');
    },
    hide: () => {
      shown = false;
      label.classList.remove('show');
    },
    follow: ({ x, y }, gap) => {
      const [wide, high] = [label.offsetWidth, label.offsetHeight];
      const left = Math.max(area.left, Math.min(area.right - wide, x - wide / 2));
      const top = Math.max(area.top, Math.min(area.bottom - high, y - gap - high));
      label.style.translate = `${left.toFixed(1)}px ${top.toFixed(1)}px`;
      // La punta sigue señalando aunque la etiqueta no quepa centrada.
      label.style.setProperty('--tip', `${Math.max(18, Math.min(wide - 18, x - left)).toFixed(1)}px`);
    },
  };
}
