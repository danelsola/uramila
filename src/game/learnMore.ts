/** Qué recurso de «Gehiago jakin» se ofrece al acabar cada partida. Los enlaces y sus preguntas, en los textos (`fitxak.estekak`). */
import type { Epoch, PieceType } from '../sim/config';

/** `id` de cada recurso en `UI-TEXTOS-EU-ES.json`. */
export type ResourceId = 'deba' | 'zoruak' | 'egurra' | 'bakio' | 'bilbo' | 'valentzia' | 'zuhaitzak' | 'oztopoak' | 'uholdeak';

/** Municipios que protagonizan un recurso. */
const TOWNS: Record<string, ResourceId> = { bakio: 'bakio', bilbo: 'bilbo' };
/** El Deba y los afluentes suyos que dan nombre al río de algún municipio. */
const DEBA_BASIN = ['Deba', 'Ego', 'Oñati', 'Antzuola', 'Aramaio'];

export interface PlayedGame {
  town: { id: string; river?: string };
  epoch: Epoch;
  pieces: readonly { type: PieceType }[];
}

/** Primero, el caso real del propio municipio; después, lo que ha pasado en la partida; si no, el más general. */
export function resourceFor({ town, epoch, pieces }: PlayedGame): ResourceId {
  if (TOWNS[town.id]) return TOWNS[town.id];
  if (town.river && DEBA_BASIN.includes(town.river)) return 'deba';
  const has = (type: PieceType): boolean => pieces.some((piece) => piece.type === type);
  if (has('presa')) return 'oztopoak';
  if (epoch !== 'gaur') return 'bilbo';
  // Solo con suelo permeable, el vídeo que lo explica; con bosque o muros, el del espacio para el río.
  return has('lurzorua') && !has('basoa') && !has('horma') ? 'zoruak' : 'uholdeak';
}
