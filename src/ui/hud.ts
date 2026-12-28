import type { StormEvent, StormReport } from '../sim/chronicle';
import { ALL_CELLS, cellKey, type Finding } from '../game/progress';
import type { Side } from '../game/blink';
import { isWorse, pointsBetween, tenth, type Challenge, type Verdict } from '../game/challenge';
import type { Aftereffect } from '../game/downstream';
import { feedbackFor } from '../game/feedback';
import type { Hint } from '../game/hint';
import type { ResourceId } from '../game/learnMore';
import type { Whereabouts, Zone, ZoneSpots } from '../game/zones';
import { compactView, touchScreen } from '../config/app';
import type { Epoch, PieceType, Rain, Scenario } from '../sim/config';
import type { Town } from '../town/frame';
import { createDialog, learnContent, sourcesContent } from './dialog';
import { dockChoices } from './dock';
import { covering } from './titleScreen';
import { connectHold, createHoldView } from './holdView';
import { announce } from './live';
import { makeMovable } from './movable';
import { createRainSheet } from './rainSheet';
import { shareTown } from './share';
import type { Tour } from './tour';
import { createYearPill } from './yearPill';
import {
  articles,
  currentLang,
  decimal,
  fill,
  floodText,
  onLangChange,
  percentText,
  pointsText,
  riverName,
  setLang,
  setText,
  t,
  townName,
  translatePage,
  type Lang,
} from './i18n';

function byId<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Falta el elemento #${id}`);
  return element as T;
}

const press = (button: Element, on: boolean): void => button.setAttribute('aria-pressed', String(on));

export type Phase = 'loading' | 'prep' | 'rain' | 'result';
/** Pasos antes de la lluvia: encuadre y escenario, riesgos de URA, y piezas. */
export type PrepStep = 'frame' | 'risk' | 'place';
/** Lo que enseña la maqueta al acabar: la partida, la misma tormenta sin piezas o, si se compara con 2100, el resultado de hoy. */
export type View = 'with' | 'without' | 'today';

export interface Outcome {
  /** Porcentaje afectado; null si falta la capa del casco. */
  percent: number | null;
  /** Lo mismo sin piezas; undefined mientras se calcula. */
  baseline: number | null | undefined;
  pieces: number;
  report: StormReport;
  /** Objetivo de la casilla; null si no se puede calcular o se ha jugado sin piezas. */
  goal: number | null;
  /** Río o ciudad grande con Euri-jasa: se recuerda lo que se decide aguas arriba. */
  upstream: boolean;
  won: boolean;
  /** Null sin piezas, sin porcentaje o si no había nada que reducir. */
  verdict: Verdict | null;
  /** Qué probar en la siguiente partida, si no se ha llegado al objetivo. */
  hint: Hint | null;
  /** Mejor marca anterior de la casilla. */
  previous: number | null;
  finding: Finding | null;
  /** Lo que las piezas dejan río abajo. */
  effect: Aftereffect | null;
  /** Se ofrece probar las mismas piezas en 2100. */
  to2100: boolean;
  /** En 2100, el resultado de Gaur con las mismas piezas y la misma lluvia; null si no hay con qué comparar. */
  today: { percent: number | null } | null;
  /** Recurso de «Gehiago jakin» ligado a la partida. */
  resource: ResourceId;
}

export interface HudHandlers {
  onScenario: (change: Partial<Scenario>) => void;
  onTool: (type: PieceType) => void;
  /** Empieza a arrastrar una pieza desde la barra. */
  onDragStart: (type: PieceType) => void;
  /** `back`: el dedo ha vuelto a la barra, y soltarla ahí no la pone. */
  onDragMove: (x: number, y: number, back: boolean) => void;
  onDragEnd: (x: number, y: number, dropped: boolean) => void;
  onUndo: () => void;
  onClear: () => void;
  onRemove: () => void;
  onStart: () => void;
  /** En el móvil, antes de elegir año y lluvia: deja puesta la pieza que se ajustaba. False si aún no se puede hacer llover. */
  onAskRain: () => boolean;
  onFast: (fast: boolean) => void;
  onSkip: () => void;
  onReplay: () => void;
  /** Vuelve a las piezas, en la misma localidad, con otra época o lluvia. */
  onHarder: (change: Partial<Scenario>) => void;
  /** Las mismas piezas y la misma lluvia en 2100, y a llover. */
  onTo2100: () => void;
  onPause: () => void;
  /** `peeking`: mientras se mantiene pulsado «sin piezas»; tiene que verse al instante. */
  onView: (view: View, peeking?: boolean) => void;
  /** Pide el mapa oficial hasta un escalón, de 1 a 3; 0 lo cierra. */
  onUra: (steps: number) => void;
  /** Termina la entrada guiada y pasa a colocar piezas. */
  onPieces: () => void;
  onTurn: () => void;
  onSound: () => void;
  /** Colocación asistida: pone la pieza elegida en una zona, o la enseña antes de ponerla. */
  onZone: (zone: Zone) => void;
  onZonePreview: (zone: Zone | null) => void;
}

export interface Hud {
  /** También cuenta la portada. */
  isDialogOpen: () => boolean;
  connect: (handlers: HudHandlers) => void;
  /** Localidad activa, o la que se está cargando. */
  setTown: (town: Town, loading: boolean) => void;
  /** En la costa, 2050 y 2100 hablan también del mar; en el interior, solo de la lluvia. */
  setCoastal: (coastal: boolean) => void;
  /** Enseña el reto de la localidad hasta que se toque algo; null lo quita. */
  showTownCard: (card: Challenge | null) => void;
  /** Sin mapa oficial desaparecen sus botones y el paso 2. */
  setOfficialMap: (available: boolean) => void;
  setPhase: (phase: Phase) => void;
  setStep: (step: PrepStep) => void;
  setScenario: (scenario: Scenario) => void;
  setTool: (type: PieceType | null) => void;
  setCount: (count: number, limit: number) => void;
  /** Dónde iría la pieza elegida en cada zona; null sin pieza en la mano. */
  setZones: (spots: ZoneSpots | null) => void;
  /** Lee qué pieza se ha puesto con la colocación asistida, dónde y cuántas van. */
  sayPlaced: (type: PieceType, zone: Zone, where: Whereabouts, count: number) => void;
  /** Casillas superadas y objetivo de la actual (null si aún se calcula). */
  setProgressMarks: (won: Set<string>, goal: number | null) => void;
  /** Ofrece la última pieza durante la lluvia. */
  setLive: (live: boolean) => void;
  setPaused: (paused: boolean) => void;
  setView: (view: View) => void;
  setRemovable: (removable: boolean) => void;
  /** Muestra el botón de giro. */
  setTurnable: (turnable: boolean) => void;
  setSound: (on: boolean) => void;
  setStart: (enabled: boolean) => void;
  setProgress: (fraction: number) => void;
  /** Crónica: una línea que aparece arriba unos segundos. */
  showStormEvent: (event: StormEvent) => void;
  /** Qué época enseña la maqueta mientras parpadea, en la etiqueta grande y en el selector de la tarjeta; null lo acaba. */
  showBlink: (side: Side | null) => void;
  showOutcome: (outcome: Outcome) => void;
  /** Escalón visible del mapa oficial, de 1 a 3; 0 si está cerrado. `blank`: en ese escalón no hay zonas inundables. */
  setUra: (state: number | 'loading', blank?: boolean) => void;
  /** Falta alguna capa cartográfica: aviso breve, en cuanto no lo tape la portada ni una ventana. */
  warnIncomplete: () => void;
  /** Aviso breve; null lo quita. */
  showNotice: (key: string | null) => void;
  /** Error que impide mostrar una maqueta. Con `retry` se puede reintentar; con `dismiss`, seguir en la anterior. */
  showFatal: (key: string, retry?: () => void, dismiss?: () => void) => void;
  hideFatal: () => void;
}

/** Lo que se ve cada aviso de la crónica, con el fundido incluido. */
const TOAST_MS = 6000;

/** Icono de cada aviso: el de la pieza que lo provoca; el mar tiene el suyo. */
const EVENT_PIECE: Record<StormEvent, PieceType | null> = {
  presa: 'presa',
  basoa: 'basoa',
  lurzoruaXurgatzen: 'lurzorua',
  lurzoruaBeteta: 'lurzorua',
  horma: 'horma',
  itsasoa: null,
};
const SEA_ICON =
  '<svg viewBox="0 0 32 32"><path d="M3 12c4-4 6 4 10 0s6 4 10 0c2-2 4-2 6 0M3 21c4-4 6 4 10 0s6 4 10 0c2-2 4-2 6 0" fill="none" stroke="#1F6F93" stroke-width="3" stroke-linecap="round" /></svg>';

/** Escalones del explorador de riesgo, en el orden de sus botones. */
const URA_YEARS = ['10', '100', '500'] as const;

/** Píxeles que hay que mover un icono para que cuente como arrastre. */
const DRAG_PX = 10;

/** `tour`: la primera partida guiada, que se entera por aquí de cada paso del juego. */
export function createHud(tour: Tour): Hud {
  // Antes de buscar nada: el selector de año y lluvia puede cambiar de sitio.
  const rainSheet = createRainSheet(dockChoices());
  const app = byId('app');
  const loading = byId('loading');
  const notice = byId('notice');
  const undo = byId<HTMLButtonElement>('undo');
  const clear = byId<HTMLButtonElement>('clear');
  const fast = byId<HTMLButtonElement>('fast');
  const progress = byId('progress');
  const uraButton = byId<HTMLButtonElement>('ura');
  const uraTop = byId<HTMLButtonElement>('ura-top');
  const explorer = byId('explorer');
  const stepButtons = [...explorer.querySelectorAll<HTMLButtonElement>('[data-ura]')];
  const guided = byId('guided');
  const guidedButtons = [...guided.querySelectorAll<HTMLButtonElement>('[data-ura]')];
  const guidedNext = byId<HTMLButtonElement>('guided-next');
  const seeRisk = byId<HTMLButtonElement>('see-risk');
  /** En pantallas pequeñas la tarjeta final estorbaría al explorar el mapa: se pliega. */
  const smallScreen = matchMedia('(max-width: 899px), (max-height: 500px)');
  const fold = byId<HTMLButtonElement>('fold');
  // Durante la lluvia se ofrecen los mismos iconos, para la última pieza.
  for (const button of document.querySelectorAll('[data-piece]')) {
    byId('last-pieces').append(button.cloneNode(true));
  }
  const pieceButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-piece]')];
  const harderButtons = document.querySelectorAll<HTMLButtonElement>('[data-harder]');
  const viewButtons = document.querySelectorAll<HTMLButtonElement>('[data-view]');
  const dots = new Map(
    ALL_CELLS.map((cell) => {
      const dot = document.createElement('i');
      byId('dots').append(dot);
      return [cellKey(cell), dot] as const;
    }),
  );
  const epochButtons = document.querySelectorAll<HTMLButtonElement>('[data-epoch]');
  const rainButtons = document.querySelectorAll<HTMLButtonElement>('[data-rain]');
  const assist = byId('assist');
  const zoneButtons = [...assist.querySelectorAll<HTMLButtonElement>('[data-zone]')];
  /** En el móvil la frase de la pieza se aparta al tocar la maqueta y vuelve al elegir otra. */
  const guide = byId('guide');
  byId('maketa').addEventListener('pointerdown', () => guide.classList.add('read'));
  const langButtons = document.querySelectorAll<HTMLButtonElement>('[data-lang]');

  const dialogs = [
    createDialog(
      byId<HTMLDialogElement>('sources'),
      byId('sources-body'),
      [byId<HTMLButtonElement>('info'), byId<HTMLButtonElement>('title-credits')],
      byId<HTMLButtonElement>('sources-close'),
      sourcesContent,
    ),
    createDialog(
      byId<HTMLDialogElement>('learn'),
      byId('learn-body'),
      [byId<HTMLButtonElement>('more'), byId<HTMLButtonElement>('title-learn')],
      byId<HTMLButtonElement>('learn-close'),
      learnContent,
    ),
  ];

  let scenario: Scenario = { epoch: 'gaur', rain: 'zirimiriLuzea' };
  let town: Town | null = null;
  let coastal = true;
  let zones: ZoneSpots | null = null;
  let placed = 0;
  let outcome: Outcome | null = null;
  let heldPiece: PieceType | null = null;
  /** La pista inicial solo hace falta hasta la primera pieza. */
  let learnt = false;
  let won = new Set<string>();
  let goal: number | null = null;
  let view: View = 'with';
  /** Lo que se ve en pleno parpadeo; manda sobre `view` al marcar el selector. */
  let blinking: Side | null = null;
  const yearPill = createYearPill();
  const markView = (): void => {
    const seen = blinking === null ? view : blinking === 'gaur' ? 'today' : 'with';
    for (const button of viewButtons) press(button, button.dataset.view === seen);
  };
  let uraSteps = 0;
  /** El escalón que se ve no tiene zonas inundables oficiales en esta maqueta. */
  let uraBlank = false;
  let foldedForUra = false;

  const inRiskStep = (): boolean => app.dataset.phase === 'prep' && app.dataset.step === 'risk';
  /** Paso 2 de la entrada: el nivel activo y su leyenda. */
  const renderGuided = (): void => {
    const shown = Math.max(1, uraSteps);
    guidedButtons.forEach((button, k) => press(button, k + 1 === shown));
    setText(byId('guided-line'), `uraGeruza.azalpena.t${URA_YEARS[shown - 1]}`);
  };
  const renderExplorer = (): void => {
    // En el paso 2 los niveles van en la barra de abajo.
    const open = uraSteps > 0 && !inRiskStep();
    app.classList.toggle('exploring', open);
    explorer.hidden = !open;
    for (const id of ['guided-blank', 'explorer-blank']) byId(id).hidden = !uraBlank;
    renderGuided();
    press(uraTop, uraSteps > 0);
    press(uraButton, uraSteps > 0);
    stepButtons.forEach((button, k) => press(button, k + 1 === uraSteps));
    if (uraSteps > 0) setText(byId('explorer-line'), `uraGeruza.azalpena.t${URA_YEARS[uraSteps - 1]}`);
    setText(byId('explorer-close'), app.dataset.phase === 'prep' ? 'uraGeruza.piezakJarri' : 'itxi');
  };

  const whereText = ({ bearing, metres }: Whereabouts): string =>
    metres === 0
      ? t('jokoa.lagundua.erdian')
      : fill('jokoa.lagundua.non', { norabidea: t(`jokoa.lagundua.norabideak.${bearing}`), m: String(metres) });
  /** Zonas de la colocación asistida, con el sitio que le toca a la pieza elegida en cada una. */
  const renderZones = (): void => {
    byId('assist-title').textContent =
      heldPiece && zones ? fill('jokoa.lagundua.izenburua', { pieza: t(`jokoa.${heldPiece}`) }) : t('jokoa.lagundua.aukeratu');
    for (const button of zoneButtons) {
      const spot = zones?.[button.dataset.zone as Zone];
      // Sigue siendo enfocable: así se oye también por qué no se puede.
      button.setAttribute('aria-disabled', String(!spot));
      button.querySelector('small')!.textContent = spot ? whereText(spot) : zones ? t('jokoa.lagundua.ezin') : '';
    }
  };

  /** Una sola frase sobre la barra: qué hace la pieza elegida y dónde ponerla. */
  const renderGuide = (): void => {
    // En pantallas táctiles, lo mismo en pocas palabras y dentro de la bandeja.
    const line = `jokoa.erretilua.${heldPiece ?? (placed > 0 ? 'ukitu' : 'hasiera')}`;
    if (byId('tray-line').dataset.i18n !== line) setText(byId('tray-line'), line);
    const resting = app.dataset.phase === 'prep' && byId('remove').hidden;
    let key = heldPiece && `jokoa.gida.${heldPiece}`;
    if (!key && resting && !learnt) key = 'jokoa.gida.hasiera';
    if ((guide.dataset.i18n ?? null) === key) return;
    guide.classList.remove('read');
    setText(guide, key);
  };

  /** Nombre y río en la pastilla, y qué maqueta es para quien usa lector de pantalla. */
  const renderTown = (): void => {
    if (!town) return;
    const shown = [townName(town), riverName(town)].filter(Boolean).join(' · ');
    // El río va aparte: en el móvil la pastilla enseña solo el nombre.
    const river = document.createElement('span');
    river.className = 'river';
    river.textContent = shown.slice(townName(town).length);
    byId('town-name').replaceChildren(townName(town), river);
    byId('town-pill').setAttribute('aria-label', fill('herria.aldatu', { herria: shown }));
    byId('maketa').setAttribute('aria-label', fill('maketa.deskribapena', { herria: townName(town) }));
    loading.textContent = fill('herria.kargatzen', { herria: townName(town) });
  };

  const renderScenario = (): void => {
    const { epoch } = scenario;
    byId('climate').hidden = epoch === 'gaur';
    const change = epoch === 'gaur' ? '' : t(`jokoa.klima.${coastal ? 'kostaldea' : 'barnealdea'}.${epoch}`);
    byId('climate-change').textContent = change;
    // En el móvil, lo mismo en una línea dentro de la cápsula de la lluvia.
    byId('rain-note').textContent = change && fill('jokoa.klima.laburra', { n: change[0].toLowerCase() + change.slice(1) });
    for (const [key, dot] of dots) {
      dot.className = [won.has(key) ? 'won' : '', key === cellKey(scenario) ? 'here' : ''].join(' ').trim();
    }
    byId('won').textContent = fill('jokoa.erronka.laburra', { n: String(won.size) });
    byId('won-text').textContent = fill('jokoa.erronka.gaindituak', { n: String(won.size) });
    byId('goal').textContent = goal === null ? '' : fill('jokoa.erronka.helburua', { n: floodText(goal) });
    for (const button of epochButtons) press(button, button.dataset.epoch === scenario.epoch);
    for (const button of rainButtons) press(button, button.dataset.rain === scenario.rain);
  };

  /** Marca, siguientes retos y conmutador con / sin piezas. */
  const renderExtras = (result: Outcome): void => {
    const { previous: best, percent: mine } = result;
    let challenge = '';
    if (mine !== null && result.goal !== null) {
      // Con veredicto ya está dicho arriba si el reto se ha superado.
      if (result.won && result.verdict === null) challenge = t('jokoa.erronka.gaindituta');
      if (best !== null && tenth(mine) < tenth(best)) {
        challenge += ` ${fill('jokoa.erronka.marka', { a: floodText(best), b: floodText(mine) })}`;
      } else if (best !== null) {
        challenge += ` ${fill('jokoa.erronka.onena', { a: floodText(best) })}`;
      }
    }
    byId('challenge').hidden = challenge === '';
    byId('challenge').textContent = challenge.trim();
    byId('challenge').classList.toggle('won', result.won);
    // Con el mapa oficial a la vista no se enseña ninguna cifra del juego: las piezas no lo cambian.
    const official = uraSteps > 0;
    byId('views').hidden = official || result.pieces === 0;
    byId('views').classList.toggle('three', result.today !== null);
    const before = result.today?.percent ?? null;
    byId('today-line').hidden = official || mine === null || before === null;
    byId('today-line').textContent = before === null ? '' : fill('jokoa.emaitza.gaurZen', { n: decimal(before) });
    byId('scale-note').hidden = official || mine === null;
    // Tras ganar hoy o con lluvia más suave, se propone el mismo pueblo algo más difícil.
    const next = { e2050: scenario.epoch === 'gaur', euriJasa: scenario.rain !== 'euriJasa' };
    for (const button of harderButtons) button.hidden = !result.won || !next[button.dataset.harder as keyof typeof next];
    byId('to-2100').hidden = official || !result.to2100;
    byId('harder').hidden = !(result.won && (next.e2050 || next.euriJasa));
    for (const button of viewButtons) {
      const which = button.dataset.view as View;
      if (which === 'without') button.disabled = result.baseline === undefined;
      if (which === 'today') button.hidden = result.today === null;
      // Comparando épocas, la partida se llama por la suya.
      if (which === 'with') setText(button.querySelector('span')!, result.today ? 'jokoa.e2100' : 'jokoa.emaitza.piezekin');
      // Con la tarjeta plegada, cada botón lleva su cifra: se comparan sin desplegarla.
      const part = { with: result.percent, without: result.baseline, today: before }[which];
      button.querySelector('.part')!.textContent = part == null ? '' : floodText(part);
    }
    markView();
  };

  /** Una sola lectura o vídeo, ligado a lo que acaba de pasar; los demás, en «Ikusi guztiak». */
  const renderHook = ({ resource }: Outcome): void => {
    const { url, galdera, iturria } = articles().estekak.find(({ id }) => id === resource)!;
    byId<HTMLAnchorElement>('hook').href = url;
    byId('hook-question').textContent = galdera;
    byId('hook-source').textContent = iturria;
  };

  /** Qué parte del pueblo se ve inundada ahora en la maqueta; vacío sin mapa urbano. */
  const floodedText = (): string => {
    if (!outcome || outcome.percent === null) return '';
    const seen = { with: null, without: outcome.baseline, today: outcome.today?.percent }[view] ?? outcome.percent;
    return tenth(seen) === 0 ? t('jokoa.emaitza.lehor') : fill('jokoa.emaitza.uretan', { n: floodText(seen) });
  };

  const renderOutcome = (): void => {
    if (!outcome) return;
    byId('figures').hidden = uraSteps > 0;
    const { percent: mine, baseline, pieces, verdict, goal: target } = outcome;
    const headline = byId('headline');
    const other = baseline ?? null;
    const worse = mine !== null && other !== null && isWorse(mine, other);
    const comparison = byId('comparison');
    const said = feedbackFor({ ...outcome, noFigure: mine === null, worse });
    const feedback = byId('feedback');
    feedback.hidden = said === null;
    feedback.textContent = said ? fill(said.key, said.values ?? {}) : '';
    feedback.dataset.kind = said?.kind ?? '';
    feedback.dataset.effect = outcome.effect ?? '';
    renderExtras(outcome);
    renderHook(outcome);

    comparison.className = 'comparison';
    byId('result').dataset.verdict = verdict ?? '';
    byId('badge').hidden = byId('again').hidden = verdict === null;
    byId('score').hidden = verdict === null || uraSteps > 0;
    if (mine === null) {
      headline.textContent = t('jokoa.emaitza.amaitu');
      comparison.textContent = t('jokoa.emaitza.maskararikGabe');
      return;
    }
    // El titular dice siempre lo que se está viendo en la maqueta.
    const flooded = floodedText();
    headline.textContent = verdict ? t(`jokoa.emaitza.epaia.${verdict}`) : uraSteps > 0 ? t('jokoa.emaitza.amaitu') : flooded;
    if (verdict && other && target !== null) {
      byId('score-from').textContent = floodText(other);
      byId('score-to').textContent = floodText(mine);
      byId('score-cut').textContent = pointsText(pointsBetween(other, mine));
      const advice = worse ? 'okerrago' : verdict;
      comparison.textContent = fill(`jokoa.emaitza.epaia.azalpena.${advice}`, { n: floodText(target) });
    } else if (pieces === 0) {
      comparison.textContent = t('jokoa.emaitza.probatu');
    } else if (other === null) {
      comparison.textContent = t('jokoa.emaitza.kalkulatzen');
    } else {
      const effect = worse ? 'okerrago' : 'berdin';
      comparison.classList.add(effect);
      comparison.textContent = fill(`jokoa.emaitza.${effect}`, { n: floodText(other) });
    }
  };

  const renderAll = (): void => {
    for (const dialog of dialogs) dialog.render();
    for (const button of langButtons) press(button, button.dataset.lang === currentLang());
    renderTown();
    renderScenario();
    renderOutcome();
    renderGuided();
    renderZones();
    // Lo último que se leyó estaba en el otro idioma.
    byId('live').textContent = '';
  };
  onLangChange(renderAll);
  for (const button of langButtons) {
    button.addEventListener('click', () => {
      setLang(button.dataset.lang as Lang);
      // En el móvil solo se ve el botón del otro idioma: el foco pasa a él.
      if (button.offsetParent === null) {
        button.parentElement!.querySelector<HTMLButtonElement>("[aria-pressed='false']")?.focus({ preventScroll: true });
      }
    });
  }
  renderGuide();
  translatePage();
  renderAll();

  let onRetry: (() => void) | undefined;
  let onDismiss: (() => void) | undefined;
  const hideFatal = (): void => {
    byId('fatal').hidden = true;
  };
  byId('retry').addEventListener('click', () => {
    hideFatal();
    onRetry?.();
  });
  byId('dismiss').addEventListener('click', () => {
    hideFatal();
    onDismiss?.();
  });

  const result = byId('result');
  const movable = makeMovable(result, byId('result-head'), byId<HTMLButtonElement>('grip'));
  const setFold = (open: boolean): void => {
    // Plegada es una barrita con «con / sin piezas», para comparar mientras se ve toda la maqueta.
    byId('result-body').hidden = byId('result-actions').hidden = !open;
    result.classList.toggle('folded', !open);
    fold.setAttribute('aria-expanded', String(open));
    if (!open) movable.dock();
  };

  const shareText = byId('share-text');
  let shareTimer = 0;
  const resetShare = (): void => {
    clearTimeout(shareTimer);
    byId('share').classList.remove('told');
    setText(shareText, 'jokoa.partekatu.botoia');
  };
  byId('share').addEventListener('click', async () => {
    if (!town) return;
    const how = await shareTown(town, `${t('titulo')} · ${t('azpititulua')}`);
    resetShare();
    if (how === 'shared') return;
    const key = `jokoa.partekatu.${how === 'copied' ? 'kopiatuta' : 'ezin'}`;
    setText(shareText, key);
    byId('share').classList.add('told');
    announce(t(key));
    shareTimer = window.setTimeout(resetShare, 3000);
  });
  fold.addEventListener('click', () => {
    foldedForUra = false;
    setFold(byId('result-body').hidden !== false);
  });

  const townCard = byId('town-card');
  /** Lo que se va a enseñar en cuanto no haya ninguna ventana abierta. */
  let nextCard: Challenge | null = null;
  const cardLines = (): void => {
    if (!nextCard) return;
    byId('town-card-name').textContent = town ? townName(town) : '';
    byId('town-card-goal').textContent = fill('jokoa.fitxa.helburua', { n: percentText(Math.round(nextCard.cut * 100)) });
    setText(byId('town-card-why'), `jokoa.fitxa.zergatik.${nextCard.reason}`);
  };
  onLangChange(cardLines);
  const LEAVE = ['pointerdown', 'wheel', 'keydown'] as const;
  const hideCard = (event?: Event): void => {
    // Tab solo mueve el foco: así se puede llegar al botón de cerrar.
    if (event instanceof KeyboardEvent && (event.key === 'Tab' || event.key === 'Shift' || event.repeat)) return;
    nextCard = null;
    townCard.hidden = true;
    for (const type of LEAVE) document.removeEventListener(type, hideCard, true);
  };
  const showCard = (): void => {
    if (!nextCard) return;
    // Con la guía a la vista sobra: diría otra cosa a la vez.
    if (tour.isActive()) {
      nextCard = null;
      return;
    }
    // Nunca encima de la portada ni de otra ventana: espera a que se cierre.
    const open = covering();
    if (open) {
      open.addEventListener('close', showCard, { once: true });
      return;
    }
    townCard.hidden = false;
    cardLines();
    announce(byId('town-card-goal').textContent, byId('town-card-why').textContent);
    // Solo escucha: el gesto sigue su camino hasta la maqueta o el botón.
    for (const type of LEAVE) document.addEventListener(type, hideCard, { capture: true, passive: true });
  };
  byId('town-card-close').addEventListener('click', () => hideCard());

  const toast = byId('toast');
  let toastTimer = 0;
  const hideToast = (): void => {
    clearTimeout(toastTimer);
    toast.classList.remove('show');
  };

  /** Aviso de arriba, con el icono de una pieza o, sin ella, el del agua. */
  const showToast = (key: string, piece: PieceType | null): void => {
    hideToast();
    const icon = piece && document.querySelector(`.bar [data-piece='${piece}'] svg`);
    if (icon) byId('toast-icon').replaceChildren(icon.cloneNode(true));
    else byId('toast-icon').innerHTML = SEA_ICON;
    setText(byId('toast-text'), key);
    toast.classList.add('show');
  };

  let noticeTimer = 0;
  const clearNotice = (): void => {
    clearTimeout(noticeTimer);
    setText(notice, null);
  };

  const showNotice = (key: string | null): void => {
    clearNotice();
    if (key === null) return;
    setText(notice, key);
    announce(t(key));
    noticeTimer = window.setTimeout(clearNotice, 4500);
  };

  /** Queda por avisar de que falta alguna capa de la localidad que se ve. */
  let incomplete = false;
  const warnIncomplete = (): void => {
    if (!incomplete) return;
    const open = covering();
    if (open) {
      open.addEventListener('close', warnIncomplete, { once: true });
      return;
    }
    incomplete = false;
    showNotice('maketa.osatugabea');
  };

  /** Clic elige la pieza; arrastrar fuera del icono la lleva hasta la maqueta. */
  const connectPiece = (button: HTMLButtonElement, handlers: HudHandlers): void => {
    const tray = button.closest('.bar, .last')!;
    /** ¿Está el dedo aún sobre la barra? Ahí no se pone nada. */
    const isBack = ({ clientX: x, clientY: y, pointerType }: PointerEvent): boolean => {
      const { left, right, top, bottom } = tray.getBoundingClientRect();
      return pointerType === 'touch' && touchScreen.matches && x >= left && x <= right && y >= top && y <= bottom;
    };
    const type = button.dataset.piece as PieceType;
    let from: { x: number; y: number } | null = null;
    let dragging = false;
    button.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      from = { x: event.clientX, y: event.clientY };
      dragging = false;
      button.setPointerCapture(event.pointerId);
    });
    button.addEventListener('pointermove', (event) => {
      if (!from) return;
      if (!dragging && Math.hypot(event.clientX - from.x, event.clientY - from.y) > DRAG_PX) {
        dragging = true;
        handlers.onDragStart(type);
      }
      if (dragging) handlers.onDragMove(event.clientX, event.clientY, isBack(event));
    });
    const end = (event: PointerEvent): void => {
      if (dragging) {
        const { clientX: x, clientY: y } = event;
        const over = !isBack(event) && document.elementFromPoint(x, y)?.id === 'maketa';
        handlers.onDragEnd(x, y, event.type === 'pointerup' && over);
      }
      from = null;
    };
    button.addEventListener('pointerup', end);
    button.addEventListener('pointercancel', end);
    button.addEventListener('click', () => {
      // El navegador también lanza un clic al terminar un arrastre.
      if (dragging) dragging = false;
      else handlers.onTool(type);
    });
  };

  return {
    isDialogOpen: () => covering() !== null,
    connect: (handlers) => {
      for (const button of epochButtons) {
        button.addEventListener('click', () =>
          handlers.onScenario({ epoch: button.dataset.epoch as Epoch }),
        );
      }
      for (const button of rainButtons) {
        button.addEventListener('click', () =>
          handlers.onScenario({ rain: button.dataset.rain as Rain }),
        );
      }
      for (const button of pieceButtons) connectPiece(button, handlers);
      undo.addEventListener('click', handlers.onUndo);
      clear.addEventListener('click', handlers.onClear);
      byId('remove').addEventListener('click', handlers.onRemove);
      byId('start').addEventListener('click', () => {
        if (!compactView.matches) handlers.onStart();
        else if (handlers.onAskRain()) rainSheet.open();
      });
      byId('rain-go').addEventListener('click', () => {
        rainSheet.close();
        handlers.onStart();
      });
      fast.addEventListener('click', () => {
        const on = fast.getAttribute('aria-pressed') !== 'true';
        press(fast, on);
        handlers.onFast(on);
      });
      byId('skip').addEventListener('click', handlers.onSkip);
      byId('replay').addEventListener('click', handlers.onReplay);
      byId('again').addEventListener('click', handlers.onReplay);
      for (const button of harderButtons) {
        button.addEventListener('click', () =>
          handlers.onHarder(button.dataset.harder === 'e2050' ? { epoch: 'e2050' } : { rain: 'euriJasa' }),
        );
      }
      byId('to-2100').addEventListener('click', () => {
        handlers.onTo2100();
        announce(t('jokoa.e2100'), t(`jokoa.${scenario.rain}`), t('jokoa.emaitza.piezekin'));
      });
      byId('pause').addEventListener('click', handlers.onPause);
      for (const button of viewButtons) {
        const which = button.dataset.view as View;
        const fix = (): void => {
          handlers.onView(which);
          // Se pulsa para mirar la maqueta: la tarjeta se aparta sola.
          foldedForUra = false;
          setFold(false);
          announce(button.querySelector('span')!.textContent, floodedText());
          tour.finish();
        };
        if (which !== 'without') {
          button.addEventListener('click', fix);
          continue;
        }
        // Mantenido, enseña el antes sin mover la tarjeta, para que el botón no se vaya de debajo del dedo. Al soltar vuelve lo de antes.
        let back: View = 'with';
        const peek = (withPieces: boolean): void => {
          if (!withPieces) back = view === 'today' ? 'today' : 'with';
          handlers.onView(withPieces ? back : 'without', true);
        };
        connectHold(button, createHoldView(peek, fix));
      }
      // Arriba se empieza por el riesgo más alto; desde la tarjeta se compara con el mapa entero.
      uraTop.addEventListener('click', () => handlers.onUra(uraSteps > 0 ? 0 : 1));
      uraButton.addEventListener('click', () => handlers.onUra(uraSteps > 0 ? 0 : URA_YEARS.length));
      for (const buttons of [stepButtons, guidedButtons]) {
        buttons.forEach((button, k) => button.addEventListener('click', () => handlers.onUra(k + 1)));
      }
      seeRisk.addEventListener('click', () => {
        handlers.onUra(1);
        tour.explored();
      });
      tour.onMap(() => handlers.onUra(1));
      for (const button of document.querySelectorAll('[data-to-pieces]')) {
        button.addEventListener('click', handlers.onPieces);
      }
      guided.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') handlers.onUra(0);
      });
      const close = (): void => {
        handlers.onUra(0);
        uraTop.focus();
      };
      byId('explorer-close').addEventListener('click', close);
      explorer.addEventListener('keydown', (event) => {
        if (event.key !== 'Escape') return;
        event.stopPropagation();
        close();
      });
      for (const button of zoneButtons) {
        const zone = button.dataset.zone as Zone;
        button.addEventListener('click', () => {
          if (button.getAttribute('aria-disabled') === 'true') {
            announce(t(`jokoa.lagundua.${zones ? 'ezin' : 'aukeratu'}`));
          } else {
            handlers.onZone(zone);
          }
        });
        button.addEventListener('focus', () => handlers.onZonePreview(zone));
        button.addEventListener('blur', () => handlers.onZonePreview(null));
      }
      byId('turn').addEventListener('click', handlers.onTurn);
      byId('sound').addEventListener('click', handlers.onSound);
    },
    setTown: (next, isLoading) => {
      town = next;
      if (isLoading) incomplete = false;
      renderTown();
      app.classList.toggle('switching', isLoading);
      app.setAttribute('aria-busy', String(isLoading));
      announce(fill(isLoading ? 'herria.kargatzen' : 'herria.prest', { herria: townName(next) }));
    },
    setCoastal: (next) => {
      coastal = next;
      renderScenario();
    },
    showTownCard: (card) => {
      hideCard();
      nextCard = card;
      showCard();
    },
    setOfficialMap: (available) => {
      app.classList.toggle('no-map', !available);
      // Sin mapa, ir a las piezas es lo único que queda por hacer en el paso 1.
      const skip = byId('straight');
      skip.className = available ? 'link-button' : 'main-button';
      setText(skip, available ? 'jokoa.sarrera.zuzenean' : 'uraGeruza.piezakJarri');
    },
    setPhase: (phase) => {
      const focusInside = document.activeElement?.closest('.hud-top, .hud-bottom') != null;
      app.dataset.phase = phase;
      tour.update({ phase });
      loading.hidden = phase !== 'loading';
      clearNotice();
      hideToast();
      if (phase !== 'prep') hideCard();
      renderGuide();
      renderExplorer();
      if (phase === 'rain') {
        setText(byId('toast-text'), null);
        byId('toast-icon').replaceChildren();
        press(fast, false);
        outcome = null;
        if (focusInside) fast.focus();
      } else if (phase === 'result') {
        // En el móvil vuelve al pie; en PC se queda en el lado que haya elegido el jugador.
        if (smallScreen.matches) movable.reset();
        resetShare();
        setFold(true);
        byId('headline').focus({ preventScroll: true });
      } else if (phase === 'prep' && focusInside && app.dataset.step === 'place') {
        byId('start').focus();
      }
    },
    setStep: (step) => {
      // El foco sigue al paso: el botón que lo tenía desaparece.
      const focusInside = document.activeElement?.closest('.hud-bottom') != null;
      app.dataset.step = step;
      tour.update({ step });
      renderExplorer();
      if (!focusInside) return;
      ({ frame: seeRisk, risk: guidedNext, place: pieceButtons[0] })[step].focus();
    },
    setScenario: (next) => {
      scenario = next;
      renderScenario();
    },
    setTool: (type) => {
      for (const button of pieceButtons) press(button, button.dataset.piece === type);
      heldPiece = type;
      tour.update({ holding: type !== null });
      renderGuide();
      renderZones();
    },
    setCount: (count, limit) => {
      byId('counter').textContent = `${count}/${limit}`;
      app.classList.toggle('has-pieces', count > 0);
      undo.disabled = clear.disabled = count === 0;
      if (count < placed && app.dataset.phase === 'prep') announce(fill('jokoa.lagundua.kenduta', { n: String(count) }));
      placed = count;
      tour.update({ pieces: count });
      if (count > 0) learnt = true;
      renderGuide();
    },
    setProgressMarks: (cells, next) => {
      won = cells;
      goal = next;
      renderScenario();
    },
    setZones: (spots) => {
      zones = spots;
      renderZones();
    },
    sayPlaced: (type, zone, where, count) =>
      announce(
        fill('jokoa.lagundua.jarrita', {
          pieza: t(`jokoa.${type}`),
          gunea: t(`jokoa.lagundua.${zone}`),
          non: whereText(where),
          n: String(count),
        }),
      ),
    setLive: (live) => {
      const last = byId('last');
      const focusInside = last.contains(document.activeElement);
      // La última pieza también se puede poner por zonas: el control va donde estén los iconos.
      if (live) last.append(assist);
      last.hidden = !live;
      if (!live) {
        document.querySelector('.bar .pieces')!.after(assist);
        if (focusInside) fast.focus();
      }
    },
    setPaused: (paused) => {
      const pause = byId('pause');
      const key = paused ? 'jokoa.jarraitu' : 'jokoa.pausatu';
      pause.dataset.i18nAria = key;
      pause.title = t(key);
      pause.setAttribute('aria-label', t(key));
      app.classList.toggle('paused', paused);
    },
    setView: (next) => {
      view = next;
      renderOutcome();
    },
    setRemovable: (removable) => {
      byId('remove').hidden = !removable;
      renderGuide();
    },
    setTurnable: (turnable) => {
      byId('turn').hidden = !turnable;
    },
    setSound: (on) => press(byId('sound'), on),
    setStart: (enabled) => {
      byId<HTMLButtonElement>('start').disabled = !enabled;
    },
    setProgress: (fraction) => {
      progress.style.setProperty('--done', String(fraction));
      progress.setAttribute('aria-valuenow', String(Math.round(fraction * 100)));
    },
    showStormEvent: (event) => {
      const key = `jokoa.kronika.${event}`;
      showToast(key, EVENT_PIECE[event]);
      announce(t(key));
      toastTimer = window.setTimeout(hideToast, TOAST_MS);
    },
    showBlink: (side) => {
      blinking = side;
      yearPill.show(side);
      markView();
    },
    showOutcome: (next) => {
      outcome = next;
      renderOutcome();
      // La cifra sin piezas puede llegar más tarde: se lee una sola vez, con todo ya calculado.
      if (next.baseline === undefined) return;
      const { percent, baseline, verdict } = next;
      const change =
        verdict && percent !== null && baseline !== null
          ? `${t('jokoa.emaitza.piezarikGabe')}: ${floodText(baseline)}. ${t('jokoa.emaitza.piezekin')}: ${floodText(percent)}. ${pointsText(pointsBetween(baseline, percent))}`
          : null;
      announce(byId('headline').textContent, change ? t('jokoa.emaitza.azalera') : floodedText(), change, byId('today-line').textContent, byId('comparison').textContent, byId('feedback').textContent);
    },
    setUra: (state, blank = false) => {
      if (state !== 0) clearNotice();
      const loading = state === 'loading';
      uraBlank = !loading && state > 0 && blank;
      const opening = !loading && state > 0 && uraSteps === 0;
      if (uraBlank || opening) announce(uraBlank ? t('uraGeruza.eremurikEz') : null, opening ? t('uraGeruza.oharra') : null);
      uraTop.setAttribute('aria-busy', String(loading));
      uraButton.setAttribute('aria-busy', String(loading));
      seeRisk.setAttribute('aria-busy', String(loading));
      const before = uraSteps;
      const fromTop = document.activeElement === uraTop;
      uraSteps = loading ? 0 : state;
      setText(
        uraButton,
        loading ? 'kargatzen' : uraSteps > 0 ? 'uraGeruza.ezkutatu' : 'uraGeruza.erakutsi',
      );
      renderExplorer();
      renderOutcome();
      // En el móvil el explorador ocupa el sitio del botón que lo abre.
      if (fromTop && !explorer.hidden && uraTop.offsetParent === null) stepButtons[uraSteps - 1].focus();
      if (uraSteps > 0 && before === 0 && app.dataset.phase === 'result' && smallScreen.matches) {
        const fromCard = document.activeElement === uraButton;
        foldedForUra = !byId('result-body').hidden;
        setFold(false);
        if (fromCard) stepButtons[uraSteps - 1].focus();
      } else if (uraSteps === 0 && foldedForUra) {
        foldedForUra = false;
        setFold(true);
      }
    },
    warnIncomplete: () => {
      incomplete = true;
      warnIncomplete();
    },
    showNotice,
    showFatal: (key, retry, dismiss) => {
      loading.hidden = true;
      onRetry = retry;
      onDismiss = dismiss;
      setText(byId('fatal-text'), key);
      byId('retry').hidden = !retry;
      byId('dismiss').hidden = !dismiss;
      byId('fatal').hidden = false;
    },
    hideFatal,
  };
}
