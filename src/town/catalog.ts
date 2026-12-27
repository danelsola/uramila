import { HOME, type Town } from './frame.ts';

/** Distancia máxima al municipio más próximo para dar por buena la ubicación del jugador. */
const NEAR_KM = 15;

/** Texto comparable: sin tildes ni mayúsculas, con guiones y barras como espacios. */
export const normalize = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[-/\s]+/g, ' ')
    .trim();

/** Índice de municipios: se carga una vez y se queda en memoria. */
export class Catalog {
  readonly towns: readonly Town[];
  private readonly keys: Map<Town, string[]>;

  constructor(towns: readonly Town[]) {
    this.towns = towns;
    this.keys = new Map(towns.map((town) => [town, [town.name, town.nameEs ?? '', ...(town.alt ?? [])].map(normalize)]));
  }

  find(id: string | null): Town | undefined {
    return this.towns.find((town) => town.id === id);
  }

  /** Accesos rápidos, en el orden acordado. */
  featured(): Town[] {
    return FEATURED.flatMap((id) => this.find(id) ?? []);
  }

  /** Un municipio al azar, distinto del que se está viendo; undefined si no hay otro. */
  random(current: string | null, dice = Math.random): Town | undefined {
    const others = this.towns.filter((town) => town.id !== current);
    return others[Math.floor(dice() * others.length)];
  }

  /** Primero los que empiezan así y luego los que lo contienen; a igual rango, por orden alfabético del nombre que se enseña. */
  search(query: string, shown: (town: Town) => string): Town[] {
    const wanted = normalize(query);
    if (!wanted) return [];
    const rank = (town: Town): number => {
      const keys = this.keys.get(town)!;
      if (keys.some((key) => key.startsWith(wanted))) return 0;
      return keys.some((key) => key.includes(wanted)) ? 1 : 2;
    };
    return this.towns
      .map((town) => ({ town, rank: rank(town) }))
      .filter((found) => found.rank < 2)
      .sort((a, b) => a.rank - b.rank || shown(a.town).localeCompare(shown(b.town), 'eu'))
      .map(({ town }) => town);
  }

  /** Municipio más próximo a una posición, o null si queda demasiado lejos. */
  nearest(lat: number, lon: number): Town | null {
    let best: Town | null = null;
    let least = NEAR_KM;
    for (const town of this.towns) {
      const km = haversineKm(lat, lon, town.lat, town.lon);
      if (km <= least) [least, best] = [km, town];
    }
    return best;
  }
}

/** Dos ciudades, tres pueblos conocidos y dos municipios rurales pequeños: Orozko y Okondo. */
const FEATURED = ['ondarroa', 'bilbo', 'orozko', 'gasteiz', 'okondo', 'oiartzun', 'tolosa'];

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const rad = Math.PI / 180;
  const a =
    Math.sin(((lat2 - lat1) * rad) / 2) ** 2 +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lon2 - lon1) * rad) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(a));
}

/** Descarga el índice. Si falla, queda Ondarroa, que no lo necesita. */
export async function loadCatalog(url: string): Promise<Catalog> {
  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const { items } = (await response.json()) as { items: Town[] };
    return new Catalog(items);
  } catch (error) {
    console.info('Índice de municipios no disponible.', error);
    return new Catalog([HOME]);
  }
}
