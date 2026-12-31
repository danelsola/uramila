import { CONTACT_EMAIL, REPO_URL } from '../config';
import { articles, currentLang, sources } from './i18n';

interface Link {
  testua: string;
  url: string;
}

export interface Dialog {
  /** Vuelve a escribir el contenido en el idioma actual. */
  render: () => void;
}

function externalLink(url: string, text: string): HTMLAnchorElement {
  const link = document.createElement('a');
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.textContent = text;
  return link;
}

/** Enlace que avisa también a quien no ve que se abre otra ventana. */
function sourceLink({ testua, url }: Link): HTMLAnchorElement {
  const link = externalLink(url, testua);
  const hint = document.createElement('span');
  hint.className = 'sr-only';
  // El título de un artículo va en euskera, pero el aviso sigue en el idioma de la página.
  hint.lang = currentLang();
  hint.textContent = ` (${sources().leihoBerria})`;
  link.append(hint);
  return link;
}

/** «Etiqueta: contenido», en una línea. */
function labelled(label: string, content: Node | string): HTMLParagraphElement {
  const line = paragraph('source-line', '');
  const name = document.createElement('span');
  name.textContent = `${label}: `;
  line.append(name, content);
  return line;
}

function links(list: readonly Link[]): HTMLParagraphElement {
  const line = paragraph('source-links', '');
  line.append(...list.map(sourceLink));
  return line;
}

/** Párrafo que cambia «{posta}» por el correo de contacto, con su enlace. */
function withEmail(text: string): HTMLParagraphElement {
  const line = paragraph('', '');
  text.split('{posta}').forEach((part, k) => {
    if (k > 0) {
      const link = document.createElement('a');
      link.href = `mailto:${CONTACT_EMAIL}`;
      link.textContent = CONTACT_EMAIL;
      line.append(link);
    }
    line.append(part);
  });
  return line;
}

/** Créditos: autoría, licencia, modelo e inspiración, cada uno con su título. */
function creditsBlock(): HTMLElement {
  const block = document.createElement('div');
  block.className = 'credits';
  for (const entry of sources().kredituak) {
    const title = document.createElement('h3');
    title.textContent = entry.titulua;
    const item = document.createElement('section');
    item.append(title, withEmail(entry.testua));
    if ('kodea' in entry && entry.kodea && entry.berrerabili && REPO_URL) {
      const { esteka, atala } = entry.berrerabili;
      // `atala`: el apartado del README, tal como GitHub escribe su título en la dirección.
      item.append(links([{ testua: entry.kodea, url: REPO_URL }, { testua: esteka, url: `${REPO_URL}#${atala}` }]));
    }
    block.append(item);
  }
  return block;
}

/** Créditos y, debajo, los datos abiertos: qué es cada conjunto, de quién, para qué se usa, su ficha y su licencia. */
export function sourcesContent(): Node[] {
  const { datuak, sarrera, zerrenda, geruzak, lizentzia, laguntza, balioHandia, simulazioa, oharra } = sources();
  const list = document.createElement('ol');
  list.className = 'sources-list';
  for (const source of zerrenda) {
    const title = document.createElement('h4');
    title.textContent = source.izena;
    const item = document.createElement('li');
    item.append(title, paragraph('source-owner', source.nork), paragraph('source-use', source.zertarako));
    if (source.geruzak) {
      const code = document.createElement('code');
      code.textContent = source.geruzak;
      item.append(labelled(geruzak, code));
    }
    item.append(links(source.estekak));
    if (source.lizentzia) item.append(labelled(lizentzia, sourceLink(source.lizentzia)));
    list.append(item);
  }
  const value = document.createElement('div');
  value.className = 'high-value';
  const heading = document.createElement('h3');
  heading.textContent = balioHandia.titulua;
  value.append(heading, paragraph('', balioHandia.testua));
  const dataTitle = document.createElement('h3');
  dataTitle.className = 'data-title';
  dataTitle.textContent = datuak;
  return [
    creditsBlock(),
    dataTitle,
    paragraph('intro', sarrera),
    list,
    paragraph('credit', laguntza.testua),
    links(laguntza.estekak),
    value,
    paragraph('disclaimer', simulazioa),
    paragraph('credit', oharra),
  ];
}

function paragraph(className: string, text: string): HTMLParagraphElement {
  const element = document.createElement('p');
  element.className = className;
  element.textContent = text;
  return element;
}

function heading(level: 'h3' | 'h4', text: string): HTMLHeadingElement {
  const element = document.createElement(level);
  element.textContent = text;
  return element;
}

/** Qué hacer antes, durante y a largo plazo. Los dos primeros apartados resumen las recomendaciones de 112 SOS Deiak. */
function actionBlock(): HTMLElement {
  const { titulua, atalak, esteka, iturria } = articles().ekintza;
  const title = heading('h3', titulua);
  title.tabIndex = -1;
  const steps = document.createElement('div');
  steps.className = 'advice';
  for (const { titulua: name, aholkuak } of atalak) {
    const list = document.createElement('ul');
    list.append(
      ...aholkuak.map((text) => {
        const item = document.createElement('li');
        item.textContent = text;
        return item;
      }),
    );
    const step = document.createElement('section');
    step.append(heading('h4', name), list);
    steps.append(step);
  }
  const block = document.createElement('section');
  block.className = 'learn-block';
  block.append(title, steps, sourceLink(esteka), paragraph('reference', iturria));
  return block;
}

/**
 * «Gehiago jakin»: una entradilla con un atajo a los consejos; en qué se distinguen los azudes que
 * se derriban y la pieza de madera del juego; por cada recurso, su título enlazado (el original, en
 * euskera), qué cuenta y la referencia; y, al final, qué puede hacer cada cual.
 */
export function learnContent(): Node[] {
  const { sarrera, bereizketa, estekak } = articles();
  const action = actionBlock();
  const jump = document.createElement('button');
  jump.type = 'button';
  jump.className = 'link-button jump';
  jump.textContent = articles().ekintza.titulua;
  jump.addEventListener('click', () => {
    action.scrollIntoView({ block: 'start' });
    action.querySelector('h3')?.focus({ preventScroll: true });
  });
  const list = document.createElement('ul');
  list.className = 'articles';
  const note = document.createElement('li');
  note.className = 'explanation';
  note.append(heading('h3', bereizketa.titulua), paragraph('', bereizketa.testua));
  list.append(note);
  for (const { izena, gida, url, iturria, ...rest } of estekak) {
    const link = sourceLink({ testua: izena, url });
    link.lang = 'eu';
    const title = document.createElement('h3');
    // La pieza del juego a la que se refiere va delante, en el idioma de la página.
    if ('gaia' in rest && rest.gaia) title.append(`${rest.gaia}: `);
    title.append(link);
    const item = document.createElement('li');
    item.append(title, paragraph('guide-line', gida), paragraph('reference', iturria));
    list.append(item);
  }
  return [paragraph('intro', sarrera), jump, list, action];
}

export function createDialog(
  dialog: HTMLDialogElement,
  body: HTMLElement,
  openers: readonly HTMLButtonElement[],
  closer: HTMLButtonElement,
  content: () => Node[],
): Dialog {
  wireDialog(dialog, openers, closer);
  return { render: () => body.replaceChildren(...content()) };
}

/** Abre y cierra una ventana, y devuelve el foco al botón que la abrió. */
function wireDialog(
  dialog: HTMLDialogElement,
  openers: readonly HTMLButtonElement[],
  closer: HTMLButtonElement,
): void {
  let opener = openers[0];
  // showModal() ya cierra con Esc.
  for (const button of openers) {
    button.addEventListener('click', () => {
      opener = button;
      dialog.showModal();
      dialog.scrollTo({ top: 0, behavior: 'instant' });
      closer.focus({ preventScroll: true });
    });
  }
  closer.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
  keepFocus(dialog);
  returnFocus(dialog, () => opener);
}

/** Tab da la vuelta dentro del diálogo en lugar de salir a la barra del navegador. */
export function keepFocus(dialog: HTMLDialogElement): void {
  dialog.addEventListener('keydown', (event) => {
    if (event.key !== 'Tab') return;
    const items = [...dialog.querySelectorAll<HTMLElement>('a[href], button, input')].filter(
      (item) => item.offsetParent !== null,
    );
    const first = items[0];
    const last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });
}

/**
 * Al cerrar, el foco vuelve al control que abrió el diálogo. El navegador ya lo intenta, pero falla si se
 * abrió con una tecla o en Safari, donde pulsar un botón no lo enfoca.
 */
export function returnFocus(dialog: HTMLDialogElement, target: () => HTMLElement | null): void {
  dialog.addEventListener('close', () => target()?.focus({ preventScroll: true }));
}
