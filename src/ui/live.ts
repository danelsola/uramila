/** Avisos para lectores de pantalla, todos por la misma región (`#live`, aria-live="polite"). */

/** Lo que llega casi a la vez se lee junto: una región solo conserva su último texto. */
const GATHER_MS = 150;

let waiting: string[] = [];
let timer = 0;

export function announce(...lines: (string | null | undefined)[]): void {
  for (const line of lines) if (line && !waiting.includes(line)) waiting.push(line);
  if (waiting.length === 0 || timer) return;
  const region = document.getElementById('live');
  // Vaciarla antes hace que se lea también un texto repetido.
  if (region) region.textContent = '';
  timer = window.setTimeout(() => {
    timer = 0;
    if (region) region.textContent = waiting.map((line) => (/[.!?…]$/.test(line) ? line : `${line}.`)).join(' ');
    waiting = [];
  }, GATHER_MS);
}
