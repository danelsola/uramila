import { existsSync } from 'node:fs';
import { defineConfig } from 'vite';

export default defineConfig({
  // Rutas relativas: el build funciona también dentro de una subcarpeta.
  base: './',
  define: {
    __HAS_TRAILER__: ['eu', 'es'].every((lang) =>
      existsSync(new URL(`./public/media/tutorial-${lang}.mp4`, import.meta.url)),
    ),
  },
  // three.js pesa más de 500 kB por sí solo; el aviso por defecto no aporta nada aquí.
  build: { chunkSizeWarningLimit: 900 },
});
