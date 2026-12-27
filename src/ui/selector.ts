import type { Catalog } from '../town/catalog';
import type { Town } from '../town/frame';
import { keepFocus, returnFocus } from './dialog';
import { keyIsTaken } from './keys';
import { covering } from './titleScreen';
import { fill, onLangChange, riverName, setText, t, townName } from './i18n';

const LOCATE = { timeout: 8000, maximumAge: 5 * 60 * 1000 };
/** Por debajo, el selector es una hoja inferior. Igual que en `style.css`. */
const sheet = matchMedia('(max-width: 639px)');

function byId<T extends HTMLElement>(id: string): T {
  return document.getElementById(id) as T;
}

/** Nombre y, si lo hay, el río en pequeño. */
function named(town: Town): Node[] {
  const main = document.createElement('span');
  main.textContent = townName(town);
  const river = riverName(town);
  if (!river) return [main];
  const small = document.createElement('small');
  small.textContent = river;
  return [main, small];
}

/**
 * Selector de localidad: buscador, ubicación y accesos rápidos. `onPick` recibe si la localidad
 * la ha elegido la ubicación del jugador, que nunca sale del navegador. `current` dice cuál se está viendo.
 */
export function createSelector(
  catalog: Catalog,
  current: () => string | null,
  onPick: (town: Town, located: boolean) => void,
): void {
  const pill = byId<HTMLButtonElement>('town-pill');
  const dialog = byId<HTMLDialogElement>('towns');
  const input = byId<HTMLInputElement>('town-search');
  const list = byId('town-results');
  const locate = byId<HTMLButtonElement>('town-locate');
  const message = byId('town-message');

  let found: Town[] = [];
  let active = -1;
  /** Cambia al cerrar: una ubicación que llega tarde ya no interesa. */
  let visit = 0;

  const pick = (town: Town, located = false): void => {
    dialog.close();
    onPick(town, located);
  };

  const highlight = (next: number): void => {
    list.children[active]?.setAttribute('aria-selected', 'false');
    active = next;
    const option = list.children[active];
    option?.setAttribute('aria-selected', 'true');
    option?.scrollIntoView({ block: 'nearest' });
    if (option) input.setAttribute('aria-activedescendant', option.id);
    else input.removeAttribute('aria-activedescendant');
  };

  const search = (): void => {
    const typed = input.value.trim() !== '';
    found = catalog.search(input.value, townName);
    list.replaceChildren(
      ...found.map((town, k) => {
        const option = document.createElement('li');
        option.id = `town-option-${k}`;
        option.role = 'option';
        option.setAttribute('aria-selected', 'false');
        option.textContent = townName(town);
        option.addEventListener('click', () => pick(town));
        return option;
      }),
    );
    list.scrollTop = 0;
    highlight(-1);
    list.hidden = found.length === 0;
    input.setAttribute('aria-expanded', String(found.length > 0));
    byId('town-none').hidden = !typed || found.length > 0;
    byId('town-quick').hidden = typed;
    byId('town-count').textContent = found.length > 0 ? fill('herria.emaitzak', { n: String(found.length) }) : '';
  };

  input.addEventListener('input', search);
  input.addEventListener('keydown', (event) => {
    if (event.isComposing) return;
    if (event.key === 'Escape') {
      // Sin esto, el primer Escape solo vaciaría el buscador.
      event.preventDefault();
      dialog.close();
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const town = found[Math.max(0, active)];
      if (town) pick(town);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (found.length === 0) return;
      const step = event.key === 'ArrowDown' ? 1 : -1;
      highlight(active < 0 && step < 0 ? found.length - 1 : (active + step + found.length) % found.length);
    }
  });
  // Pulsar una opción no debe quitar el foco al buscador ni bajar el teclado del móvil.
  list.addEventListener('pointerdown', (event) => event.pointerType === 'mouse' && event.preventDefault());

  const say = (key: string | null): void => {
    setText(message, key);
    message.hidden = key === null;
  };
  locate.addEventListener('click', () => {
    if (locate.getAttribute('aria-busy') === 'true') return;
    if (!navigator.geolocation) {
      say('herria.ukatua');
      return;
    }
    const mine = visit;
    const settle = (act: () => void) => (): void => {
      if (mine !== visit) return;
      locate.setAttribute('aria-busy', 'false');
      act();
    };
    locate.setAttribute('aria-busy', 'true');
    say('herria.bilatzen');
    navigator.geolocation.getCurrentPosition(
      ({ coords }) =>
        settle(() => {
          const town = catalog.nearest(coords.latitude, coords.longitude);
          if (town) pick(town, true);
          else say('herria.kanpo');
        })(),
      settle(() => say('herria.ukatua')),
      LOCATE,
    );
  });

  const chips = catalog.featured().map((town) => {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.addEventListener('click', () => pick(town));
    return { chip, town };
  });
  const random = byId<HTMLButtonElement>('town-random');
  random.before(...chips.map(({ chip }) => chip));
  random.addEventListener('click', () => {
    const town = catalog.random(current());
    if (town) pick(town);
  });
  // Si el índice no ha llegado, solo está Ondarroa y no hay nada que sortear.
  random.hidden = catalog.towns.length < 2;

  /** Cuelga de la pastilla en PC y se apoya en el teclado en el móvil. */
  const place = (): void => {
    if (!dialog.open) return;
    const box = pill.getBoundingClientRect();
    const seen = window.visualViewport;
    const keyboard = seen ? Math.max(0, innerHeight - seen.height - seen.offsetTop) : 0;
    dialog.style.setProperty('--left', `${box.left}px`);
    dialog.style.setProperty('--top', `${box.bottom + 8}px`);
    dialog.style.setProperty('--keyboard', `${keyboard}px`);
  };
  addEventListener('resize', place);
  window.visualViewport?.addEventListener('resize', place);

  const open = (): void => {
    if (covering()) return;
    input.value = '';
    say(null);
    search();
    dialog.showModal();
    place();
    // En el móvil, enfocar el buscador subiría el teclado y taparía los accesos rápidos.
    if (sheet.matches) dialog.focus();
    else input.focus();
  };
  pill.addEventListener('click', open);
  addEventListener('keydown', (event) => {
    if (event.key.toLowerCase() !== 'l' || event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
    // En el buscador, la «l» es una letra más.
    if (dialog.open || keyIsTaken(event)) return;
    // Con lluvia la pastilla no está, y el selector tampoco.
    if (pill.offsetParent === null) return;
    event.preventDefault();
    open();
  });
  dialog.addEventListener('close', () => {
    visit++;
    locate.setAttribute('aria-busy', 'false');
  });
  dialog.addEventListener('click', (event) => {
    if (event.target !== dialog) return;
    const box = dialog.getBoundingClientRect();
    const inside =
      event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom;
    if (!inside) dialog.close();
  });
  keepFocus(dialog);
  returnFocus(dialog, () => pill);

  const translate = (): void => {
    input.placeholder = t('herria.bilatu');
    input.setAttribute('aria-label', t('herria.bilatu'));
    for (const { chip, town } of chips) chip.replaceChildren(...named(town));
  };
  translate();
  onLangChange(translate);
}
