import './style.css';
import { reducedMotion } from './config/app';
import { createGame } from './game/game';
import { clearOverlays, stepOverlays } from './overlays/overlays';
import { createCameraRig } from './scene/controls';
import { createRain } from './scene/rain';
import { createStage, type Stage } from './scene/stage';
import { loadCatalog, type Catalog } from './town/catalog';
import { HOME, type Town } from './town/frame';
import { loadTown, type TownData } from './town/loader';
import { readyOrLate } from './town/ready';
import { createWorld, disposeTownGroup, type World } from './town/world';
import { createCompass } from './ui/compass';
import { createHud } from './ui/hud';
import { onLangChange } from './ui/i18n';
import { createSelector } from './ui/selector';
import { createTitleScreen } from './ui/titleScreen';
import { createTour } from './ui/tour';
import { waterClock } from './water/sea';

/** En reposo solo se mueve el brillo del agua: con unos 30 fotogramas por segundo sobra. */
const IDLE_FRAME_MS = 32;
/** Lo que tardan los topónimos en irse y volver, y la maqueta en aparecer al empezar el vuelo desde la portada. */
const NAMES_SECONDS = 0.5;
const DISSOLVE_MS = 250;
const CATALOG_URL = `${import.meta.env.BASE_URL}data/municipios-euskadi.json`;

const canvas = document.querySelector<HTMLCanvasElement>('#maketa')!;
const tour = createTour();
const hud = createHud(tour);
const titleScreen = createTitleScreen();

/** Descarga de Ondarroa que ya está en marcha cuando llega el índice de municipios. */
interface Ahead {
  data: Promise<TownData>;
  controller: AbortController;
}

/** Escena, cámara y juego: se crean una sola vez y las localidades entran y salen de ellos. */
function start(stage: Stage, catalog: Catalog, ahead?: Ahead): void {
  const { renderer, scene, camera } = stage;
  const rig = createCameraRig(camera, canvas, hud.isDialogOpen);
  const compass = createCompass(rig);
  const rain = createRain();
  scene.add(rain.mesh);

  let mounted: { world: World; controller: AbortController } | null = null;
  /** Localidad recién montada que aún no se ha sobrevolado: si está la portada, espera a que se cierre. */
  let unseen: { world: World; housed: Promise<void> } | null = null;

  let dirty = true;
  const invalidate = (): void => {
    dirty = true;
  };
  const refreshShadows = (): void => {
    renderer.shadowMap.needsUpdate = true;
    invalidate();
  };
  onLangChange(() => {
    mounted?.world.labels?.translate();
    invalidate();
  });
  const game = createGame({ camera, canvas, rig, rain, stage, hud, invalidate, refreshShadows });
  const drift = (open: boolean): void => {
    rig.setDrift(open);
    invalidate();
  };
  titleScreen.onToggle(drift);
  drift(titleScreen.isOpen());
  /** Topónimos a la vista, de 0 a 1: no se mezclan ni con el vuelo ni con las etiquetas de la cámara narrativa. */
  let named = 1;
  const stepNames = (dt: number): boolean => {
    const goal = rig.isFlying() || game.isNarrating() ? 0 : 1;
    if (named === goal) return false;
    const step = reducedMotion.matches ? 1 : dt / NAMES_SECONDS;
    named = goal > named ? Math.min(1, named + step) : Math.max(0, named - step);
    return true;
  };
  /** Vuelo de bienvenida, una vez por cada localidad que se monta. Sale con los edificios ya puestos. */
  const welcome = (): boolean => {
    if (!unseen || titleScreen.isOpen()) return false;
    rig.flyOver(unseen.world.route, unseen.housed);
    unseen = null;
    if (rig.isFlying()) named = 0;
    invalidate();
    return rig.isFlying();
  };
  // Después de `drift`. De la portada al vuelo hay un cambio de plano: la maqueta aparece con un fundido breve.
  titleScreen.onToggle(() => {
    if (welcome()) canvas.animate([{ opacity: 0 }, { opacity: 1 }], { duration: DISSOLVE_MS, easing: 'ease-out' });
  });

  let last = performance.now();
  let lastDrawn = 0;
  let wasBusy = false;
  const frame = (now: number): void => {
    const elapsed = now - last;
    const dt = Math.min(elapsed / 1000, 0.05);
    last = now;
    const lifted = stage.update(dt);
    const flying = rig.isFlying();
    const moved = rig.update(dt, Math.min(elapsed / 1000, 0.1)) || lifted;
    compass.turn(rig.bearing());
    const fading = stepOverlays(dt);
    const animated = game.update(dt, now);
    const naming = stepNames(dt);
    const busy = moved || fading || animated || naming;
    // El vuelo coincide con la llegada de las capas: esos tirones no dicen nada de la tarjeta gráfica.
    if ((moved || game.isRaining()) && wasBusy && !flying) stage.reportFrame(elapsed);
    wasBusy = busy;

    const rippling = mounted !== null && !reducedMotion.matches;
    if (rippling) waterClock.value = (waterClock.value + dt) % 3600;
    if (dirty || busy || (rippling && now - lastDrawn >= IDLE_FRAME_MS)) {
      dirty = false;
      lastDrawn = now;
      const names = mounted?.world.labels;
      // Bajo la portada, los topónimos se mezclarían con su texto.
      names?.update(camera, canvas.clientHeight, titleScreen.isOpen() ? 0 : named);
      mounted?.world.flow?.update(camera, canvas.clientHeight, !titleScreen.isOpen());
      renderer.render(scene, camera);
    }
  };
  let contextLost = false;
  const syncLoop = (): void => {
    last = performance.now();
    invalidate();
    renderer.setAnimationLoop(document.hidden || contextLost ? null : frame);
  };
  document.addEventListener('visibilitychange', syncLoop);
  syncLoop();

  // Un móvil puede quitar el contexto a una pestaña en segundo plano. Al devolverlo, three vuelve a
  // subir la maqueta desde la memoria, que sigue entera; solo hay que rehacer las sombras.
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    contextLost = true;
    syncLoop();
  });
  canvas.addEventListener('webglcontextrestored', () => {
    contextLost = false;
    refreshShadows();
    syncLoop();
  });

  new ResizeObserver(() => {
    stage.resize();
    rig.refit();
    invalidate();
  }).observe(canvas);

  const card = document.querySelector<HTMLElement>('#result')!;
  /** La maqueta se centra en el hueco que deja la tarjeta; mientras se arrastra, espera a que la suelten. */
  const cover = (): void => {
    if (card.classList.contains('dragging')) return;
    if (card.offsetHeight === 0) return stage.setCover(null);
    // El sitio al que va, sin esperar a que acabe de deslizarse.
    const [aside = 0, moved = 0] = card.style.translate.split(' ').map((value) => parseFloat(value) || 0);
    const area = card.parentElement!.getBoundingClientRect();
    const top = area.top + card.offsetTop + moved;
    const left = area.left + card.offsetLeft + aside;
    stage.setCover({ top, bottom: top + card.offsetHeight, left, right: left + card.offsetWidth });
  };
  new ResizeObserver(cover).observe(card);
  card.addEventListener('cardmove', cover);

  /** Cambia la maqueta: primero se libera todo lo de la anterior. */
  const mount = (data: TownData, controller: AbortController): void => {
    const glide = mounted !== null;
    if (mounted) {
      mounted.controller.abort();
      game.leaveTown();
      disposeTownGroup(mounted.world.root);
      clearOverlays();
      mounted = null;
    }
    const world = createWorld(data, catalog.towns);
    mounted = { world, controller };
    scene.add(world.root);
    stage.lightFrom(world.view.azimuth);
    rig.frameTown(world.view, glide);
    unseen = { world, housed: readyOrLate(game.enterTown(world, data)) };
    welcome();
    data.showLayers(invalidate);
    refreshShadows();
  };

  let loading: AbortController | null = null;
  rig.onMoved(tour.explored);
  /** La primera partida desde la portada va guiada; con un enlace a un pueblo se juega sin guía. */
  const guideFirstGame = (): void => {
    if (enteredByTitle && !titleScreen.isOpen()) tour.startIfNew();
  };
  titleScreen.onToggle(guideFirstGame);
  guideFirstGame();
  const sources = document.querySelector<HTMLDialogElement>('#sources')!;
  document.querySelector('#tour-again')!.addEventListener('click', () => {
    // Al cerrarse, la ventana devuelve el foco a su botón; después pasa al primer control de la guía.
    sources.addEventListener(
      'close',
      () => {
        titleScreen.close();
        game.restart();
        tour.start();
        document.querySelector<HTMLElement>('#town-pill')!.focus({ preventScroll: true });
      },
      { once: true },
    );
    sources.close();
  });
  /** La localidad que se ve o, si otra está en camino, esa. */
  let wanted: string | null = null;
  /** Vuelve a la localidad que sigue montada. */
  const stay = (): void => {
    loading?.abort();
    loading = null;
    hud.hideFatal();
    if (!mounted) return;
    wanted = mounted.world.town.id;
    hud.setTown(mounted.world.town, false);
    game.resume();
  };

  const open = async (town: Town, located = false, ahead?: Ahead): Promise<void> => {
    wanted = town.id;
    if (mounted?.world.town.id === town.id) {
      if (canvas.closest('.switching')) stay();
      return;
    }
    // Solo cuenta la última elegida: lo que se estuviera descargando se corta.
    loading?.abort();
    const controller = (loading = ahead?.controller ?? new AbortController());
    hud.hideFatal();
    game.suspend();
    hud.setTown(town, true);
    try {
      const data = await (ahead?.data ?? loadTown(town, located, controller.signal));
      if (loading !== controller) return;
      loading = null;
      mount(data, controller);
      hud.setTown(town, false);
      share(town);
    } catch (error) {
      if (controller.signal.aborted) return;
      loading = null;
      console.error(error);
      titleScreen.close();
      hud.showFatal('maketa.erliebeErrorea', () => void open(town, located), mounted ? stay : undefined);
    }
  };

  createSelector(catalog, () => wanted, (town, located) => void open(town, located));
  void open(catalog.find(askedTown()) ?? catalog.find(HOME.id) ?? HOME, false, ahead);

  if (import.meta.env.DEV) Object.assign(window, { ibaiari: { renderer, scene, camera, game, stage, rig, world: () => mounted?.world } });
}

/** Localidad que pide la dirección, si la hay. */
const askedTown = (): string | null => new URLSearchParams(location.search).get('herria') || null;

/** Se mira al llegar: después, la dirección cambia con cada pueblo que se elige. */
const enteredByTitle = askedTown() === null;

/** Deja en la barra de direcciones un enlace a la localidad; Ondarroa es la de siempre y no lo necesita. */
function share(town: Town): void {
  const url = new URL(location.href);
  if (town.id === HOME.id) url.searchParams.delete('herria');
  else url.searchParams.set('herria', town.id);
  history.replaceState(null, '', url);
}

/** Ondarroa no necesita el índice y se pide a la vez que él; cualquier otra localidad tiene que esperarlo. */
function loadAhead(): Ahead | undefined {
  if ((askedTown() ?? HOME.id) !== HOME.id) return undefined;
  const controller = new AbortController();
  const data = loadTown(HOME, false, controller.signal);
  // Si falla antes de que llegue el índice, el aviso lo da después `open`.
  data.catch(() => {});
  return { data, controller };
}

async function begin(): Promise<void> {
  // Un enlace compartido va directo a su localidad; si no, se entra por la portada.
  if (enteredByTitle) {
    hud.setTown(HOME, true);
    titleScreen.open();
  }
  try {
    const stage = createStage(canvas);
    const ahead = loadAhead();
    start(stage, await loadCatalog(CATALOG_URL), ahead);
  } catch (error) {
    console.error(error);
    titleScreen.close();
    hud.showFatal('maketa.webglErrorea');
  }
}

void begin();
