import type { Scenario } from '../sim/config';
import type { StormEvent, StormReport } from '../sim/chronicle';
import type { Terrain } from '../sim/engine';
import type { Piece } from '../sim/pieces';
import { waterIn, type Water } from '../sim/wire';
import type { FromWorker, ToWorker } from '../sim/worker';
import { cellKey as scenarioKey } from './progress';

export interface SimulationEvents {
  /** `soak`: lo que ha absorbido cada pieza, en metros. */
  onFrame: (time: number, water: Water, soak: readonly number[]) => void;
  /** Algo digno de contar durante la lluvia, con el número de la pieza que lo provoca. */
  onEvent: (event: StormEvent, piece: number | null) => void;
  onDone: (percent: number | null, peak: Water, report: StormReport, soak: readonly number[]) => void;
  /** Ya se conoce el resultado sin piezas de un escenario. */
  onBaseline: () => void;
  onError: () => void;
}

interface Unaided {
  percent: number | null;
  peak: Water;
}

const plain = ({ type, x, y, angle, side }: Piece): Piece => ({ type, x, y, angle, side });

/** El motor, en un único hilo que dura toda la visita: la partida y la misma tormenta sin piezas. */
export class Simulation {
  private readonly worker = new Worker(new URL('../sim/worker.ts', import.meta.url), { type: 'module' });
  private readonly known = new Map<string, Unaided>();
  /** Número de localidad: lo que llegue con otro es de la anterior. */
  private town = 0;
  private ready = false;
  private running: string | null = null;
  /** Escenario de la partida en curso, si se juega sin piezas. */
  private unaided: string | null = null;

  constructor(events: SimulationEvents) {
    this.worker.onerror = events.onError;
    this.worker.onmessage = ({ data }: MessageEvent<FromWorker>) => {
      const current = data.town === this.town && this.ready;
      switch (data.type) {
        case 'frame':
          if (current) events.onFrame(data.time, waterIn(data.buffer), data.soak);
          this.send({ type: 'recycle', buffer: data.buffer }, [data.buffer]);
          break;
        case 'event':
          if (current) events.onEvent(data.event, data.piece);
          break;
        case 'done': {
          if (!current) break;
          const peak = waterIn(data.peak);
          if (this.unaided) this.known.set(this.unaided, { percent: data.percent, peak });
          events.onDone(data.percent, peak, data.report, data.soak);
          break;
        }
        case 'baseline':
          if (!current) break;
          this.known.set(data.key, { percent: data.percent, peak: waterIn(data.peak) });
          this.running = null;
          events.onBaseline();
          break;
      }
    };
  }

  /** Cambia de localidad sin recrear el hilo. */
  initTown(terrain: Terrain): void {
    this.leaveTown();
    this.ready = true;
    this.send({ type: 'INIT_TOWN', town: this.town, terrain });
  }

  /** Para el motor y olvida los resultados de la localidad. */
  leaveTown(): void {
    this.town++;
    this.ready = false;
    this.known.clear();
    this.running = this.unaided = null;
    this.send({ type: 'stop' });
  }

  get isReady(): boolean {
    return this.ready;
  }

  /** Porcentaje sin piezas; undefined si todavía se está calculando. */
  baselineOf(scenario: Scenario): number | null | undefined {
    const known = this.known.get(scenarioKey(scenario));
    return known && known.percent;
  }

  /** Hasta dónde llega el agua sin piezas. */
  baselinePeak(scenario: Scenario): Water | undefined {
    return this.known.get(scenarioKey(scenario))?.peak;
  }

  prepareBaseline(scenario: Scenario): void {
    const key = scenarioKey(scenario);
    if (!this.ready || this.known.has(key) || this.running === key) return;
    this.running = key;
    this.send({ type: 'baseline', key, scenario });
  }

  /** `quiet`: el primer aviso de la tormenta deja tiempo para leer el que ya hay. */
  start(scenario: Scenario, pieces: readonly Piece[], quiet = false): void {
    this.unaided = pieces.length === 0 ? scenarioKey(scenario) : null;
    if (this.unaided) {
      // La propia partida dará el resultado sin piezas: no hace falta calcularlo dos veces.
      this.send({ type: 'dropBaseline' });
      this.running = null;
    }
    this.send({ type: 'start', scenario, pieces: pieces.map(plain), quiet });
  }

  /** Añade una pieza a la tormenta en curso. */
  addPiece(scenario: Scenario, piece: Piece): void {
    this.send({ type: 'add', piece: plain(piece) });
    if (!this.unaided) return;
    // Ya no es una partida sin piezas: hay que calcular esa referencia aparte.
    this.unaided = null;
    this.prepareBaseline(scenario);
  }

  setSpeed(value: number): void {
    this.send({ type: 'speed', value });
  }

  setPaused(value: boolean): void {
    this.send({ type: 'pause', value });
  }

  skip(): void {
    this.send({ type: 'skip' });
  }

  private send(message: ToWorker, transfer: Transferable[] = []): void {
    this.worker.postMessage(message, transfer);
  }
}
