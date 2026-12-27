import { playbackRate, STEPS_PER_SECOND, STORM_SECONDS, type Scenario } from './config.ts';
import { Chronicle, type StormEvent, type StormReport } from './chronicle.ts';
import { EngineMemory, WaterEngine, type Terrain } from './engine.ts';
import type { Piece } from './pieces.ts';

export type ToWorker =
  | { type: 'INIT_TOWN'; town: number; terrain: Terrain }
  | { type: 'start'; scenario: Scenario; pieces: Piece[] }
  | { type: 'baseline'; key: string; scenario: Scenario }
  | { type: 'dropBaseline' }
  | { type: 'add'; piece: Piece }
  | { type: 'speed'; value: number }
  | { type: 'pause'; value: boolean }
  | { type: 'skip' }
  | { type: 'stop' }
  | { type: 'recycle'; buffer: ArrayBuffer };

/** Todo lo que sale lleva el número de localidad, para poder ignorar lo que llegue de la anterior. */
export type FromWorker = { town: number } & (
  | { type: 'frame'; time: number; buffer: ArrayBuffer }
  | { type: 'event'; event: StormEvent; piece: number | null }
  | { type: 'done'; percent: number | null; peak: ArrayBuffer; report: StormReport }
  | { type: 'baseline'; key: string; percent: number | null; peak: ArrayBuffer }
);
type Message = FromWorker extends infer M ? (M extends unknown ? Omit<M, 'town'> : never) : never;

interface Scope {
  onmessage: ((event: MessageEvent<ToWorker>) => void) | null;
  postMessage: (message: FromWorker, transfer?: Transferable[]) => void;
}
const scope = self as unknown as Scope;

const STEP = 1 / STEPS_PER_SECOND;
const FRAME_MS = 1000 / 30;
/** Tiempo máximo de cálculo seguido, para atender mensajes con agilidad. */
const SLICE_MS = 24;
/** A toda velocidad se atienden menos mensajes y se aprovecha más el procesador. */
const FLAT_OUT_SLICE_MS = 60;
/** Lo que avanza la tormenta sin piezas en los huecos que deja la partida. */
const SPARE_SLICE_MS = 8;

/** Avisos por tormenta y separación mínima entre ellos, para que dé tiempo a leerlos. */
const MAX_EVENTS = 4;
const EVENT_GAP_MS = 4000;
/** La crónica mira el motor unas ocho veces por segundo de juego. */
const WATCH_STEPS = 8;

let town = 0;
let terrain: Terrain | null = null;
/** Memoria de los dos motores, la partida y la comparación: solo se renueva si cambia la rejilla. */
let stores: { game: EngineMemory; baseline: EngineMemory } | null = null;
let buffers: ArrayBuffer[] = [];
let timer = 0;

/** Partida en curso. */
let game: { engine: WaterEngine; chronicle: Chronicle } | null = null;
let pending: { event: StormEvent; piece: number | null }[] = [];
let told = new Set<string>();
let lastTold = 0;
let steps = 0;
let speed = 1;
let paused = false;
let skipping = false;
let last = 0;
let owed = 0;
let lastFrame = 0;

/** La misma tormenta sin piezas: se calcula antes de jugar o en los huecos de la partida. */
let baseline: { engine: WaterEngine; key: string } | null = null;

const send = (message: Message, transfer: Transferable[]): void =>
  scope.postMessage({ ...message, town } as FromWorker, transfer);

function wake(): void {
  clearTimeout(timer);
  timer = self.setTimeout(tick, 0);
}

function tick(): void {
  let wait = 0;
  if (game) {
    playGame();
    if (game) wait = skipping || (owed >= STEP && !paused) ? 0 : 8;
  }
  // Con la partida al día queda tiempo libre; sin partida, la comparación va a toda velocidad.
  if (baseline && (!game || (!skipping && owed < STEP))) {
    advanceBaseline(game && !paused ? SPARE_SLICE_MS : FLAT_OUT_SLICE_MS);
    wait = 0;
  }
  if (game || baseline) timer = self.setTimeout(tick, wait);
}

function playGame(): void {
  if (!game) return;
  const { engine, chronicle } = game;
  const now = performance.now();
  // Si el equipo no llega, el juego va algo más lento en lugar de acumular retraso.
  const rate = speed * playbackRate(engine.time);
  if (!paused) owed = Math.min(0.12 * rate, owed + ((now - last) / 1000) * rate);
  last = now;

  while (engine.time < STORM_SECONDS && (skipping || owed >= STEP)) {
    engine.step();
    owed -= STEP;
    if (++steps % WATCH_STEPS === 0) pending.push(...chronicle.check());
    if (performance.now() - now > (skipping ? FLAT_OUT_SLICE_MS : SLICE_MS)) break;
  }
  if (engine.time >= STORM_SECONDS - STEP / 2) {
    const peak = peakOf(engine);
    send({ type: 'done', percent: engine.affectedPercent(), peak, report: chronicle.report() }, [peak]);
    game = null;
    return;
  }
  if (!skipping) tell(now);
  if (now - lastFrame >= FRAME_MS - 4) sendFrame(engine);
}

function advanceBaseline(slice: number): void {
  if (!baseline) return;
  const { engine, key } = baseline;
  const from = performance.now();
  while (engine.time < STORM_SECONDS && performance.now() - from < slice) engine.step();
  if (engine.time < STORM_SECONDS - STEP / 2) return;
  const peak = peakOf(engine);
  send({ type: 'baseline', key, percent: engine.affectedPercent(), peak }, [peak]);
  baseline = null;
}

/** Cuenta el siguiente suceso: uno por clase, espaciados y como mucho cuatro. */
function tell(now: number): void {
  if (pending.length === 0 || told.size >= MAX_EVENTS || now - lastTold < EVENT_GAP_MS) return;
  const next = pending.shift()!;
  const kind = next.event.startsWith('lurzorua') ? 'lurzorua' : next.event;
  if (told.has(kind)) return;
  told.add(kind);
  lastTold = now;
  send({ type: 'event', ...next }, []);
}

function sendFrame(engine: WaterEngine): void {
  const buffer = buffers.pop();
  if (!buffer) return; // El hilo principal aún usa los dos: se salta este fotograma.
  lastFrame = performance.now();
  engine.writeMillimetres(new Uint16Array(buffer), false);
  send({ type: 'frame', time: engine.time, buffer }, [buffer]);
}

function peakOf(engine: WaterEngine): ArrayBuffer {
  const peak = new Uint16Array(terrain!.n ** 2);
  engine.writeMillimetres(peak, true);
  return peak.buffer;
}

scope.onmessage = ({ data }) => {
  switch (data.type) {
    case 'INIT_TOWN': {
      const { n } = data.terrain;
      game = baseline = null;
      town = data.town;
      terrain = data.terrain;
      if (stores?.game.n !== n) {
        stores = { game: new EngineMemory(n), baseline: new EngineMemory(n) };
        buffers = [0, 1].map(() => new ArrayBuffer(n ** 2 * 2));
      }
      break;
    }
    case 'start': {
      if (!terrain || !stores) break;
      const engine = new WaterEngine(terrain, data.scenario, data.pieces, stores.game);
      game = { engine, chronicle: new Chronicle(engine, terrain, data.scenario, data.pieces) };
      pending = [];
      told = new Set();
      lastTold = -Infinity;
      speed = 1;
      paused = skipping = false;
      steps = owed = 0;
      last = performance.now();
      wake();
      break;
    }
    case 'baseline':
      if (!terrain || !stores) break;
      baseline = { engine: new WaterEngine(terrain, data.scenario, [], stores.baseline), key: data.key };
      wake();
      break;
    case 'dropBaseline':
      baseline = null;
      break;
    case 'add':
      game?.engine.addPiece(data.piece);
      game?.chronicle.add(data.piece);
      break;
    case 'speed':
      speed = data.value;
      break;
    case 'pause':
      paused = data.value;
      break;
    case 'skip':
      skipping = true;
      break;
    case 'stop':
      game = baseline = null;
      break;
    case 'recycle':
      // Tras cambiar de rejilla puede volver un búfer del tamaño antiguo.
      if (terrain && data.buffer.byteLength === terrain.n ** 2 * 2) buffers.push(data.buffer);
      break;
  }
};
