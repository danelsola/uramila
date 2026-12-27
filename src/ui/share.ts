import type { Town } from '../town/frame';
import { townName } from './i18n';

/** Enlace limpio a una localidad: sin otros parámetros, ni siquiera en Ondarroa. */
function townLink(town: Town): string {
  const url = new URL(location.pathname.replace(/index\.html$/, ''), location.origin);
  url.searchParams.set('herria', town.id);
  return url.href;
}

/** Copia a la antigua, para páginas sin permiso de portapapeles (por ejemplo, en la Wi-Fi local sin https). */
function copyByHand(text: string): boolean {
  const field = document.createElement('textarea');
  field.value = text;
  field.readOnly = true;
  field.className = 'sr-only';
  const focused = document.activeElement as HTMLElement | null;
  document.body.append(field);
  field.select();
  const done = document.execCommand('copy');
  field.remove();
  focused?.focus({ preventScroll: true });
  return done;
}

/** En el móvil abre el menú de compartir; en PC copia el enlace. */
export async function shareTown(town: Town, title: string): Promise<'shared' | 'copied' | 'failed'> {
  const url = townLink(town);
  if ('share' in navigator && matchMedia('(pointer: coarse)').matches) {
    try {
      await navigator.share({ title, text: `${title} · ${townName(town)}`, url });
      return 'shared';
    } catch (error) {
      if ((error as DOMException).name === 'AbortError') return 'shared'; // Ha cerrado el menú sin elegir.
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    return 'copied';
  } catch {
    return copyByHand(url) ? 'copied' : 'failed';
  }
}
