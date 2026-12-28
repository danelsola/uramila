import { MathUtils, type PerspectiveCamera } from 'three';
import { createSound } from '../audio/sound';
import { MODEL_SIZE, QUALITY, reducedMotion, SIMULATED_WATER_UNDER_MAP, touchScreen } from '../config/app';
import { isBlank, type UraAreas } from '../overlays/levels';
import { lightBed, loadUra, setBed, setUraSteps, uraCover } from '../overlays/overlays';
import type { CameraRig } from '../scene/controls';
import type { Rain } from '../scene/rain';
import type { Stage } from '../scene/stage';
import { downstream, keyPieces, upstreamOf } from '../scene/story';
import { createSurge, SURGE_SECONDS, type Surge } from '../scene/surge';
import { strikes } from '../scene/weather';
import {
  AFFECTED_DEPTH,
  MAX_PIECES,
  PEAKS,
  PIECE_TYPES,
  pieceSpec,
  watched,
  type PieceType,
  type Scenario,
} from '../sim/config';
import { floodedByRiver } from '../sim/reach';
import { inflowShape, rainShape } from '../sim/hydrograph';
import { orient } from '../sim/orient';
import { connectedSea } from '../sim/riverbed';
import { noWater, type Water } from '../sim/wire';
import { toScene, type MapPoint } from '../terrain/ground';
import { createBuildings, type Buildings } from '../terrain/buildings';
import type { TownData } from '../town/loader';
import type { Waterways, World } from '../town/world';
import { createDraftChip } from '../ui/draftChip';
import type { Hud, Outcome, PrepStep, View } from '../ui/hud';
import { keyIsTaken } from '../ui/keys';
import { createMicroLabel } from '../ui/microLabel';
import { AT_REST, easeLife, watchPiece, type Life } from './alive';
import { buzz } from './birth';
import { Blink, SIDE_SECONDS } from './blink';
import { createNarrator, type Stop } from './narrator';
import { covers, PieceView, type PlacedPiece } from './pieceView';
import { createPlacement } from './placement';
import { goalFor, isWon, verdictOf } from './challenge';
import { damBed } from './damBed';
import { aftereffectOf, pushingWall, wayOut, worth2100 } from './downstream';
import { hintFor, wallsHurt } from './hint';
import { resourceFor } from './learnMore';
import { discover, findingsIn, Marks } from './progress';
import { nearestSpot, OFF_TOWN, settle, whyInvalid, type Board } from './rules';
import { Simulation } from './simulation';
import { gainedCells, gainFocus, Today } from './today';
import { grabs, reopened, type Point } from './touch';
import type { ZoneSpots } from './zones';

/** Distancia a la que un toque alcanza una pieza ya colocada, en metros. */
const PICK_M = 60;
/** Duración del destello de la pieza que protagoniza un aviso. */
const PULSE_SECONDS = 1.8;
/** El del efecto esponja, al acabar: más suave, y cuando el plano ya se está abriendo. */
const SPONGE = { seconds: 2.4, force: 0.6, wait: 0.5 };
/** Al pasar de Gaur a 2100 en la tarjeta, lo que se ven las áreas ganadas antes de apagarse, en segundos. */
const GAINED_SECONDS = 0.8;
/** Gestos con los que el jugador retoma el mando: cortan el parpadeo. */
const GESTURES = ['pointerdown', 'wheel', 'keydown'] as const;
/** Tras cambiar de paso, un doble clic no debe pulsar lo que aparece debajo. */
const SETTLE_MS = 450;
/** Parte del casco mojado que tiene que estar junto al río para aconsejar sobre el río y no sobre la lluvia. */
const RIVER_SHARE = 0.1;
/** Terreno que abarca la cámara narrativa en cada parada, en unidades de escena. */
const SPANS = { piece: 4.4, river: 6.5, town: 5.4, gain: 4 };
/** Sitio de la etiqueta sobre las casas del centro, en píxeles. */
const TOWN_REACH_PX = 64;
/** Paso del giro manual. */
const TURN = Math.PI / 6;

/** Solo presas y muros tienen orientación. */
const isLinear = (type: PieceType | null | undefined): boolean => type === 'presa' || type === 'horma';

export interface Game {
  /** Avanza las animaciones. Devuelve true si hay que redibujar. */
  update: (dt: number, now: number) => boolean;
  isRaining: () => boolean;
  /** El juego lleva la cámara o compara Gaur con 2100: los topónimos se apartan. */
  isNarrating: () => boolean;
  /** Empieza una partida nueva en una maqueta recién montada. Se cumple cuando ya están los edificios, si los hay. */
  enterTown: (world: World, data: TownData) => Promise<void>;
  /** Suelta todo lo de la localidad, justo antes de liberar su maqueta. */
  leaveTown: () => void;
  /** Deja la partida en espera mientras carga otra localidad, y la recupera si no llega. */
  suspend: () => void;
  resume: () => void;
  /** Vuelve al encuadre de la localidad que se ve, sin piezas. */
  restart: () => void;
}

interface Deps {
  camera: PerspectiveCamera;
  canvas: HTMLCanvasElement;
  rig: CameraRig;
  rain: Rain;
  stage: Pick<Stage, 'setWeather' | 'flash'>;
  hud: Hud;
  invalidate: () => void;
  refreshShadows: () => void;
}

/** Lo que queda en la maqueta al acabar la tormenta. */
interface Aftermath {
  peak: Water;
  /** Falta comparar con la misma tormenta sin piezas, que puede llegar más tarde. */
  pending: boolean;
  /** Ha empezado con el parpadeo entre Gaur y 2100: no se le suma ningún otro efecto. */
  blinks: boolean;
}

/** Escenario con el que se entra en cada localidad. */
const FIRST_SCENARIO: Scenario = { epoch: 'gaur', rain: 'zirimiriLuzea' };

/** Lo que el juego tiene montado sobre la maqueta de la localidad actual. */
interface Stay {
  world: World;
  data: TownData;
  view: PieceView;
  ghostView: PieceView;
  marks: Marks;
  /** Mapa oficial: se pide una vez por localidad. Dice cuánto casco cubre en cada escalón. */
  ura: Promise<UraAreas>;
  /** Llegan con las capas de ríos y casco. */
  ways: Waterways | null;
  buildings: Buildings | null;
  /** El agua que un muro empuja río abajo. */
  surge: Surge;
}

/** Lo que brillan unas piezas: desde cuándo, cuánto tiempo y con qué fuerza. Dura lo que su fase. */
interface Pulse {
  pieces: readonly PlacedPiece[];
  start: number;
  seconds: number;
  strength: number;
  during: 'rain' | 'result';
}

/** Pieza que se está ajustando con el dedo: aún no cuenta, o es una ya puesta que se ha vuelto a abrir. */
interface Draft {
  piece: PlacedPiece;
  /** La pieza puesta que se está cambiando; sigue en su sitio hasta que se confirma. */
  origin: PlacedPiece | null;
  /** Por qué no cabe donde está, o null si cabe. */
  problem: string | null;
}

/** Reglas y fases del juego: PREP, RAIN y RESULT. Dura toda la visita; las localidades entran y salen. */
export function createGame(deps: Deps): Game {
  const { camera, canvas, rig, rain, stage, hud, invalidate, refreshShadows } = deps;
  const sound = createSound();

  let stay: Stay | null = null;
  /** Cargando otra localidad: la maqueta sigue a la vista, pero no se juega. */
  let suspended = false;
  let phase: 'prep' | 'rain' | 'result' = 'prep';
  /** Entrada guiada: encuadre, riesgos de URA y piezas. Una vez en las piezas ya no se repite. */
  let step: PrepStep = 'frame';
  let stepAt = 0;
  let scenario = FIRST_SCENARIO;
  let pieces: PlacedPiece[] = [];
  let tool: PieceType | null = null;
  let selected: PlacedPiece | null = null;
  let ghost: PlacedPiece | null = null;
  let draft: Draft | null = null;
  /** Del dedo que arrastra la pieza a su centro: así no salta al agarrarla. */
  let grip: Point | null = null;
  /** Tipo que se lleva arrastrando desde la barra. */
  let draggedType: PieceType | null = null;
  /** El suelo permeable que se lleva en la mano está fuera del casco. */
  let offTown = false;
  /** Giro manual de la pieza que está en la mano, en radianes. */
  let turn = 0;
  /** Última pieza puesta sin soltar la herramienta: es la que gira el botón. */
  let justPlaced: PlacedPiece | null = null;
  /** Escalón del mapa oficial que se ha pedido: 0 apagado, y de 1 a 3 T=10, T=100 y T=500. */
  let uraSteps = 0;
  /** Lo que asoman ahora los edificios, de 0 a 1. */
  let risen = -1;
  let outcome: Outcome | null = null;
  let piecesDirty = false;
  let pulse: Pulse | null = null;
  /** Lo que el agua le hace a cada pieza: lo que se ve ahora y a dónde va. Vacío mientras se colocan. */
  const lives = new Map<PlacedPiece, { look: ReturnType<typeof watchPiece>; now: Life; goal: Life }>();
  /** Queda una pieza por poner con la tormenta en marcha. */
  let liveLeft = false;
  let paused = false;
  let aftermath: Aftermath | null = null;
  /** El resultado de Gaur, para compararlo en 2100 con las mismas piezas y la misma lluvia. */
  const today = new Today();
  /** Parpadeo en marcha entre Gaur y 2100. */
  let blink: Blink | null = null;
  /** La cámara está donde más cambia el agua y sigue siendo del juego: se abrirá al plano general si el jugador no la mueve. */
  let focused = false;
  /** Lo que se ve en la maqueta al acabar la tormenta. */
  let seeing: View = 'with';
  /** Sitios de la colocación asistida para la pieza que está en la mano. */
  let spots: ZoneSpots | null = null;
  const board = (): Board | null => stay?.ways?.board ?? null;

  const canPlace = (): boolean =>
    stay !== null && !suspended && ((phase === 'prep' && step === 'place') || (phase === 'rain' && liveLeft));

  /** Fuerza del río relativa a la mayor avenida posible, para la cascada. */
  const riverFlow = (time: number): number =>
    (inflowShape(scenario.rain, time) * PEAKS[scenario.epoch][scenario.rain].inflow) / PEAKS.e2100.euriJasa.inflow;

  // --- Piezas -------------------------------------------------------------
  /** El tipo que se tiene entre manos: el de la pieza que se ajusta, el que se arrastra o el elegido. */
  const heldType = (): PieceType | null => draft?.piece.type ?? draggedType ?? tool;
  const canTurn = (): boolean => canPlace() && isLinear(selected ? selected.type : heldType());
  const syncTurning = (): void => {
    // Con el dedo, el botón de girar va junto a la pieza.
    hud.setTurnable(canTurn() && !touchScreen.matches);
    rig.setTurning(canTurn());
    lightBed(touchScreen.matches && canPlace() && heldType() === 'presa');
  };
  const makeRoom = (): void => {
    if (!stay) return;
    const { view, world } = stay;
    stay.buildings?.makeRoom(
      (x, y, margin) =>
        view.group.visible && pieces.some((piece) => covers(piece, world.ground, x, y, margin)),
    );
  };
  /** Busca otra vez los sitios: cambian con la pieza elegida y con las ya puestas. */
  const findSpots = (): void => {
    const ways = stay?.ways;
    const type = tool;
    spots =
      ways && type && canPlace() && pieces.length < MAX_PIECES
        ? ways.zones.spots(type, pieces, (point) => {
            // Una presa en seco se admite a mano, pero no se propone.
            if (type === 'presa' && settle(ways.board, type, point.x, point.y).dry) return false;
            return whyInvalid(ways.board, shape(ways.board, type, point, 0), pieces) === null;
          })
        : null;
    hud.setZones(spots);
  };
  const changed = (): void => {
    piecesDirty = true;
    today.followPieces(pieces);
    findSpots();
    makeRoom();
    hud.setCount(pieces.length, MAX_PIECES);
    hud.setRemovable(selected !== null);
    syncTurning();
    invalidate();
  };
  const select = (piece: PlacedPiece | null): void => {
    if (selected === piece) return;
    selected = piece;
    changed();
  };
  /** Pieza lista para poner en un punto: con el imán al cauce, orientada y girada. */
  const shape = (on: Board, type: PieceType, point: MapPoint, bornAt: number, by = turn): PlacedPiece => {
    const { x, y } = settle(on, type, point.x, point.y);
    return { type, x, y, ...orient(on, type, x, y, by), turn: by, bornAt };
  };
  /** Al salir del casco con el suelo permeable se avisa una vez; al volver a entrar, el aviso se quita. */
  const warnOffTown = (off: boolean): void => {
    if (off === offTown) return;
    offTown = off;
    canvas.classList.toggle('blocked', off);
    hud.showNotice(off ? OFF_TOWN : null);
  };
  const showGhost = (point: MapPoint | null, type: PieceType | null = tool): void => {
    if (draft) return; // La pieza que se ajusta con el dedo ocupa su sitio.
    const on = board();
    ghost = point && type && on && canPlace() ? shape(on, type, point, -1e9) : null;
    // Al arrastrarla desde la barra con el dedo, ya va con el imán con el que se quedará.
    if (ghost && on && type && draggedType && touchScreen.matches) ghost = magnet(on, ghost, pieces);
    if (ghost && on) {
      const problem = whyInvalid(on, ghost, pieces);
      stay?.ghostView.setValid(problem === null, problem === OFF_TOWN);
      warnOffTown(problem === OFF_TOWN);
    } else {
      // El aviso se queda a leer, pero el cursor vuelve a ser el de siempre.
      offTown = false;
      canvas.classList.remove('blocked');
    }
    stay?.ghostView.draw(ghost ? [ghost] : [], null, 0);
    invalidate();
  };
  const setTool = (type: PieceType | null): void => {
    if (type !== null) narrator.cancel();
    tool = type;
    turn = 0;
    justPlaced = null;
    hud.setTool(type);
    syncTurning();
    rig.setPlacing(type !== null);
    placement.releaseKeys();
    canvas.classList.toggle('placing', type !== null);
    showGhost(null);
    findSpots();
    if (type !== null) select(null);
  };
  /** Las piezas que notan el agua desde ahora, y las que la aclaran o la hacen romper. */
  const enliven = (): void => {
    if (!stay?.ways) return;
    const { channel } = stay.ways.terrain;
    for (const piece of pieces) {
      if (!lives.has(piece)) lives.set(piece, { look: watchPiece(piece, channel, stay.world.ground.grid), now: AT_REST, goal: AT_REST });
    }
    stay.world.flood.setPieces(pieces);
  };
  const feel = (water: Water, soak: readonly number[]): void =>
    pieces.forEach((piece, k) => {
      const life = lives.get(piece);
      if (life) life.goal = life.look(water, soak[k] ?? 0);
    });
  /** Devuelve true mientras alguna pieza siga cambiando. */
  const stepLives = (dt: number): boolean => {
    let changing = false;
    for (const life of lives.values()) {
      const { now, goal } = life;
      if (Math.abs(goal.force - now.force) + Math.abs(goal.east - now.east) + Math.abs(goal.south - now.south) < 1e-3) continue;
      life.now = easeLife(now, goal, dt);
      changing = true;
    }
    return changing;
  };
  const lifeOf = (piece: PlacedPiece): Life => lives.get(piece)?.now ?? AT_REST;
  /** La pieza queda puesta: nace en la maqueta y, en el móvil, se nota en la mano. */
  const settleDown = (piece: PlacedPiece): void => {
    piece.bornAt = performance.now();
    if (touchScreen.matches) buzz();
  };
  const setLive = (left: boolean): void => {
    liveLeft = left;
    hud.setLive(left);
  };
  /** Deja una pieza nueva en la maqueta. */
  const put = (piece: PlacedPiece): void => {
    const on = board();
    // En una ladera seca se puede poner, pero conviene saberlo.
    const dry = on && piece.type === 'presa' && settle(on, piece.type, piece.x, piece.y).dry;
    hud.showNotice(dry ? 'jokoa.oharra.lehorra' : null);
    sound.tap(true);
    settleDown(piece);
    pieces.push(piece);
    justPlaced = piece;
    if (phase === 'rain') {
      simulation.addPiece(scenario, piece);
      enliven();
      setLive(false);
    }
    if (phase === 'rain' || pieces.length >= MAX_PIECES) setTool(null);
    changed();
  };
  /** Devuelve si la pieza ha quedado puesta. */
  const place = (type: PieceType, point: MapPoint): boolean => {
    const on = board();
    if (!on || !canPlace()) return false;
    if (pieces.length >= MAX_PIECES) {
      hud.showNotice('jokoa.oharra.beteta');
      return false;
    }
    const piece = shape(on, type, point, performance.now());
    const problem = whyInvalid(on, piece, pieces);
    if (problem) {
      hud.showNotice(problem);
      return false;
    }
    put(piece);
    return true;
  };
  const remove = (piece: PlacedPiece | null | undefined): void => {
    if (!piece) return;
    pieces = pieces.filter((p) => p !== piece);
    if (selected === piece) selected = null;
    if (justPlaced === piece) justPlaced = null;
    sound.tap(false);
    changed();
  };

  // --- Ajuste con el dedo: tocar, arrastrar y confirmar -------------------
  /** Imán del dedo: si la pieza no cabe donde ha caído, o la presa queda en seco, va al sitio bueno más próximo. */
  const magnet = (on: Board, piece: PlacedPiece, others: readonly PlacedPiece[]): PlacedPiece => {
    const { type } = piece;
    const at = (x: number, y: number): PlacedPiece => ({ ...piece, x, y, ...orient(on, type, x, y, piece.turn) });
    const fits = (x: number, y: number): boolean => whyInvalid(on, at(x, y), others) === null;
    const dry = type === 'presa' && settle(on, type, piece.x, piece.y).dry;
    if (!dry && whyInvalid(on, piece, others) === null) return piece;
    const spot = nearestSpot(on, piece, fits, type === 'presa' ? on.streams : undefined);
    return spot ? at(spot.x, spot.y) : piece;
  };
  /** Pone la pieza que se ajusta en un punto, con su imán, y la enseña. */
  const shapeDraft = (type: PieceType, point: MapPoint, by: number, origin: PlacedPiece | null, still = false): void => {
    const on = board();
    if (!on || !stay) return;
    const others = pieces.filter((piece) => piece !== origin);
    // Al abrir una pieza puesta o girarla (`still`), no se mueve de donde está mientras quepa.
    const kept: PlacedPiece = { type, x: point.x, y: point.y, ...orient(on, type, point.x, point.y, by), turn: by, bornAt: -1e9 };
    const stays = still && whyInvalid(on, kept, others) === null;
    const piece = stays ? kept : magnet(on, shape(on, type, point, -1e9, by), others);
    const opened = draft === null;
    draft = { piece, origin, problem: whyInvalid(on, piece, others) };
    placement.sight = point;
    stay.ghostView.setValid(draft.problem === null, draft.problem === OFF_TOWN);
    stay.ghostView.draw([piece], null, 0);
    if (opened) {
      chip.open(isLinear(type));
      rig.setPlacing(true);
      changed();
    }
    chip.setValid(draft.problem === null);
    invalidate();
  };
  /** Cierra el ajuste sin guardar nada: una pieza nueva desaparece y una ya puesta se queda como estaba. */
  const closeDraft = (): void => {
    if (!draft) return;
    draft = null;
    dropGrip();
    chip.close();
    stay?.ghostView.draw([], null, 0);
    rig.setPlacing(tool !== null);
    changed();
  };
  const confirmDraft = (): void => {
    if (!draft) return;
    const { piece, origin, problem } = draft;
    if (problem) {
      hud.showNotice(problem);
      return;
    }
    closeDraft();
    if (!origin) {
      put(piece);
      return;
    }
    hud.showNotice(null);
    const moved = origin.x !== piece.x || origin.y !== piece.y;
    Object.assign(origin, piece);
    // Girada en su sitio no vuelve a nacer: solo si se ha llevado a otro.
    if (moved) settleDown(origin);
    sound.tap(true);
    changed();
  };
  /** Al pasar a otra cosa, la pieza que ya está en buen sitio se queda; la que no cabe se va. Solo `✕` la quita. */
  const settleDraft = (): void => {
    if (draft?.problem === null) confirmDraft();
    else closeDraft();
  };
  const removeDraft = (): void => {
    if (!draft) return;
    const { origin } = draft;
    closeDraft();
    hud.showNotice(null);
    if (origin) remove(origin);
    else sound.tap(false);
  };
  const dropGrip = (): void => {
    if (!grip) return;
    grip = null;
    rig.hold(false);
    chip.setDragging(false);
  };
  const chip = createDraftChip({ onConfirm: confirmDraft, onTurn: () => rotate(1), onRemove: removeDraft });
  /** Dónde se ve en la ventana un punto de la maqueta. */
  const screenOf = (point: MapPoint): Point => {
    const { left, top, width, height } = canvas.getBoundingClientRect();
    const spot = stay!.world.ground.place(point).project(camera);
    return { x: left + ((spot.x + 1) / 2) * width, y: top + ((1 - spot.y) / 2) * height };
  };
  /** Lo que ocupa una pieza en pantalla, en píxeles desde su centro. */
  const radiusOf = ({ type, x, y }: PlacedPiece): number => {
    const { ground } = stay!.world;
    const { radius, cells } = pieceSpec(type, ground.wide);
    const metres = radius ?? (cells![QUALITY.segments][0] / QUALITY.segments / 2) * ground.sideM;
    const away = camera.position.distanceTo(ground.place({ x, y }));
    const perPixel = (2 * Math.tan(MathUtils.degToRad(camera.fov / 2)) * away) / canvas.clientHeight;
    return ((metres / ground.sideM) * MODEL_SIZE) / perPixel;
  };

  // --- Lo que se ve mientras llueve ---------------------------------------
  const narrator = createNarrator(rig, createMicroLabel(), (spot) => {
    camera.updateMatrixWorld();
    return screenOf(spot);
  });
  /** Parte de la tormenta ya vista en el último fotograma, para los relámpagos. */
  let seen = 0;
  /** Una o dos piezas y el casco; sin piezas, el cauce y el casco. */
  const tellStorm = (): void => {
    if (!stay?.ways) return;
    const { world, ways } = stay;
    const { course, heightAt } = world.route;
    const key = keyPieces(pieces, (piece) => (course ? downstream(course, piece) : -world.ground.metresAt(piece)));
    const stops: Stop[] = key.map((piece) => ({
      spot: { x: piece.x, y: piece.y },
      label: `jokoa.kamera.${piece.type}`,
      span: SPANS.piece,
      // El círculo se ve aplastado, y los árboles sobresalen.
      reach: () => 0.75 * radiusOf(piece) + 22,
    }));
    if (key.length === 0) {
      const spot = course ? upstreamOf(course, ways.centre) : ways.centre;
      stops.push({ spot, label: null, span: SPANS.river, reach: () => 0 });
    }
    stops.push({ spot: ways.centre, label: 'jokoa.kamera.herrigunea', span: SPANS.town, reach: () => TOWN_REACH_PX });
    narrator.begin(stops, key.length, heightAt);
  };

  /** Punto de la maqueta en el centro de la pantalla. */
  const aimAtCentre = (): MapPoint => {
    const rect = canvas.getBoundingClientRect();
    const centre = placement.pointAt(rect.left + rect.width / 2, rect.top + rect.height / 2);
    if (centre) placement.sight = centre;
    return placement.sight;
  };
  /** Gira la pieza elegida, la que está en la mano o, si no se ve ninguna, la última puesta. */
  const rotate = (steps: 1 | -1): void => {
    const on = board();
    if (!on || !canTurn()) return;
    if (draft) {
      const { piece, origin } = draft;
      shapeDraft(piece.type, piece, piece.turn + steps * TURN, origin, true);
      sound.tap(true);
      return;
    }
    const placed = selected ?? (ghost ? null : justPlaced);
    if (!placed) {
      turn += steps * TURN;
      showGhost(ghost ?? aimAtCentre(), draggedType ?? tool);
      return;
    }
    const next = placed.turn + steps * TURN;
    const turned = { ...placed, ...orient(on, placed.type, placed.x, placed.y, next), turn: next };
    const problem = whyInvalid(on, turned, pieces.filter((p) => p !== placed));
    if (problem) {
      hud.showNotice(problem);
      return;
    }
    Object.assign(placed, turned);
    sound.tap(true);
    changed();
  };

  const placement = createPlacement(canvas, camera, () => stay?.world.ground ?? null, {
    isPlacing: () => canPlace() && (tool !== null || draft !== null),
    canTurn,
    onTurn: rotate,
    onHover: (point) => {
      if (point && !draft) placement.sight = point;
      showGhost(point);
    },
    onTouch: (point, finger) => {
      if (!canPlace()) return;
      // Una pieza ya puesta se vuelve a abrir donde está; con la tormenta en marcha, no.
      const holding = tool !== null || draft !== null;
      const others = phase === 'prep' ? pieces.filter((piece) => piece !== draft?.origin) : [];
      const hit = others[reopened(finger, others.map(screenOf), holding)];
      if (hit) {
        settleDraft();
        setTool(null);
        shapeDraft(hit.type, hit, hit.turn, hit, true);
      } else if (!point) {
        return;
      } else if (draft) {
        shapeDraft(draft.piece.type, point, draft.piece.turn, draft.origin);
      } else if (tool && pieces.length >= MAX_PIECES) {
        hud.showNotice('jokoa.oharra.beteta');
      } else if (tool) {
        shapeDraft(tool, point, 0, null);
      }
    },
    onGrab: (finger) => {
      if (!draft || !canPlace()) return false;
      const at = screenOf(draft.piece);
      if (!grabs(finger, at, radiusOf(draft.piece))) return false;
      grip = { x: at.x - finger.x, y: at.y - finger.y };
      rig.hold(true);
      chip.setDragging(true);
      return true;
    },
    onDrag: (finger) => {
      if (!draft || !grip) return;
      const point = placement.pointAt(finger.x + grip.x, finger.y + grip.y);
      if (point) shapeDraft(draft.piece.type, point, draft.piece.turn, draft.origin);
    },
    onDrop: dropGrip,
    onTap: (point) => {
      if (!canPlace()) return;
      const hit =
        phase === 'prep' &&
        point &&
        pieces
          .map((piece) => ({ piece, far: Math.hypot(piece.x - point.x, piece.y - point.y) * stay!.world.ground.sideM }))
          .sort((a, b) => a.far - b.far)
          .find(({ far }) => far < PICK_M)?.piece;
      if (hit) {
        setTool(null);
        select(hit);
      } else if (tool && point) {
        place(tool, point);
      } else {
        select(null);
      }
    },
  });

  addEventListener('keydown', (event) => {
    if (!canPlace() || keyIsTaken(event) || event.ctrlKey || event.metaKey || event.altKey) return;
    const index = Number(event.key) - 1;
    if (Number.isInteger(index) && index >= 0 && index < PIECE_TYPES.length) {
      settleDraft();
      // Quien elige desde la barra o las zonas sigue ahí; los demás pasan a apuntar en la maqueta.
      if (!document.activeElement?.closest('.pieces, #assist')) canvas.focus({ preventScroll: true });
      setTool(PIECE_TYPES[index]);
      // La mira empieza donde se está mirando.
      showGhost(aimAtCentre());
    } else if (event.key.toLowerCase() === 'r') {
      rotate(1);
    } else if (event.key === 'Backspace' || event.key === 'Delete') {
      event.preventDefault();
      if (draft) removeDraft();
      else if (phase === 'prep') remove(selected ?? pieces.at(-1));
    } else if (event.key === 'Escape' && draft) {
      closeDraft();
    } else if (event.key === 'Escape') {
      setTool(null);
      select(null);
    } else if (event.key === 'Enter' && draft) {
      if (document.activeElement !== canvas) return;
      event.preventDefault();
      confirmDraft();
    } else if (event.key === 'Enter' && tool && document.activeElement === canvas) {
      event.preventDefault();
      place(tool, placement.sight);
      showGhost(tool ? placement.sight : null);
    }
  });

  // --- Fases --------------------------------------------------------------
  /** Bajo los edificios no se verían los colores de URA: se hunden mientras entra el mapa. */
  const showBuildings = (): void => {
    const buildings = stay?.buildings;
    const next = 1 - uraCover();
    if (!buildings || risen === next) return;
    risen = next;
    buildings.rise(risen);
    buildings.mesh.visible = risen > 0;
    refreshShadows();
  };
  /** El agua simulada solo se ve con tormenta, y se atenúa bajo el mapa oficial. */
  const showFlood = (official: boolean): void =>
    stay?.world.flood.setOpacity(phase === 'prep' ? 0 : official ? SIMULATED_WATER_UNDER_MAP : 1);
  const hideUra = (): void => {
    uraSteps = 0;
    setUraSteps(0);
    hud.setUra(0);
    showFlood(false);
    invalidate();
  };
  const setStep = (next: PrepStep): void => {
    step = next;
    stepAt = performance.now();
    hud.setStep(next);
    frameStep();
  };
  /** Con el dedo, las piezas se colocan en vista de tablero y la tormenta se ve a ras del valle. */
  const frameStep = (): void => rig.setStance(phase !== 'prep' ? 'storm' : step === 'place' ? 'board' : 'open');
  /** Objetivo de la casilla y retos superados. */
  const showProgress = (): void => {
    if (!stay) return;
    const baseline = simulation.baselineOf(scenario);
    const goal = baseline == null ? null : goalFor(baseline, scenario.epoch, stay.ways?.challenge.home);
    hud.setProgressMarks(stay.marks.won(), goal);
  };
  const setPaused = (value: boolean): void => {
    paused = value;
    hud.setPaused(value);
    stay?.world.flood.setFlowing(phase === 'rain', value);
    simulation.setPaused(value || document.hidden);
    sound.setPaused(value || document.hidden);
  };
  /** Pone al instante en la maqueta el resultado de hoy o el de la partida: el agua, las casas mojadas y el nivel del mar. */
  const showSide = (side: 'today' | 'with'): void => {
    const water = side === 'today' ? today.seenFrom(scenario)?.peak : aftermath?.peak;
    if (!water || !stay) return;
    stay.world.sea?.setEpoch(side === 'today' ? 'gaur' : scenario.epoch, true);
    stay.world.flood.show(water, true);
    stay.buildings?.peek(water.depths);
    invalidate();
  };
  /** Acerca la cámara a un punto en lo que dura el primer Gaur: el primer salto a 2100 ya se ve de cerca y con la cámara quieta. */
  const focusOn = (spot: MapPoint): void => {
    if (!stay) return;
    narrator.handOver();
    focused = rig.startStory(stay.world.route.heightAt, () => {
      focused = false;
      stopBlink();
    });
    rig.showShot({ x: toScene(spot.x), z: toScene(spot.y), span: SPANS.gain, sway: 0 }, SIDE_SECONDS.gaur);
  };
  /** Abre al plano general, si la cámara no la ha movido el jugador. */
  const openView = (): void => {
    if (!focused) return;
    focused = false;
    rig.endStory(true);
  };
  const endBlink = (): void => {
    blink = null;
    hud.showBlink(null);
    for (const type of GESTURES) document.removeEventListener(type, onGesture, true);
  };
  /** Corta el parpadeo en el acto y deja la maqueta en 2100, sin resalte. La cámara se queda donde está. */
  const stopBlink = (): void => {
    if (!blink) return;
    endBlink();
    stay?.world.flood.lightGained(0);
    showSide('with');
  };
  const onGesture = (event: Event): void => {
    // Una tecla que ya venía pulsada de antes no es un gesto nuevo.
    if (!(event instanceof KeyboardEvent && event.repeat)) stopBlink();
  };
  /** Empieza a alternar entre Gaur y 2100. Solo escucha los gestos: siguen su camino hasta la maqueta o el botón. */
  const startBlink = (): void => {
    blink = new Blink();
    for (const type of GESTURES) document.addEventListener(type, onGesture, { capture: true, passive: true });
  };
  const stepBlink = (dt: number): void => {
    const turn = blink?.step(dt);
    if (!turn || !stay) return;
    if (turn === 'end') {
      // Ya se ve 2100: solo queda apagar el resalte y volver a ver el valle entero.
      endBlink();
      openView();
      return;
    }
    showSide(turn === 'gaur' ? 'today' : 'with');
    stay.world.flood.lightGained(turn === 'gaur' ? 0 : SIDE_SECONDS.e2100);
    hud.showBlink(turn);
  };
  /**
   * Cambia lo que se ve al acabar: la partida, la misma tormenta sin piezas o, en 2100, el resultado de hoy. Con `peeking`,
   * mientras se mantiene pulsado, al instante.
   */
  const showWater = (next: View, peeking = false): void => {
    stopBlink();
    if (!stay || !aftermath) return;
    const without = next === 'without';
    const water = without ? simulation.baselinePeak(scenario) : aftermath.peak;
    if (!water || (next === 'today' && !today.seenFrom(scenario))) return;
    const { flood, sea } = stay.world;
    const fromToday = seeing === 'today';
    seeing = next;
    flood.setPieces(without ? [] : pieces);
    stay.view.group.visible = !without;
    if (next !== 'with') stay.surge.hide();
    makeRoom();
    // Al volver de Gaur a 2100 se señala un momento lo que ha ganado el agua.
    flood.lightGained(next === 'with' && fromToday ? GAINED_SECONDS : 0);
    if (next === 'today' || (next === 'with' && fromToday)) {
      showSide(next);
    } else {
      sea?.setEpoch(scenario.epoch, fromToday);
      flood.show(water, true);
      if (peeking) stay.buildings?.peek(water.depths);
      else stay.buildings?.wet(water.depths);
    }
    hud.setView(next);
    refreshShadows();
  };
  /** Lo que las piezas dejan río abajo: el empuje de un muro, del muro a la salida, o el brillo de las que hacen de esponja. */
  const showAftereffect = (won: boolean, peak: Water, without: Water): void => {
    if (!stay?.ways || !outcome) return;
    const { world, ways, surge } = stay;
    const wall = pushingWall(pieces, peak, without, ways.terrain);
    outcome.effect = aftereffectOf({ pieces, pushed: wall !== null, coastal: world.coastal || world.town.isCoastal, won });
    if (aftermath?.blinks) return;
    const start = performance.now();
    if (wall) {
      surge.show(wayOut(peak, wall, world.route.course, ways.terrain.n), peak.depths);
      pulse = { pieces: [wall], start, seconds: SURGE_SECONDS, strength: 1, during: 'result' };
    } else if (outcome.effect === 'belakia') {
      const soft = pieces.filter(({ type }) => type === 'basoa' || type === 'lurzorua');
      pulse = { pieces: soft, start: start + SPONGE.wait * 1000, seconds: SPONGE.seconds, strength: SPONGE.force, during: 'result' };
    }
  };
  /** Cierra la partida cuando ya se conoce también el resultado sin piezas. */
  const compare = (): void => {
    if (!stay?.ways || !outcome || !aftermath?.pending) return;
    const baseline = simulation.baselineOf(scenario);
    if (baseline === undefined) return;
    aftermath.pending = false;
    outcome.baseline = baseline;
    const { percent, report } = outcome;
    const calm = simulation.baselinePeak(scenario);
    const without = calm?.depths;
    if (percent !== null && baseline !== null && pieces.length > 0) {
      const { epoch } = scenario;
      const { home } = stay.ways.challenge;
      const won = isWon(percent, baseline, pieces.length, epoch, home);
      outcome.goal = goalFor(baseline, epoch, home);
      outcome.won = won;
      outcome.verdict = verdictOf(percent, baseline, epoch, home);
      outcome.to2100 = worth2100(scenario, outcome.verdict, percent, baseline);
      if (calm) showAftereffect(won, aftermath.peak, calm);
      if (outcome.verdict && !won && without) {
        const { terrain, riverside } = stay.ways;
        outcome.hint = hintFor({
          epoch,
          pieces: pieces.length,
          forests: pieces.filter(({ type }) => type === 'basoa').length,
          soils: pieces.filter(({ type }) => type === 'lurzorua').length,
          close: outcome.verdict === 'gertu',
          report,
          wallsHurt: wallsHurt(pieces, aftermath.peak.depths, without, terrain),
          byRiver: floodedByRiver(without, terrain.urban, riverside, AFFECTED_DEPTH, RIVER_SHARE),
        });
      }
      outcome.previous = stay.marks.record(scenario, percent, won);
      outcome.finding = discover(
        findingsIn({ scenario, percent, baseline, won, pieces: pieces.length, report, coastal: stay.world.coastal }),
      );
      const { route, ground } = stay.world;
      const along = (point: MapPoint): number => (route.course ? downstream(route.course, point) : -ground.metresAt(point));
      if (without && !aftermath.blinks) stay.buildings?.flashSaved(aftermath.peak.depths, without, along);
    }
    hud.showOutcome(outcome);
    showProgress();
    invalidate();
  };
  const setScenario = (change: Partial<Scenario>): void => {
    const next = { ...scenario, ...change };
    today.followScenario(scenario, next);
    scenario = next;
    hud.setScenario(scenario);
    stay?.world.sea?.setEpoch(scenario.epoch);
    stay?.ways?.falls.setFlow(riverFlow(0), null);
    simulation.prepareBaseline(scenario);
    showProgress();
    invalidate();
  };
  const canRain = (): boolean =>
    stay !== null && simulation.isReady && phase === 'prep' && step === 'place' && performance.now() - stepAt >= SETTLE_MS;
  const start = (): void => {
    if (!stay || !canRain()) return;
    // La tormenta empieza sin el mapa oficial encima; el botón lo vuelve a poner.
    hideUra();
    settleDraft();
    setTool(null);
    select(null);
    phase = 'rain';
    hud.setPhase('rain');
    frameStep();
    setPaused(false);
    setLive(pieces.length < MAX_PIECES);
    hud.setProgress(0);
    lives.clear();
    enliven();
    stay.world.flood.show(noWater(QUALITY.segments), true);
    stay.world.flood.setOpacity(1, true);
    simulation.start(scenario, pieces);
    sound.startStorm(scenario.rain);
    seen = 0;
    rain.setKind(scenario.rain);
    stage.setWeather(scenario.rain);
    tellStorm();
  };
  const replay = (): void => {
    stopBlink();
    openView();
    hideUra();
    stage.setWeather(null);
    narrator.finish();
    phase = 'prep';
    outcome = null;
    aftermath = null;
    stay?.surge.hide();
    stay?.world.flood.lightGained(0);
    // Si se estaba viendo Gaur, el mar vuelve al de la época elegida.
    stay?.world.sea?.setEpoch(scenario.epoch);
    lives.clear();
    piecesDirty = true;
    if (stay) stay.view.group.visible = true;
    makeRoom();
    stay?.buildings?.wet(null);
    refreshShadows();
    simulation.prepareBaseline(scenario);
    stay?.world.flood.setOpacity(0);
    stay?.ways?.falls.setFlow(riverFlow(0), null);
    hud.setPhase('prep');
    frameStep();
    invalidate();
  };

  /** Enseña el mapa oficial hasta un escalón; se carga la primera vez. */
  const showUra = async (steps: number): Promise<void> => {
    const from = stay;
    if (!from) return;
    stopBlink();
    openView();
    const loading = uraSteps === 0;
    uraSteps = steps;
    if (loading) hud.setUra('loading');
    try {
      const areas = await from.ura;
      if (uraSteps !== steps || stay !== from) return; // Se ha cerrado o cambiado mientras cargaba.
      setUraSteps(steps);
      showFlood(true);
      if (phase === 'prep' && step === 'frame') setStep('risk');
      hud.setUra(steps, isBlank(areas, steps));
      invalidate();
    } catch {
      if (uraSteps === 0 || stay !== from) return;
      // Sin mapa oficial no hay paso 2: se sigue con las piezas.
      hideUra();
      if (phase === 'prep' && step !== 'place') setStep('place');
    }
  };

  hud.connect({
    onScenario: setScenario,
    onTool: (type) => {
      settleDraft();
      setTool(tool === type ? null : type);
    },
    onDragStart: (type) => {
      settleDraft();
      setTool(null);
      select(null);
      narrator.cancel();
      hud.setTool(type);
      draggedType = type;
      syncTurning();
    },
    onDragMove: (x, y, back) => showGhost(back ? null : placement.pointAt(x, y), draggedType),
    onDragEnd: (x, y, dropped) => {
      const point = dropped ? placement.pointAt(x, y) : null;
      const type = draggedType;
      const adjust = point && type && touchScreen.matches && canPlace() && pieces.length < MAX_PIECES;
      if (point && type && !adjust) place(type, point);
      draggedType = null;
      turn = 0;
      hud.setTool(null);
      syncTurning();
      showGhost(null);
      // Con el dedo encima no se ve bien dónde cae: se queda para ajustarla.
      if (adjust) shapeDraft(type, point, 0, null);
    },
    onUndo: () => (draft ? closeDraft() : remove(pieces.at(-1))),
    onClear: () => {
      closeDraft();
      pieces = [];
      selected = null;
      justPlaced = null;
      sound.tap(false);
      changed();
    },
    onRemove: () => remove(selected),
    onStart: start,
    onAskRain: () => {
      if (!canRain()) return false;
      // La que no cabe sigue ajustándose por si se vuelve atrás; al empezar la lluvia se va, como siempre.
      if (draft?.problem === null) confirmDraft();
      return true;
    },
    onFast: (fast) => simulation.setSpeed(fast ? 2 : 1),
    onSkip: () => {
      settleDraft();
      setTool(null);
      setLive(false);
      setPaused(false);
      simulation.skip();
      sound.endStorm();
    },
    onTurn: () => rotate(1),
    onZone: (zone) => {
      settleDraft();
      const spot = spots?.[zone];
      const type = tool;
      if (!spot || !type || !place(type, spot)) return;
      hud.sayPlaced(type, zone, spot, pieces.length);
      showGhost(tool ? (spots?.[zone] ?? null) : null);
    },
    onZonePreview: (zone) => showGhost(zone && (spots?.[zone] ?? null)),
    onSound: () => {
      sound.setOn(!sound.isOn());
      hud.setSound(sound.isOn());
    },
    onReplay: replay,
    onHarder: (change) => {
      replay();
      setScenario(change);
    },
    onTo2100: () => {
      // Ni las piezas ni el tipo de lluvia se tocan: solo cambia la época, para comparar hoy con 2100.
      replay();
      setScenario({ epoch: 'e2100' });
      start();
    },
    onPause: () => setPaused(!paused),
    onView: showWater,
    onUra: (steps) => {
      if (steps > 0) {
        void showUra(steps);
        return;
      }
      hideUra();
      if (phase === 'prep' && step === 'risk') setStep('frame');
    },
    onPieces: () => {
      hideUra();
      setStep('place');
    },
  });

  hud.setSound(sound.isOn());

  /** Solo se habla de actuar aguas arriba si el casco lo ha mojado un río grande, no una regata ni un estuario. */
  const byBigRiver = (peak: Uint16Array): boolean => {
    const ways = stay?.ways;
    return ways ? floodedByRiver(peak, ways.board.urban, ways.bigRiver, AFFECTED_DEPTH, 0.5) : false;
  };

  const simulation = new Simulation({
    onFrame: (time, water, soak) => {
      if (phase !== 'rain') return;
      const { depths } = water;
      stay?.world.flood.show(water);
      stay?.ways?.falls.setFlow(riverFlow(time), depths);
      stay?.buildings?.wet(depths, true);
      feel(water, soak);
      // La raíz hace que llueva a gusto desde el principio, no solo en el pico.
      const peak = PEAKS[scenario.epoch][scenario.rain].rain / 240;
      rain.setDensity(Math.min(1, Math.sqrt(rainShape(scenario.rain, time)) * (0.25 + 0.75 * peak)));
      sound.followStorm(time);
      const progress = watched(time);
      hud.setProgress(progress);
      narrator.follow(progress);
      if (strikes(scenario.rain, seen, progress)) stage.flash();
      seen = progress;
    },
    onEvent: (event, index) => {
      if (phase !== 'rain') return;
      hud.showStormEvent(event);
      const piece = index === null ? undefined : pieces[index];
      if (piece) pulse = { pieces: [piece], start: performance.now(), seconds: PULSE_SECONDS, strength: 1, during: 'rain' };
    },
    onDone: (percent, peak, report, soak) => {
      if (phase !== 'rain') return;
      closeDraft();
      setTool(null);
      setLive(false);
      phase = 'result';
      stage.setWeather(null);
      hideUra();
      rain.setDensity(0);
      sound.endStorm();
      // Al acabar se enseña hasta dónde llegó el agua, que es lo que mide la cifra.
      const reference = today.seenFrom(scenario);
      const blinks = reference !== null && !reducedMotion.matches;
      const terrain = stay?.ways?.terrain;
      const gained =
        reference && terrain
          ? gainedCells(reference.peak.depths, peak.depths, connectedSea(terrain.zBase, terrain.sea, terrain.n))
          : null;
      const focus =
        blinks && gained && terrain
          ? gainFocus(gained, terrain.urban, stay?.buildings?.newlyWet(reference.peak.depths, peak.depths) ?? [])
          : null;
      // Quien se había alejado o miraba a otro lado también ve el salto: la cámara va a donde más cambia.
      if (focus) focusOn(focus);
      else narrator.finish();
      stay?.world.flood.morphTo(peak);
      stay?.world.flood.setFlowing(false, false);
      stay?.buildings?.wet(peak.depths);
      feel(peak, soak);
      aftermath = { peak, pending: true, blinks };
      seeing = 'with';
      if (gained) stay?.world.flood.setGained(gained);
      today.keep(scenario, pieces, { peak, percent });
      outcome = {
        percent,
        baseline: undefined,
        pieces: pieces.length,
        report,
        goal: null,
        upstream: scenario.rain === 'euriJasa' && byBigRiver(peak.depths),
        won: false,
        verdict: null,
        hint: null,
        previous: null,
        finding: null,
        effect: null,
        to2100: false,
        today: reference && { percent: reference.percent },
        resource: resourceFor({ town: stay!.world.town, epoch: scenario.epoch, pieces }),
      };
      hud.setView('with');
      hud.showOutcome(outcome);
      hud.setPhase('result');
      if (blinks) startBlink();
      compare();
      invalidate();
    },
    onBaseline: () => {
      showProgress();
      compare();
    },
    onError: () => {
      sound.endStorm();
      replay();
      hud.showNotice('jokoa.oharra.motorra');
    },
  });

  /** Deja la partida como al llegar: sin piezas, escenario inicial y paso 1. */
  const reset = (): void => {
    stopBlink();
    openView();
    closeDraft();
    setTool(null);
    setLive(false);
    paused = false;
    pieces = [];
    selected = justPlaced = null;
    pulse = null;
    lives.clear();
    outcome = null;
    aftermath = null;
    today.forget();
    uraSteps = 0;
    risen = -1;
    phase = 'prep';
    scenario = FIRST_SCENARIO;
    narrator.cancel();
    stage.setWeather(null);
    rain.setDensity(0);
    sound.endStorm();
  };

  const enterTown = async (world: World, data: TownData): Promise<void> => {
    reset();
    suspended = false;
    const view = new PieceView(world.ground, world.terrain, false);
    const ghostView = new PieceView(world.ground, world.terrain, true);
    const surge = createSurge(world.ground);
    world.root.add(view.group, ghostView.group, surge.mesh);
    const here: Stay = {
      world,
      data,
      view,
      ghostView,
      marks: new Marks(world.town.id),
      // Si la huella urbana se retrasa más que las máscaras, el mapa oficial no la espera.
      ura: loadUra(data.frame, Promise.race([data.footprint, data.masks.then(() => null)]), data.signal),
      ways: null,
      buildings: null,
      surge,
    };
    stay = here;
    hud.setCoastal(world.coastal);
    hud.setOfficialMap(true);
    hud.setUra(0);
    changed();
    setScenario(FIRST_SCENARIO);
    hud.setStart(false);
    hud.setPhase('prep');
    setStep('frame');

    // El mapa oficial se deja preparado; si no llega, sus botones desaparecen y el juego sigue.
    here.ura.catch(() => {
      if (stay !== here) return;
      hud.setOfficialMap(false);
      hud.warnIncomplete();
    });
    void data.incomplete.then(() => {
      if (stay === here) hud.warnIncomplete();
    });
    const masks = await data.masks;
    if (stay !== here) return;
    const ways = world.addWaterways(masks);
    here.ways = ways;
    if (touchScreen.matches) setBed(damBed(ways.board), ways.board.n);
    findSpots();
    ways.falls.setFlow(riverFlow(0), null);
    simulation.initTown(ways.terrain);
    simulation.prepareBaseline(scenario);
    hud.setStart(true);
    hud.showTownCard(ways.challenge);
    refreshShadows();
    const town = await data.footprint;
    if (!town || stay !== here) return;
    here.buildings = createBuildings(world.ground, town, ways.river);
    world.root.add(here.buildings.mesh);
    makeRoom();
    showBuildings();
    refreshShadows();
  };

  document.addEventListener('visibilitychange', () => {
    simulation.setPaused(paused || document.hidden);
    sound.setPaused(paused || document.hidden);
  });

  return {
    isRaining: () => phase === 'rain',
    isNarrating: () => narrator.isOn() || blink !== null,
    enterTown,
    leaveTown: () => {
      simulation.leaveTown();
      reset();
      stay = null;
    },
    suspend: () => {
      stopBlink();
      openView();
      closeDraft();
      setTool(null);
      select(null);
      hideUra();
      suspended = true;
      hud.setPhase('loading');
    },
    resume: () => {
      suspended = false;
      hud.setPhase(phase);
    },
    restart: () => {
      if (!stay || suspended || phase === 'rain') return;
      closeDraft();
      setTool(null);
      pieces = [];
      selected = justPlaced = null;
      replay();
      setStep('frame');
      changed();
    },
    update: (dt, now) => {
      if (!stay) return false;
      const { world, view, buildings, surge } = stay;
      let busy = phase === 'rain' || blink !== null;
      showBuildings();
      stepBlink(dt);
      if (canPlace() && (tool || draft) && !hud.isDialogOpen()) {
        const point = placement.stepSight(dt);
        if (point) {
          if (draft) shapeDraft(draft.piece.type, point, draft.piece.turn, draft.origin);
          else showGhost(point);
          busy = true;
        }
      }
      if (draft) {
        camera.updateMatrixWorld();
        chip.follow(screenOf(draft.piece), radiusOf(draft.piece));
      }
      narrator.update(dt);
      // Con la tormenta parada, las piezas también se quedan como están.
      const living = !paused && stepLives(dt);
      if (living && !pulse && !piecesDirty) {
        view.draw(pieces, null, now, undefined, lifeOf);
        busy = true;
      }
      if (pulse) {
        const age = (now - pulse.start) / 1000 / pulse.seconds;
        // Dos latidos suaves; al acabar, un dibujo normal lo deja todo como estaba.
        const force = reducedMotion.matches ? 0.6 : Math.sin(2 * Math.PI * Math.max(0, age)) ** 2;
        if (age < 1 && phase === pulse.during) {
          view.draw(pieces, null, now, { pieces: pulse.pieces, force: force * pulse.strength }, lifeOf);
        } else {
          view.draw(pieces, null, now, undefined, lifeOf);
          pulse = null;
        }
        busy = true;
      }
      if (piecesDirty) {
        // La que se está ajustando se ve solo una vez, donde está ahora.
        piecesDirty = view.draw(pieces.filter((piece) => piece !== draft?.origin), selected, now, undefined, lifeOf);
        refreshShadows();
        busy = true;
      }
      if (phase === 'rain' && !paused) rain.update(dt);
      if (buildings) busy = buildings.update(dt) || busy;
      busy = surge.update(dt) || busy;
      busy = world.flow?.fade(phase === 'prep', dt) || busy;
      busy = world.sea?.update(dt) || busy;
      return world.flood.update(dt) || busy;
    },
  };
}
