import { QUALITY, ZOOM, pickZoom } from '../config/app';
import { loadBaseLayers, type Footprint, type Layers, type Masks } from '../overlays/overlays';
import type { HeightRaster } from '../terrain/raster';
import { looksCoastal, shapeRelief, type Relief, type Shores } from '../terrain/relief';
import { fillVoids } from '../terrain/shore';
import { loadHeights } from '../terrain/tiles';
import { frameOf, type Frame, type Town } from './frame';

export interface TownData {
  town: Town;
  frame: Frame;
  relief: Relief;
  masks: Promise<Masks>;
  footprint: Promise<Footprint | null>;
  /** Se cumple si se pierde alguna capa. */
  incomplete: Layers['incomplete'];
  /** Pone las capas en la maqueta. */
  showLayers: Layers['show'];
  /** Se activa al dejar la localidad: lo que siga descargándose ya no interesa. */
  signal: AbortSignal;
}

/** Datos de CPU de una localidad ya visitada. Las texturas no se guardan: salen de la caché del navegador. */
interface Visited {
  relief: Relief;
  masks: Masks;
  footprint: Footprint;
}

const MAX_VISITED = 3;
const visited = new Map<string, Visited>();

function recall(key: string): Visited | undefined {
  const found = visited.get(key);
  if (found) {
    visited.delete(key);
    visited.set(key, found); // La más reciente, al final.
  }
  return found;
}

function remember(key: string, data: Visited): void {
  visited.delete(key);
  visited.set(key, data);
  for (const oldest of visited.keys()) {
    if (visited.size <= MAX_VISITED) break;
    visited.delete(oldest);
  }
}

/** Relieve sin huecos. Los del mar se rellenan; si falta tierra, se prueba el detalle ligero antes de rendirse. */
async function loadRaster(
  frame: Frame,
  shores: Promise<Shores>,
  coastal: boolean,
  signal: AbortSignal,
): Promise<HeightRaster> {
  for (const zoom of new Set([pickZoom(), ZOOM.light])) {
    const raster = await loadHeights(frame.bbox, zoom, signal);
    if (!raster.data.some(Number.isNaN)) return raster;
    const { sheets } = await shores;
    signal.throwIfAborted();
    if (fillVoids(raster, sheets, coastal) === 0) return raster;
  }
  throw new Error('Relieve incompleto');
}

/**
 * Descarga lo necesario para montar una localidad. `located` indica que la ha elegido la ubicación
 * del jugador: entonces también cuenta como costa si en el encuadre hay mar o ría.
 */
export async function loadTown(town: Town, located: boolean, signal: AbortSignal): Promise<TownData> {
  const n = QUALITY.segments;
  const frame = frameOf(town);
  const key = `${town.id}${located ? '@' : ''}`;
  const layers = loadBaseLayers(frame, n, town.isCoastal || located, signal);
  const base = { town, frame, signal, incomplete: layers.incomplete, showLayers: layers.show };
  const known = recall(key);
  if (known) {
    return {
      ...base,
      relief: known.relief,
      masks: Promise.resolve(known.masks),
      footprint: Promise.resolve(known.footprint),
    };
  }

  const [raster, shores] = await Promise.all([
    loadRaster(frame, layers.shores, town.isCoastal, signal),
    layers.shores,
  ]);
  signal.throwIfAborted();
  const coastal = town.isCoastal || (located && looksCoastal(raster, n, shores.cells));
  const relief = shapeRelief(raster, n, shores, coastal);
  // Solo se guarda lo que ha llegado entero: lo que falte se vuelve a pedir en la próxima visita.
  void Promise.all([layers.masks, layers.footprint]).then(([masks, footprint]) => {
    const complete = masks.urban && masks.river && masks.streets && footprint && (!coastal || (shores.cells.water && shores.cells.sea));
    if (complete && !signal.aborted) remember(key, { relief, masks, footprint });
  });
  return { ...base, relief, masks: layers.masks, footprint: layers.footprint };
}
