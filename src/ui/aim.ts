/** Marca del punto de caída mientras se apunta con el dedo. Es un adorno: no recibe toques ni se lee. */
export interface Aim {
  /** En píxeles de la ventana. Sin permiso (`allowed`), la marca lleva un aspa. */
  show: (x: number, y: number, allowed: boolean) => void;
  hide: () => void;
}

export function createAim(): Aim {
  const mark = document.querySelector<HTMLElement>('#aim')!;
  return {
    show: (x, y, allowed) => {
      mark.hidden = false;
      mark.classList.toggle('denied', !allowed);
      mark.style.translate = `${x}px ${y}px`;
    },
    hide: () => {
      mark.hidden = true;
    },
  };
}
