import { reducedMotion } from '../config/app';
import { HAS_TRAILER, trailerUrl } from '../config';
import { wireDialog } from './dialog';
import { currentLang, setText } from './i18n';

const byId = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

/** Tutorial corto: el vídeo no se pide hasta abrir la ventana. Hay uno por idioma, con los rótulos ya dentro. */
export function createTrailer(): void {
  const opener = byId<HTMLButtonElement>('title-trailer');
  setText(byId('title-trailer-text'), HAS_TRAILER ? 'trailerra.botoia' : 'trailerra.laster');
  opener.disabled = !HAS_TRAILER;
  if (!HAS_TRAILER) return;

  const dialog = byId<HTMLDialogElement>('trailer');
  const video = byId<HTMLVideoElement>('trailer-video');
  const failure = byId('trailer-error');

  video.addEventListener('error', () => {
    failure.hidden = false;
  });

  wireDialog(dialog, [opener], byId<HTMLButtonElement>('trailer-close'));
  opener.addEventListener('click', () => {
    failure.hidden = true;
    const url = trailerUrl(currentLang());
    if (video.getAttribute('src') !== url || video.error) video.src = url;
    else video.currentTime = 0;
    // Los tutoriales son mudos y los navegadores los dejan empezar solos; con movimiento reducido, empieza quien lo ve.
    if (!reducedMotion.matches) video.play().catch(() => undefined);
  });
  dialog.addEventListener('close', () => video.pause());
}
