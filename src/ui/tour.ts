import { compactView, touchScreen } from '../config/app';
import { TOUR_START, tourEnds, tourStep, type TourFacts, type TourStep } from '../game/tour';
import { setText } from './i18n';

const STORAGE_KEY = 'ibaiari-gida';

/** El control que toca en cada paso: lleva el halo. En el 2 y el 5 se toca la maqueta, y ahí no hay halo. */
const TARGETS: Record<TourStep, string | null> = {
  1: '#town-pill',
  2: null,
  // Sin el mapa de URA a la vista, a las piezas se va desde la barra del encuadre.
  3: '#guided-next, #straight',
  4: '.bar [data-piece="basoa"]',
  5: null,
  // Solo en PC, donde el selector está en la barra de abajo.
  6: '#choices',
  // En el móvil, después, el botón de la cápsula donde se eligen el año y la lluvia.
  7: '#start, #rain-go',
  8: '#views',
};

/** Con el dedo las piezas se ponen de otra forma, y las frases son más cortas para no tapar la maqueta. */
const textKey = (step: TourStep): string => `gida.${touchScreen.matches ? 'ukimenean' : 'urratsak'}.u${step}`;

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
  /** El jugador ha movido la maqueta o va directo a lo siguiente: el paso 2 queda hecho. En los demás no cuenta. */
  explored: () => void;
  /** Cómo abrir las zonas de URA: el paso 3 empieza con ellas a la vista. */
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
  const next = document.querySelector<HTMLButtonElement>('#tour-next')!;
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

  const say = (step: TourStep): void => {
    setText(live, textKey(step));
    setText(text, textKey(step));
  };

  const show = (step: TourStep | null): void => {
    if (step === shown) return;
    for (const target of targets(shown)) delete target.dataset.halo;
    for (const target of targets(step)) target.dataset.halo = '';
    shown = step;
    pill.hidden = step === null;
    next.hidden = step !== 2;
    if (step === null) {
      setText(live, null);
      delete app.dataset.tour;
      return;
    }
    app.dataset.tour = String(step);
    say(step);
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
    const control = targets(shown).find((target) => target.offsetParent !== null);
    const focusInside = pill.contains(document.activeElement);
    show(null);
    toggle(false);
    // El botón de saltar desaparece: el foco pasa al control del que hablaba.
    if (focusInside) (control ?? document.querySelector<HTMLElement>('#maketa')!).focus({ preventScroll: true });
  };

  const render = (): void => {
    queued = false;
    if (!active) return;
    if (tourEnds(shown, facts)) {
      finish();
      return;
    }
    show(tourStep(facts));
    // Quien ya ha llegado más lejos con un pueblo elegido no vuelve al paso 2.
    if (facts.chosen && shown !== null && shown > 2) facts.explored = true;
    if (facts.phase === 'loading') mapOpened = false;
    if (shown !== 3 || mapOpened) return;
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
    // El paso 2 enseña a girar con el ratón; con el dedo, la maqueta se mueve como cualquier mapa y no hace falta. Y el 6, el
    // selector de la barra: en el móvil, el año y la lluvia los pregunta la cápsula al hacer llover.
    update({ chosen: false, explored: touchScreen.matches, weather: compactView.matches });
  };
  const explored = (): void => {
    if (shown === 2) update({ explored: true });
  };

  skip.addEventListener('click', finish);
  next.addEventListener('click', () => {
    // El botón desaparece: el foco espera en la pastilla y, al abrirse las zonas de URA, pasa a su botón principal.
    pill.focus({ preventScroll: true });
    explored();
  });
  // Basta con tocarlo, aunque no se cambie nada.
  document.querySelector('#choices')!.addEventListener('click', () => update({ weather: true }));
  compactView.addEventListener('change', () => {
    if (compactView.matches) update({ weather: true });
  });
  touchScreen.addEventListener('change', () => {
    if (!active || shown === null) return;
    if (touchScreen.matches) explored();
    say(shown);
  });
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
    explored,
    onMap: (open) => {
      openMap = open;
    },
    onToggle: (listener) => void listeners.push(listener),
  };
}
