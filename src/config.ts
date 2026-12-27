/** Lo que se cambia al publicar. La configuración técnica está en `src/config/app.ts`. */

/**
 * Dirección del repositorio, por ejemplo 'https://github.com/usuario/uramila'.
 * Con ella puesta, los créditos enseñan el enlace para descargar el código; vacía, no sale nada.
 */
export const REPO_URL: string = 'https://github.com/danelsola/uramila';

/** Correo de contacto: sale en los créditos, junto al nombre del autor. */
export const CONTACT_EMAIL = 'danelsolabarrieta@gmail.com';

/** Tutorial de la portada, uno por idioma: `public/media/tutorial-eu.mp4` y `tutorial-es.mp4`. Al cambiarlos hay que volver a compilar. */
export const trailerUrl = (lang: 'eu' | 'es'): string => `${import.meta.env.BASE_URL}media/tutorial-${lang}.mp4`;

/** Lo mira `vite.config.js` al compilar: si falta alguno de los dos, el botón queda desactivado y no se pide nada al servidor. */
declare const __HAS_TRAILER__: boolean;
export const HAS_TRAILER = __HAS_TRAILER__;
