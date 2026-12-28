import texts from '../i18n/UI-TEXTOS-EU-ES.json';
import { tenth } from '../game/challenge';
import type { Town } from '../town/frame';

export type Lang = keyof typeof texts;

/** Siempre se empieza en euskera: ni se mira el idioma del navegador ni se recuerda el de otra visita. */
let lang: Lang = 'eu';

export const currentLang = (): Lang => lang;
/** Nombre de una localidad: en euskera, solo el suyo; en castellano, el oficial. */
export const townName = (town: Town): string => (lang === 'es' ? (town.nameEs ?? town.name) : town.name);
/** Río de la localidad en el idioma actual, si lo tiene. */
export const riverName = (town: Town): string | undefined =>
  lang === 'es' ? (town.riverEs ?? town.river) : town.river;
/** Datos abiertos y fuentes, con sus licencias y los avisos sobre la simulación. */
export const sources = () => texts[lang].iturriak;
/** Artículos para saber más: los mismos seis, cada idioma con sus enlaces. */
export const articles = () => texts[lang].fitxak;
/** En euskera el signo va delante de la cifra. El espacio duro evita que se separen. */
export const percentText = (value: number | string): string =>
  lang === 'eu' ? `%\u00a0${value}` : `${value}\u00a0%`;

/** A la décima, con coma; el cero va solo. */
export const decimal = (value: number): string => (tenth(value) === 0 ? '0' : tenth(value).toFixed(1).replace('.', ','));

/** Parte inundada, siempre con un decimal: es la precisión con la que se juega. */
export const floodText = (percent: number): string => percentText(decimal(percent));

/** Cambio en puntos porcentuales, con su signo: «-1,8 puntu». */
export const pointsText = (points: number): string => {
  const sign = points < 0 ? '-' : points > 0 ? '+' : '';
  return `${sign}${fill('jokoa.emaitza.puntuak', { n: decimal(Math.abs(points)) })}`;
};

/** Texto de una clave con puntos, por ejemplo «uraGeruza.erakutsi». */
export function t(key: string): string {
  let node: unknown = texts[lang];
  for (const part of key.split('.')) node = (node as Record<string, unknown> | undefined)?.[part];
  return typeof node === 'string' ? node : key;
}

/** Texto con huecos: cambia cada «{nombre}» por su valor. */
export const fill = (key: string, values: Record<string, string>): string =>
  t(key).replace(/\{(\w+)\}/g, (gap, name: string) => values[name] ?? gap);

/** Escribe un texto. Lo que va entre <strong> y </strong> sale en negrita; cualquier otra marca se lee tal cual, sin pasar a HTML. */
function write(element: HTMLElement, text: string): void {
  // Al partir por un grupo, los trozos impares son los de dentro de las marcas.
  const parts = text.split(/<strong>(.*?)<\/strong>/).map((part, k) => {
    if (k % 2 === 0) return part;
    const strong = document.createElement('strong');
    strong.textContent = part;
    return strong;
  });
  element.replaceChildren(...parts.filter((part) => part !== ''));
}

/** Asigna una clave a un elemento; se volverá a traducir al cambiar de idioma. */
export function setText(element: HTMLElement, key: string | null): void {
  if (key === null) {
    delete element.dataset.i18n;
    element.textContent = '';
  } else {
    element.dataset.i18n = key;
    write(element, t(key));
  }
}

const listeners: (() => void)[] = [];
/** Avisa cuando cambia el idioma, para los textos que no llevan clave en el HTML. */
export const onLangChange = (listener: () => void): void => void listeners.push(listener);

export function translatePage(): void {
  document.documentElement.lang = lang;
  for (const el of document.querySelectorAll<HTMLElement>('[data-i18n]')) {
    write(el, t(el.dataset.i18n ?? ''));
  }
  for (const el of document.querySelectorAll<HTMLElement>('[data-i18n-aria]')) {
    const name = t(el.dataset.i18nAria ?? '');
    el.setAttribute('aria-label', name);
    if (el.dataset.tip !== undefined) el.title = name;
  }
}

export function setLang(next: Lang): void {
  lang = next;
  translatePage();
  for (const listener of listeners) listener();
}
