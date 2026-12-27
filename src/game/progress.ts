import { EPOCHS, RAINS, type Epoch, type Rain, type Scenario } from '../sim/config';
import type { StormReport } from '../sim/chronicle';
import { isWorse } from './challenge';

function read(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null; // Sin almacenamiento, o con datos estropeados, se empieza de cero.
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Sin almacenamiento, las marcas duran lo que dure la visita.
  }
}

interface Mark {
  best: number;
  won: boolean;
}

export const cellKey = ({ epoch, rain }: Scenario): string => `${epoch}-${rain}`;
export const ALL_CELLS: readonly { epoch: Epoch; rain: Rain }[] = EPOCHS.flatMap((epoch) =>
  RAINS.map((rain) => ({ epoch, rain })),
);

/** Localidades cuyo encuadre ha cambiado: las marcas del anterior ya no son comparables. */
const REFRAMED: Record<string, string> = { hondarribia: '-2', oiartzun: '-2' };

/** Mejores marcas de una localidad, una por casilla del 3x3. */
export class Marks {
  private readonly key: string;
  private readonly marks = new Map<string, Mark>();

  constructor(town: string) {
    this.key = `ibaiari-markak-${town}${REFRAMED[town] ?? ''}`;
    const saved = read(this.key) as Record<string, Partial<Mark> | null> | null;
    if (saved === null || typeof saved !== 'object') return;
    for (const cell of ALL_CELLS) {
      const mark = saved[cellKey(cell)];
      if (mark && typeof mark.best === 'number' && Number.isFinite(mark.best)) {
        this.marks.set(cellKey(cell), { best: mark.best, won: mark.won === true });
      }
    }
  }

  won(): Set<string> {
    return new Set([...this.marks].filter(([, mark]) => mark.won).map(([key]) => key));
  }

  /** Apunta una partida y devuelve la mejor marca que había antes, o null. */
  record(scenario: Scenario, percent: number, won: boolean): number | null {
    const key = cellKey(scenario);
    const before = this.marks.get(key);
    this.marks.set(key, {
      best: Math.min(percent, before?.best ?? Infinity),
      won: won || before?.won === true,
    });
    write(this.key, Object.fromEntries(this.marks));
    return before?.best ?? null;
  }
}

export type Finding =
  | 'babesBikaina'
  | 'itsasoarenTapoia'
  | 'ibaiariLekua'
  | 'presaGainditua'
  | 'hormarenTranpa';

export interface GameFacts {
  scenario: Scenario;
  percent: number;
  baseline: number;
  won: boolean;
  pieces: number;
  report: StormReport;
  /** En el interior no se menciona el mar. */
  coastal: boolean;
}

/** Fenómenos que se han dado en la partida, del más raro al más común. */
export function findingsIn({ scenario, percent, baseline, won, pieces, report, coastal }: GameFacts): Finding[] {
  const heavy = scenario.rain === 'euriJasa';
  const found: [Finding, boolean][] = [
    ['babesBikaina', heavy && pieces > 0 && percent < baseline / 2],
    ['itsasoarenTapoia', coastal && won && scenario.epoch === 'e2100'],
    ['ibaiariLekua', won && report.dams + report.walls === 0],
    ['presaGainditua', heavy && report.damsOver > 0],
    // Con presas de por medio no se puede culpar solo a los muros.
    ['hormarenTranpa', isWorse(percent, baseline) && report.walls > 0 && report.dams === 0],
  ];
  return found.filter(([, happened]) => happened).map(([name]) => name);
}

const FINDINGS_KEY = 'ibaiari-oharrak';
let known: string[] | null = null;

/** El primer hallazgo que aún no se había enseñado; queda guardado para no repetirlo. */
export function discover(found: readonly Finding[]): Finding | null {
  if (known === null) {
    const saved = read(FINDINGS_KEY);
    known = Array.isArray(saved) ? saved.filter((name) => typeof name === 'string') : [];
  }
  const fresh = found.find((name) => !known!.includes(name));
  if (!fresh) return null;
  known.push(fresh);
  write(FINDINGS_KEY, known);
  return fresh;
}
