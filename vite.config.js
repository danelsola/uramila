import { defineConfig } from 'vite';

export default defineConfig({
  // Rutas relativas: el build funciona también dentro de una subcarpeta.
  base: './',
  // three.js pesa más de 500 kB por sí solo; el aviso por defecto no aporta nada aquí.
  build: { chunkSizeWarningLimit: 900 },
});
