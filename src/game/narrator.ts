import type { CameraRig } from '../scene/controls';
import type { Route } from '../scene/flight';
import { stopsFor } from '../scene/story';
import { toScene, type MapPoint } from '../terrain/ground';
import type { MicroLabel } from '../ui/microLabel';
import type { Point } from './touch';

/** Una parada de la cámara: qué enseña, con qué etiqueta y cuánto terreno abarca, en unidades de escena. */
export interface Stop {
  spot: MapPoint;
  /** Si lo que enseña depende de por dónde vaya el agua, el sitio se decide al llegarle el turno. */
  find?: () => MapPoint;
  label: string | null;
  span: number;
  /** Lo que ocupa en pantalla hacia arriba, en píxeles: la etiqueta va por encima. */
  reach: () => number;
}

export interface Narrator {
  /** Empieza a contar la tormenta. `pieces`: cuántas de las paradas son piezas. */
  begin: (stops: readonly Stop[], pieces: number, heightAt: Route['heightAt']) => void;
  /** Parte de la tormenta ya vista, de 0 a 1. */
  follow: (progress: number) => void;
  /** Coloca la etiqueta. */
  update: (dt: number) => void;
  /** Se para donde está y deja la cámara al jugador. */
  cancel: () => void;
  /** Acaba y abre hasta el plano general. */
  finish: () => void;
  isOn: () => boolean;
}

/** Lo que tarda en ir de una parada a otra, y desde cuándo se lee la etiqueta: al llegar, no por el camino. */
const TRAVEL_SECONDS = 2.8;
const LABEL_AT = 0.72 * TRAVEL_SECONDS;
/** Vaivén entre paradas, en radianes: da profundidad sin marear. */
const SWAY = 0.12;

/** Cámara narrativa: mientras llueve visita dos o tres sitios, si el jugador no toca la cámara. */
export function createNarrator(rig: CameraRig, label: MicroLabel, screenOf: (spot: MapPoint) => Point): Narrator {
  let stops: readonly Stop[] = [];
  let times: readonly number[] = [];
  let on = false;
  let current = -1;
  let since = 0;
  let labelled = false;

  const quiet = (): void => {
    on = labelled = false;
    current = -1;
    label.hide();
  };
  const cancel = (): void => {
    if (!on) return;
    quiet();
    rig.endStory(false);
  };
  // Con solo pulsar el hueco de la última pieza, la cámara ya es del jugador.
  document.querySelector('#last')!.addEventListener('pointerdown', cancel, { capture: true });

  return {
    begin: (next, pieces, heightAt) => {
      cancel();
      stops = next;
      times = stopsFor(pieces);
      on = rig.startStory(heightAt, quiet);
    },
    follow: (progress) => {
      if (!on || current + 1 >= stops.length || progress < times[current + 1]) return;
      current++;
      since = 0;
      labelled = false;
      label.hide();
      const stop = stops[current];
      if (stop.find) stop.spot = stop.find();
      const { spot, span } = stop;
      const sway = SWAY * [0, 1, -1][current % 3];
      rig.showShot({ x: toScene(spot.x), z: toScene(spot.y), span, sway }, TRAVEL_SECONDS);
    },
    update: (dt) => {
      if (!on || current < 0) return;
      since += dt;
      const { spot, label: key, reach } = stops[current];
      if (key === null || since < LABEL_AT) return;
      if (!labelled) label.show(key);
      labelled = true;
      label.follow(screenOf(spot), reach());
    },
    cancel,
    finish: () => {
      if (!on) return;
      quiet();
      rig.endStory(true);
    },
    isOn: () => on,
  };
}
