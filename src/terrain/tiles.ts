import { TILE_URL } from '../config/app';
import type { Bbox } from '../town/frame';
import { decodeHeights, planTiles, type HeightRaster } from './raster';

const TIMEOUT_MS = 20000;

/** Respuestas con las que el servidor dice que ahí no hay tesela: no sirve de nada insistir. */
const ABSENT = [204, 404, 410];

/** Descarga una tesela; null si el servidor no la tiene. */
async function loadTile(z: number, x: number, y: number, signal: AbortSignal): Promise<ImageBitmap | null> {
  const url = TILE_URL.replace('{z}', `${z}`).replace('{x}', `${x}`).replace('{y}', `${y}`);
  const response = await fetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]) });
  if (ABSENT.includes(response.status)) return null;
  if (!response.ok) throw new Error(`Tile ${z}/${x}/${y}: HTTP ${response.status}`);
  // Sin conversión de color: los canales RGB son datos, no una foto.
  return createImageBitmap(await response.blob(), {
    colorSpaceConversion: 'none',
    premultiplyAlpha: 'none',
  });
}

/**
 * Descarga las teselas que cubren el BBOX, las une y decodifica las alturas. Una tesela que no llega
 * no tira la maqueta: su sitio queda sin dato (NaN) y `fillVoids` decide si es mar o falta de verdad.
 */
export async function loadHeights(bbox: Bbox, z: number, signal: AbortSignal): Promise<HeightRaster> {
  const { tiles, width, height, crop } = planTiles(bbox, z);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Canvas 2D no disponible');

  await Promise.all(
    tiles.map(async ({ x, y, atX, atY }) => {
      // Un fallo suelto de red se reintenta una vez.
      const tile = await loadTile(z, x, y, signal)
        .catch(() => (signal.aborted ? null : loadTile(z, x, y, signal)))
        .catch(() => null);
      signal.throwIfAborted();
      if (!tile) return;
      ctx.drawImage(tile, atX, atY);
      tile.close();
    }),
  );
  return { data: decodeHeights(ctx.getImageData(0, 0, width, height).data), width, height, crop };
}
