import { TOUR_START, tourEnds, tourStep, type TourFacts, type TourStep } from '../game/tour';
import { setText } from './i18n';

const STORAGE_KEY = 'ibaiari-gida';

/** El control que toca en cada paso: lleva el halo. En el 4 se toca la maqueta, y ahí no hay halo. */
const TARGETS: Record<TourStep, string | null> = {
  1: '#town-pill',
  // Sin el mapa de URA a la vista, a las piezas se va desde la barra del encuadre.
  2: '#guided-next, #straight',
  3: '.bar [data-piece="basoa"]',
  4: null,
  5: '#start',
  6: '#views',
};

export interface Tour {
  isActive: () => boolean;
  /** Empieza desde el paso 1. */
  start: () => void;
  /** Lo mismo, si en este navegador aún no se ha completado ni saltado. */
  startIfNew: () => void;
  /** La da por completada y deja el juego libre. */
  finish: () => void;
  /** Cuenta lo que ha cambiado en la partida; la guía decide si avanza. */
  update: (change: Partial<TourFacts>) => void;
  /** Cómo abrir las zonas de URA: el paso 2 empieza con ellas a la vista. */
  onMap: (open: () => void) => void;
  /** Avisa al empezar y al terminar. */
  onToggle: (listener: (active: boolean) => void) => void;
}

const seen = (): boolean => {
  try {
    return localStorage.getItem(STORAGE_KEY) !== null;
  } catch {
    return false;
  }
};

const remember = (): void => {
  try {
    localStorage.setItem(STORAGE_KEY, '1');
  } catch {
    // Sin almacenamiento, la guía vuelve a salir en la siguiente visita.
  }
};

/** Primera partida guiada: una pastilla con una frase y un halo en el control que toca. No bloquea nada. */
export function createTour(): Tour {
  const app = document.querySelector<HTMLElement>('#app')!;
  const pill = document.querySelector<HTMLElement>('#tour')!;
  const text = document.querySelector<HTMLElement>('#tour-text')!;
  const live = document.querySelector<HTMLElement>('#tour-live')!;
  const skip = document.querySelector<HTMLButtonElement>('#tour-skip')!;
  const listeners: ((active: boolean) => void)[] = [];

  let facts: TourFacts = { ...TOUR_START };
  let active = false;
  let shown: TourStep | null = null;
  let queued = false;
  /** Las zonas de URA se abren solas una vez por pueblo: si alguien las cierra, no se insiste. */
  let mapOpened = false;
  let openMap = (): void => {};

  const targets = (step: TourStep | null): HTMLElement[] => {
    const selector = step && TARGETS[step];
    return selector ? [...document.querySelectorAll<HTMLElement>(selector)] : [];
  };

  const show = (step: TourStep | null): void => {
    if (step === shown) return;
    for (const target of targets(shown)) delete target.dataset.halo;
    for (const target of targets(step)) target.dataset.halo = '';
    shown = step;
    pill.hidden = step === null;
    setText(live, step && `gida.urratsak.u${step}`);
    if (step === null) {
      delete app.dataset.tour;
      return;
    }
    app.dataset.tour = String(step);
    setText(text, `gida.urratsak.u${step}`);
  };

  const toggle = (next: boolean): void => {
    if (active === next) return;
    active = next;
    app.classList.toggle('touring', next);
    for (const listener of listeners) listener(next);
  };

  const finish = (): void => {
    if (!active) return;
    remember();
    const next = targets(shown).find((target) => target.offsetParent !== null);
    const focusInside = pill.contains(document.activeElement);
    show(null);
    toggle(false);
    // El botón de saltar desaparece: el foco pasa al control del que hablaba.
    if (focusInside) (next ?? document.querySelector<HTMLElement>('#maketa')!).focus({ preventScroll: true });
  };

  const render = (): void => {
    queued = false;
    if (!active) return;
    if (tourEnds(shown, facts)) {
      finish();
      return;
    }
    show(tourStep(facts));
    if (facts.phase === 'loading') mapOpened = false;
    if (shown !== 2 || mapOpened) return;
    mapOpened = true;
    if (facts.step === 'frame') openMap();
  };
  /** Cambiar de pueblo toca varias cosas seguidas: se espera a la última para no enseñar pasos de paso. */
  const queue = (): void => {
    if (queued) return;
    queued = true;
    queueMicrotask(render);
  };

  const update = (change: Partial<TourFacts>): void => {
    facts = { ...facts, ...change };
    queue();
  };
  const start = (): void => {
    mapOpened = false;
    toggle(true);
    update({ chosen: false });
  };

  skip.addEventListener('click', finish);
  // Elegir pueblo, sortearlo o cerrar sin cambiar: en los tres casos el selector se cierra.
  document.querySelector('#towns')!.addEventListener('close', () => update({ chosen: true }));

  return {
    isActive: () => active,
    start,
    startIfNew: () => {
      if (!seen()) start();
    },
    finish,
    update,
    onMap: (open) => {
      openMap = open;
    },
    onToggle: (listener) => void listeners.push(listener),
  };
}
