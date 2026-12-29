import { SEA_LEVEL, type Scenario } from './config.ts';
import type { Terrain, WaterEngine } from './engine.ts';
import { footprint, storeCells, wallSides, type Grid, type Land, type Piece } from './pieces.ts';

/** Sucesos que se cuentan durante la tormenta. */
export type StormEvent = 'presa' | 'basoa' | 'lurzoruaXurgatzen' | 'lurzoruaBeteta' | 'horma' | 'itsasoa';

/** Lo que pasó con las piezas, medido en el motor. */
export interface StormReport {
  dams: number;
  damsOver: number;
  walls: number;
  wallsDiverting: number;
  /** Parte del agua que entró en el encuadre que retuvieron el bosque, el suelo y las presas, de 0 a 1. */
  held: number;
  /** Bosques y suelos permeables, y cuántos solo recogieron la lluvia que les caía encima. */
  soft: number;
  softDry: number;
}

/** Calado sobre la cresta a partir del cual una presa rebosa a la vista, en metros. */
const OVERTOP = 0.1;
/** Agua contra el muro, y diferencia con el otro lado, para decir que la desvía. */
const WALL_WATER = 0.4;
const WALL_DROP = 0.3;
/** Caudal que cruza el bosque, en m³/s, y calado, para hablar de una crecida frenada. */
const FOREST_FLOW = 12;
const FOREST_WATER = 0.25;
/** Lámina media absorbida, en metros, para que merezca un aviso. */
const SOIL_SOAK = 0.06;
/** Veces la lluvia caída que una pieza tiene que absorber para decir que le llegó agua de otro sitio. */
const RUN_ON = 2;
/** Metros que el río se amontona sobre un mar ya más alto. */
const SEA_PILE = 1;

interface Watched {
  piece: Piece;
  index: number;
  cells: number[];
  /** Donde guarda agua: sus celdas o, en la presa, el remanso. */
  store: number[];
  wetSide: number[];
  drySide: number[];
  done: boolean;
}

/** Vigila el motor y anota lo que les ocurre de verdad a las piezas. Solo lee: no cambia nada. */
export class Chronicle {
  private readonly engine: WaterEngine;
  private readonly cellArea: number;
  private readonly watched: Watched[] = [];
  private readonly grid: Grid;
  private readonly land: Land;
  /** Celdas de la ría que el mar de 2050 o 2100 mantiene inundadas. */
  private readonly estuary: number[] = [];

  constructor(engine: WaterEngine, terrain: Terrain, scenario: Scenario, pieces: readonly Piece[]) {
    const { n, channel, urban } = terrain;
    this.engine = engine;
    this.cellArea = (terrain.sideM / n) ** 2;
    this.grid = terrain;
    this.land = terrain;
    for (const piece of pieces) this.add(piece);
    if (SEA_LEVEL[scenario.epoch] > 0) {
      const near = Math.round(n / 50);
      for (let cell = 0; cell < n * n; cell++) {
        if (!channel[cell] || engine.restingSea(cell) <= 0) continue;
        const row = Math.floor(cell / n);
        const col = cell % n;
        let beside = false;
        for (let r = Math.max(0, row - near); r <= Math.min(n - 1, row + near) && !beside; r += near) {
          for (let c = Math.max(0, col - near); c <= Math.min(n - 1, col + near); c += near) {
            beside ||= urban[r * n + c] === 1;
          }
        }
        if (beside) this.estuary.push(cell);
      }
    }
  }

  /** Vigila también una pieza nueva. */
  add(piece: Piece): void {
    const own = footprint(piece, this.grid);
    const sides = piece.type === 'horma' ? wallSides(piece, this.grid) : { wet: [], dry: [] };
    const store = storeCells(piece, this.land, this.grid);
    const soft = piece.type === 'basoa' || piece.type === 'lurzorua';
    this.watched.push({
      piece,
      index: this.watched.length,
      // El bosque y el suelo no actúan dentro del lecho, ni el bosque entre las casas.
      cells: soft ? store : own,
      store,
      wetSide: sides.wet,
      drySide: sides.dry,
      done: false,
    });
  }

  private soaked({ store }: Watched): number {
    return store.reduce((sum, cell) => sum + this.engine.soaked(cell), 0) / Math.max(1, store.length);
  }

  /** Lámina media que ha absorbido cada pieza hasta ahora, en metros: con ella se oscurece el suelo permeable. */
  soak(): number[] {
    return this.watched.map((item) => this.soaked(item));
  }

  /** Pieza lejos del agua: ni frenó una crecida ni absorbió mucho más de lo que llovió sobre ella. */
  private isDry(item: Watched): boolean {
    const { type } = item.piece;
    if (type !== 'basoa' && type !== 'lurzorua') return false;
    if (type === 'basoa' && item.done) return false;
    return this.soaked(item) < RUN_ON * this.engine.rained;
  }

  private deepest(cells: readonly number[]): number {
    // En la ría no cuenta el agua que ya había antes de llover.
    return cells.reduce(
      (most, cell) => Math.max(most, this.engine.depth(cell) - this.engine.restingSea(cell)),
      0,
    );
  }

  /** Sucesos nuevos desde la última vez, con la pieza que los provoca (o null). */
  check(): { event: StormEvent; piece: number | null }[] {
    const { engine } = this;
    const news: { event: StormEvent; piece: number | null }[] = [];
    for (const item of this.watched) {
      if (item.done || item.cells.length === 0) continue;
      let event: StormEvent | null = null;
      switch (item.piece.type) {
        case 'presa':
          if (this.deepest(item.cells) >= OVERTOP) event = 'presa';
          break;
        case 'horma': {
          const water = this.deepest(item.wetSide);
          if (water >= WALL_WATER && water - this.deepest(item.drySide) >= WALL_DROP) event = 'horma';
          break;
        }
        case 'basoa': {
          const flow = item.cells.reduce((most, cell) => Math.max(most, engine.flow(cell)), 0);
          if (flow >= FOREST_FLOW && this.deepest(item.cells) >= FOREST_WATER) event = 'basoa';
          break;
        }
        case 'lurzorua':
          if (item.cells.every((cell) => engine.soilLeft(cell) < 0.01)) event = 'lurzoruaBeteta';
          else if (this.soaked(item) >= SOIL_SOAK) event = 'lurzoruaXurgatzen';
          break;
      }
      if (!event) continue;
      item.done = true;
      news.push({ event, piece: item.index });
    }
    if (this.estuary.length > 0) {
      const pile =
        this.estuary.reduce((sum, cell) => sum + engine.depth(cell) - engine.restingSea(cell), 0) /
        this.estuary.length;
      if (pile >= SEA_PILE) {
        this.estuary.length = 0;
        news.push({ event: 'itsasoa', piece: null });
      }
    }
    return news;
  }

  report(): StormReport {
    const count = (type: Piece['type'], done = false): number =>
      this.watched.filter((item) => item.piece.type === type && (!done || item.done)).length;
    const soak = (type: Piece['type']): number =>
      this.watched
        .filter((item) => item.piece.type === type)
        .reduce((sum, item) => sum + this.soaked(item) * item.store.length * this.cellArea, 0);
    return {
      dams: count('presa'),
      damsOver: count('presa', true),
      walls: count('horma'),
      wallsDiverting: count('horma', true),
      held: (soak('basoa') + soak('lurzorua') + soak('presa')) / Math.max(1, this.engine.waterIn),
      soft: count('basoa') + count('lurzorua'),
      softDry: this.watched.filter((item) => this.isDry(item)).length,
    };
  }
}
