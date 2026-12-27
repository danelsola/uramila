import {
  BoxGeometry,
  BufferAttribute,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  Object3D,
  type BufferGeometry,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MODEL_SIZE, QUALITY, reducedMotion } from '../config/app';
import { MAX_PIECES, PIECES, pieceSpec, type PieceType } from '../sim/config';
import type { Piece } from '../sim/pieces';
import type { GroundSurface } from '../terrain/ground';
import { createPaving, type PavedSpot, type Paving } from './paving';

/** Largo dibujado respecto al real: la presa va a escala; el muro es tan fino que necesita más. */
const LENGTH_SCALE = { presa: 1, horma: 2.1 } as const;
/** Troncos de la presa de madera, de abajo arriba: altura del eje, radio y desvío a lo ancho. */
const LOGS = [
  { y: 0.03, radius: 0.017, z: 0.012, turn: 0.05, bark: '#94633A' },
  { y: 0.034, radius: 0.015, z: -0.02, turn: -0.06, bark: '#A8744A' },
  { y: 0.06, radius: 0.0165, z: -0.004, turn: 0.1, bark: '#B5814F' },
] as const;
/** Matas de cada presa: dos en cada orilla. */
const SHRUBS = [
  { end: -1, across: 0.026, size: 1.35, turn: 0.4 },
  { end: -1, across: -0.034, size: 1.1, turn: 2.1 },
  { end: 1, across: -0.026, size: 1.3, turn: 1.2 },
  { end: 1, across: 0.034, size: 1.15, turn: 3.3 },
] as const;
const WALL_HEIGHT = 0.18;
const TREES = 15;
const POP_SECONDS = 0.38;

function tinted(geometry: BufferGeometry, color: string): BufferGeometry {
  const plain = geometry.index ? geometry.toNonIndexed() : geometry;
  const { r, g, b } = new Color(color);
  const colors = new Float32Array(plain.getAttribute('position').count * 3);
  for (let i = 0; i < colors.length; i += 3) colors.set([r, g, b], i);
  plain.setAttribute('color', new BufferAttribute(colors, 3));
  return plain;
}

const box = (w: number, h: number, d: number, y: number, z: number, color: string, x = 0): BufferGeometry =>
  tinted(new BoxGeometry(w, h, d).translate(x, y, z), color);

/** Tronco tumbado a lo largo de x, con las testas más claras que la corteza. */
function log(length: number, { y, radius, z, turn, bark }: (typeof LOGS)[number]): BufferGeometry[] {
  const lay = (geometry: BufferGeometry): BufferGeometry => geometry.rotateZ(Math.PI / 2).rotateY(turn).translate(0, y, z);
  return [
    tinted(lay(new CylinderGeometry(radius * 0.88, radius, length, 8, 1, true)), bark),
    tinted(lay(new CylinderGeometry(radius * 0.8, radius * 0.8, length * 1.004, 8)), '#D9B384'),
  ];
}

const spanOf = (type: 'presa' | 'horma'): number =>
  (PIECES[type].cells![QUALITY.segments][0] / QUALITY.segments) * MODEL_SIZE * LENGTH_SCALE[type];
/** Terreno del que depende el tamaño de las piezas. */
type Place = Pick<GroundSurface, 'sideM' | 'wide'>;
/** Radio del bosque en fracción del lado. */
const groveRadius = ({ sideM, wide }: Place): number => pieceSpec('basoa', wide).radius! / sideM;
/** Piezas con volumen. El suelo permeable es un pavimento y va aparte. */
type SolidType = Exclude<PieceType, 'lurzorua'>;
/** Mallas: una por pieza con volumen y, aparte, las matas de la presa, que siguen el terreno de cada orilla. */
type Shape = SolidType | 'sastraka';
const SHAPES: readonly Shape[] = ['basoa', 'presa', 'sastraka', 'horma'];
const shapesOf = (type: SolidType): readonly Shape[] => (type === 'presa' ? ['presa', 'sastraka'] : [type]);

/**
 * ¿Ocupa la pieza un punto del mapa? `margin` va en fracción del lado. El suelo permeable no ocupa nada: se
 * extiende entre las casas, que se quedan en su sitio.
 */
export function covers(piece: Piece, place: Place, x: number, y: number, margin: number): boolean {
  const dx = x - piece.x;
  const dy = y - piece.y;
  if (piece.type === 'lurzorua') return false;
  if (piece.type === 'basoa') return Math.hypot(dx, dy) < groveRadius(place) + margin * 0.5;
  const cos = Math.cos(piece.angle);
  const sin = Math.sin(piece.angle);
  return (
    Math.abs(dx * cos + dy * sin) < spanOf(piece.type) / 2 / MODEL_SIZE + margin &&
    Math.abs(dy * cos - dx * sin) < 0.008 + margin
  );
}

function shapes(): Record<Shape, { geometry: BufferGeometry; count: number }> {
  const dam = spanOf('presa');
  const wall = spanOf('horma');
  /** Parte enterrada, para que no quede hueco en las laderas. */
  const sunk = 0.14;
  return {
    basoa: {
      count: TREES,
      geometry: mergeGeometries([
        tinted(new CylinderGeometry(0.009, 0.012, 0.06, 5).translate(0, 0.02, 0), '#8A6A48'),
        tinted(new ConeGeometry(0.046, 0.095, 6).translate(0, 0.088, 0), '#7FA072'),
        tinted(new ConeGeometry(0.034, 0.075, 6).translate(0, 0.137, 0), '#94B485'),
      ]),
    },
    presa: {
      count: 1,
      geometry: mergeGeometries([
        // Presa permeable: troncos cruzados sobre el cauce, con hueco debajo para que pase el agua de siempre.
        ...LOGS.flatMap((trunk, k) => log(dam * (1.06 - 0.05 * k), trunk)),
        // Estacas que los sujetan en las orillas, hincadas en el terreno.
        ...[-1, 1].flatMap((end) =>
          [-0.044, 0.036].map((z) =>
            tinted(
              new CylinderGeometry(0.006, 0.007, 0.066 + sunk, 6).translate(end * dam * 0.4, (0.066 - sunk) / 2, z),
              '#7A4E2B',
            ),
          ),
        ),
      ]),
    },
    sastraka: {
      count: SHRUBS.length,
      geometry: mergeGeometries([
        tinted(new IcosahedronGeometry(0.03, 0).translate(0, 0.02, 0), '#5F8557'),
        tinted(new IcosahedronGeometry(0.023, 0).translate(0.022, 0.032, 0.008), '#7FA072'),
        tinted(new IcosahedronGeometry(0.02, 0).translate(-0.016, 0.04, -0.008), '#94B485'),
      ]),
    },
    horma: {
      count: 1,
      geometry: mergeGeometries([
        box(wall, WALL_HEIGHT + sunk, 0.055, (WALL_HEIGHT - sunk) / 2, 0, '#C9CACB'),
        box(wall * 1.02, 0.022, 0.078, WALL_HEIGHT, 0, '#DCDDDD'),
      ]),
    },
  };
}

/** Rebote al aparecer. */
function pop(age: number): number {
  if (reducedMotion.matches || age >= POP_SECONDS) return 1;
  const t = Math.max(0, age / POP_SECONDS) - 1;
  return Math.max(0.01, 1 + 2.9 * t * t * t + 1.9 * t * t);
}

export interface PlacedPiece extends Piece {
  bornAt: number;
  /** Giro que ha añadido el jugador a la orientación automática, en radianes. */
  turn: number;
}

export class PieceView {
  readonly group = new Group();
  private readonly meshes: Record<Shape, InstancedMesh<BufferGeometry, MeshStandardMaterial>>;
  private readonly paving: Paving;
  private readonly ground: GroundSurface;
  private readonly helper = new Object3D();
  private readonly tint = new Color();

  /** `terrain` es la malla del relieve: el pavimento se pinta sobre ella. */
  constructor(ground: GroundSurface, terrain: BufferGeometry, ghost: boolean) {
    this.ground = ground;
    this.paving = createPaving(terrain, ground.sideM, ghost);
    this.group.add(this.paving.mesh);
    const parts = shapes();
    const capacity = ghost ? 1 : MAX_PIECES;
    this.meshes = Object.fromEntries(
      SHAPES.map((type) => {
        const material = new MeshStandardMaterial({
          vertexColors: true,
          flatShading: true,
          roughness: 0.85,
          transparent: ghost,
          opacity: ghost ? 0.62 : 1,
        });
        const mesh = new InstancedMesh(parts[type].geometry, material, parts[type].count * capacity);
        mesh.count = 0;
        mesh.castShadow = !ghost;
        mesh.receiveShadow = !ghost;
        mesh.frustumCulled = false;
        if (ghost) mesh.renderOrder = 6;
        this.group.add(mesh);
        return [type, mesh];
      }),
    ) as unknown as Record<Shape, InstancedMesh<BufferGeometry, MeshStandardMaterial>>;
  }

  /**
   * Recoloca todas las piezas. Devuelve true mientras alguna siga apareciendo. `pulse` destaca una
   * con una fuerza entre 0 y 1.
   */
  draw(
    pieces: readonly PlacedPiece[],
    selected: PlacedPiece | null,
    now: number,
    pulse?: { piece: PlacedPiece; force: number },
  ): boolean {
    let growing = false;
    const paved: PavedSpot[] = [];
    const next = Object.fromEntries(SHAPES.map((shape) => [shape, 0])) as Record<Shape, number>;
    for (const piece of pieces) {
      const { type } = piece;
      const age = (now - piece.bornAt) / 1000;
      growing ||= age < POP_SECONDS && !reducedMotion.matches;
      // Por encima de 1 aclara: la pieza elegida brilla en ámbar.
      if (piece === selected) this.tint.setRGB(2.6, 1.7, 0.5);
      else this.tint.setRGB(1, 1, 1);
      const force = pulse?.piece === piece ? pulse.force : 0;
      if (force > 0) this.tint.setRGB(1 + 1.3 * force, 1 + 0.75 * force, 1 + 0.1 * force);
      const swell = reducedMotion.matches ? 1 : 1 + 0.16 * force;
      if (type === 'lurzorua') {
        const radiusM = pieceSpec(type, this.ground.wide).radius! * pop(age);
        paved.push({ x: piece.x, y: piece.y, radiusM, tint: this.tint.clone() });
        continue;
      }
      for (const shape of shapesOf(type)) {
        for (const matrix of this.parts(piece, shape, pop(age) * swell)) {
          this.meshes[shape].setMatrixAt(next[shape], matrix);
          this.meshes[shape].setColorAt(next[shape], this.tint);
          next[shape]++;
        }
      }
    }
    for (const shape of SHAPES) {
      const mesh = this.meshes[shape];
      mesh.count = next[shape];
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    this.paving.show(paved);
    return growing;
  }

  /** Tinte de la pieza fantasma: rojo suave si ahí no se puede colocar; apagada (`muted`), si es el suelo fuera del casco. */
  setValid(allowed: boolean, muted = false): void {
    const valid = allowed || muted;
    this.paving.mute(muted);
    for (const { material } of [...Object.values(this.meshes), this.paving.mesh]) {
      material.color.set(valid ? '#ffffff' : '#ff8f80');
      material.emissive.set(valid ? '#000000' : '#8a1f14');
    }
  }

  private parts(piece: Piece, shape: Shape, scale: number): Matrix4[] {
    const { helper, ground } = this;
    helper.rotation.set(0, 0, 0);
    if (shape === 'sastraka') return this.shrubs(piece, scale);
    if (shape === 'presa' || shape === 'horma') {
      ground.place(piece, helper.position);
      helper.rotation.y = -piece.angle;
      helper.scale.set(scale, scale, scale);
      helper.updateMatrix();
      return [helper.matrix.clone()];
    }
    const out: Matrix4[] = [];
    for (const { dx, dy, size, turn } of grove(groveRadius(ground))) {
      const spot = { x: piece.x + dx, y: piece.y + dy };
      if (Math.min(spot.x, spot.y) < 0 || Math.max(spot.x, spot.y) > 1) continue;
      if (ground.metresAt(spot) <= 0) continue; // Nada crece dentro del agua.
      ground.place(spot, helper.position);
      helper.rotation.set(0, turn, 0);
      helper.scale.setScalar(size * scale);
      helper.updateMatrix();
      out.push(helper.matrix.clone());
    }
    return out;
  }

  /** Matas donde los troncos tocan cada orilla: en un valle estrecho, más cerca del cauce que en el llano. */
  private shrubs(piece: Piece, scale: number): Matrix4[] {
    const { helper, ground } = this;
    const cos = Math.cos(piece.angle) / MODEL_SIZE;
    const sin = Math.sin(piece.angle) / MODEL_SIZE;
    const spot = (along: number, across: number): { x: number; y: number } => ({
      x: piece.x + (along * cos - across * sin) * scale,
      y: piece.y + (along * sin + across * cos) * scale,
    });
    const half = spanOf('presa') / 2;
    const logs = ground.place(piece, helper.position).y + LOGS[2].y;
    const bank = (end: number): number => {
      let along = half * 0.6;
      while (along < half && ground.place(spot(end * along, 0), helper.position).y < logs) along += half * 0.05;
      return end * along;
    };
    const banks = { [-1]: bank(-1), 1: bank(1) };
    return SHRUBS.flatMap(({ end, across, size, turn }) => {
      const at = spot(banks[end], across);
      if (Math.min(at.x, at.y) < 0 || Math.max(at.x, at.y) > 1 || ground.metresAt(at) <= 0) return [];
      ground.place(at, helper.position);
      helper.rotation.set(0, turn, 0);
      helper.scale.setScalar(size * scale);
      helper.updateMatrix();
      return [helper.matrix.clone()];
    });
  }
}

interface Spot {
  dx: number;
  dy: number;
  size: number;
  turn: number;
}

/** Árboles repartidos en espiral, con tamaños algo distintos. */
function grove(radius: number): Spot[] {
  return Array.from({ length: TREES }, (_, k) => {
    const r = radius * Math.sqrt((k + 0.4) / TREES);
    const angle = k * 2.39996;
    return {
      dx: r * Math.cos(angle),
      dy: r * Math.sin(angle),
      size: 0.85 + 0.35 * ((k * 0.618) % 1),
      turn: k,
    };
  });
}
