import {
  BoxGeometry,
  BufferAttribute,
  Color,
  CylinderGeometry,
  DynamicDrawUsage,
  Group,
  IcosahedronGeometry,
  InstancedBufferAttribute,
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
import { waterClock } from '../water/sea';
import type { Footprint } from '../overlays/overlays';
import { AT_REST, type Life } from './alive';
import { DUST_SECONDS, dropHeight, isGrowing, LANDING, shrubSize, spread, treeSize } from './birth';
import { createDust, type Dust } from './dust';
import { createFoam, type Foam } from './foam';
import { createPaving, type PavedSpot, type Paving } from './paving';
import { grove, plantAt, TREES } from './grove';
import { SPECIES, treeGeometry, TREE_HEIGHT, type Species } from './trees';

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
const onMap = ({ x, y }: { x: number; y: number }): boolean => Math.min(x, y) >= 0 && Math.max(x, y) <= 1;
/** Sitio libre de casas que pide cada árbol a su alrededor, en metros, y dónde se mira. */
const CROWN_M = 13;
const NEAR = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]] as const;
/** Balanceo de las copas con la corriente: lo que se tumban y lo que oscilan, en unidades de escena por árbol. */
const LEAN = 0.03;
const ROCK = 0.018;
/** Alto de la espuma contra el muro y ancho de la que derrama la presa. */
const SPLASH = 0.085;
const SPILL = 0.034;
/** Color por el que se multiplica el suelo permeable ya empapado: medio tono más oscuro. */
const SOAKED = new Color(0.62, 0.7, 0.72);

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
/** Mallas: una por especie de árbol, la presa, sus matas, que siguen el terreno de cada orilla, y el muro. */
type Shape = Species | Exclude<SolidType, 'basoa'> | 'sastraka';
const SHAPES: readonly Shape[] = [...SPECIES, 'presa', 'sastraka', 'horma'];
const SHAPES_OF: Record<SolidType, readonly Shape[]> = { basoa: SPECIES, presa: ['presa', 'sastraka'], horma: ['horma'] };
const isTree = (shape: Shape): shape is Species => (SPECIES as readonly Shape[]).includes(shape);

/**
 * ¿Ocupa la pieza un punto del mapa? `margin` va en fracción del lado. El bosque y el suelo permeable no quitan
 * ninguna casa: uno crece donde no las hay y el otro se extiende entre ellas.
 */
export function covers(piece: Piece, x: number, y: number, margin: number): boolean {
  const dx = x - piece.x;
  const dy = y - piece.y;
  if (piece.type === 'lurzorua' || piece.type === 'basoa') return false;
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
    haltza: { count: TREES / SPECIES.length, geometry: treeGeometry('haltza') },
    lizarra: { count: TREES / SPECIES.length, geometry: treeGeometry('lizarra') },
    sahatsa: { count: TREES / SPECIES.length, geometry: treeGeometry('sahatsa') },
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

/** Las copas se mecen con el agua y los troncos no se mueven de su sitio: lo hace la GPU con lo que empuja a cada árbol. */
function swaying(material: MeshStandardMaterial, geometry: BufferGeometry, capacity: number): InstancedBufferAttribute {
  const push = new InstancedBufferAttribute(new Float32Array(capacity * 2), 2);
  push.setUsage(DynamicDrawUsage);
  geometry.setAttribute('push', push);
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = waterClock;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        uniform float uTime;
        attribute vec2 push;`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float bend = clamp(position.y / ${TREE_HEIGHT}, 0.0, 1.0);
        float beat = sin(uTime * 3.1 + instanceMatrix[3].x * 9.0 + instanceMatrix[3].z * 7.0);
        vec3 blown = vec3(push.x, 0.0, push.y) * bend * bend * (${LEAN} + ${ROCK} * beat);
        // De la escena al árbol, que va girado y a escala.
        transformed += blown * mat3(instanceMatrix) / max(1e-6, dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz));`,
      );
  };
  return push;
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
  private readonly push: Record<Species, InstancedBufferAttribute>;
  /** Huella de las casas: donde haya una no crece ningún árbol. Llega después que el relieve. */
  private town: Footprint | null = null;
  private readonly foam: Foam | null;
  private readonly dust: Dust | null;
  /** La última pieza que levantó polvo. */
  private dusty: PlacedPiece | null = null;
  /** No se puede poner donde está: se enseña entera, en rojo, aunque sus árboles caigan en casas. */
  private denied = false;
  private readonly ground: GroundSurface;
  private readonly helper = new Object3D();
  private readonly tint = new Color();
  private readonly shade = new Color();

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
    this.push = Object.fromEntries(
      SPECIES.map((species) => {
        const { geometry, material } = this.meshes[species];
        return [species, swaying(material, geometry, parts[species].count * capacity)];
      }),
    ) as Record<Species, InstancedBufferAttribute>;
    this.foam = ghost ? null : createFoam();
    this.dust = ghost ? null : createDust(ground);
    if (this.foam && this.dust) this.group.add(this.foam.mesh, this.dust.mesh);
  }

  setTown(footprint: Footprint): void {
    this.town = footprint;
  }

  /** Dónde actúa el suelo permeable, celda a celda; null si en todo su círculo. */
  setSealed(cells: Uint8Array | null): void {
    this.paving.setSealed(cells);
  }

  /**
   * Recoloca todas las piezas. Devuelve true mientras alguna siga apareciendo. `pulse` destaca
   * algunas con una fuerza entre 0 y 1, y `lifeOf` dice qué le hace el agua a cada una.
   */
  draw(
    pieces: readonly PlacedPiece[],
    selected: PlacedPiece | null,
    now: number,
    pulse?: { pieces: readonly PlacedPiece[]; force: number },
    lifeOf: (piece: PlacedPiece) => Life = () => AT_REST,
  ): boolean {
    const still = reducedMotion.matches;
    let growing = false;
    this.foam?.clear();
    const paved: PavedSpot[] = [];
    const next = Object.fromEntries(SHAPES.map((shape) => [shape, 0])) as Record<Shape, number>;
    for (const piece of pieces) {
      const { type } = piece;
      const age = (now - piece.bornAt) / 1000;
      growing ||= isGrowing(type, age, still);
      const life = lifeOf(piece);
      // Por encima de 1 aclara: la pieza elegida brilla en ámbar.
      if (piece === selected) this.tint.setRGB(2.6, 1.7, 0.5);
      else this.tint.setRGB(1, 1, 1);
      const force = pulse?.pieces.includes(piece) ? pulse.force : 0;
      if (force > 0) this.tint.setRGB(1 + 1.3 * force, 1 + 0.75 * force, 1 + 0.1 * force);
      const swell = still ? 1 : 1 + 0.16 * force;
      if (type === 'lurzorua') {
        const { radius, wave } = spread(age, still);
        const radiusM = pieceSpec(type, this.ground.wide).radius! * radius;
        const tint = this.tint.clone().multiply(this.shade.setRGB(1, 1, 1).lerp(SOAKED, life.force));
        paved.push({ x: piece.x, y: piece.y, radiusM, tint, wave });
        continue;
      }
      if (type !== 'basoa') {
        this.lather(piece, type, life.force);
        growing = this.puff(piece, type, age, still) || growing;
      }
      for (const shape of SHAPES_OF[type]) {
        for (const matrix of this.parts(piece, shape, swell, age, still)) {
          if (isTree(shape)) {
            const push = still ? 0 : life.force;
            this.push[shape].setXY(next[shape], life.east * push, life.south * push);
          }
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
    for (const push of Object.values(this.push)) push.needsUpdate = true;
    // Quitada con el polvo aún en el aire: se va con ella.
    if (this.dusty && this.dust && !pieces.includes(this.dusty)) this.dust.mesh.visible = false;
    this.paving.show(paved);
    return growing;
  }

  /** Tinte de la pieza fantasma: rojo suave si ahí no se puede colocar; apagada (`muted`), si es el suelo fuera del casco. */
  setValid(allowed: boolean, muted = false): void {
    const valid = allowed || muted;
    this.denied = !valid;
    this.paving.mute(muted);
    // Donde no se puede poner se ve el círculo entero: recortado, en el campo no quedaría nada que ver.
    this.paving.trim(allowed);
    for (const { material } of [...Object.values(this.meshes), this.paving.mesh]) {
      material.color.set(valid ? '#ffffff' : '#ff8f80');
      material.emissive.set(valid ? '#000000' : '#8a1f14');
    }
  }

  /** Halo de polvo de la presa o el muro que acaba de caer. Devuelve true mientras quede. */
  private puff(piece: PlacedPiece, type: 'presa' | 'horma', age: number, still: boolean): boolean {
    if (!this.dust || still || age >= LANDING + DUST_SECONDS) {
      if (this.dusty === piece && this.dust) this.dust.mesh.visible = false;
      return false;
    }
    if (this.dusty !== piece) this.dust.raise(piece, spanOf(type));
    this.dusty = piece;
    return this.dust.show(age);
  }

  /** Espuma de una presa que rebosa, por los dos lados de su coronación, o del agua que choca con un muro. */
  private lather(piece: PlacedPiece, type: 'presa' | 'horma', force: number): void {
    if (!this.foam || force === 0) return;
    const { helper, ground } = this;
    ground.place(piece, helper.position);
    if (type === 'horma') {
      const away = piece.side * 0.034;
      helper.position.x -= Math.sin(piece.angle) * away;
      helper.position.z += Math.cos(piece.angle) * away;
      helper.rotation.set(0, -piece.angle, 0);
      helper.scale.set(spanOf(type), SPLASH, 1);
      helper.updateMatrix();
      this.foam.add(helper.matrix, force);
      return;
    }
    helper.position.y += LOGS[2].y + LOGS[2].radius + 0.002;
    helper.scale.set(spanOf(type) * 0.92, SPILL, 1);
    for (const side of [-1, 1]) {
      // Tumbada sobre el tronco y algo caída hacia fuera.
      helper.rotation.set((side * Math.PI) / 1.7, -piece.angle, 0, 'YXZ');
      helper.updateMatrix();
      this.foam.add(helper.matrix, force);
    }
    helper.rotation.order = 'XYZ';
  }

  private parts(piece: Piece, shape: Shape, scale: number, age: number, still: boolean): Matrix4[] {
    const { helper, ground } = this;
    helper.rotation.set(0, 0, 0);
    if (shape === 'sastraka') return this.shrubs(piece, scale * shrubSize(age, still));
    if (shape === 'presa' || shape === 'horma') {
      ground.place(piece, helper.position);
      helper.position.y += dropHeight(age, still);
      helper.rotation.y = -piece.angle;
      helper.scale.set(scale, scale, scale);
      helper.updateMatrix();
      return [helper.matrix.clone()];
    }
    const out: Matrix4[] = [];
    const radius = groveRadius(ground);
    const kind = SPECIES.indexOf(shape as Species);
    for (const [k, { dx, dy, size, turn }] of grove(radius).entries()) {
      if (k % SPECIES.length !== kind) continue;
      const grown = treeSize(k, TREES, age, still);
      if (grown === 0) continue;
      const own = { x: piece.x + dx, y: piece.y + dy };
      const spot = this.denied ? own : plantAt(own, radius, (at) => this.isFree(at));
      // Fuera de la maqueta, ni siquiera la silueta.
      if (!spot || !onMap(spot)) continue;
      ground.place(spot, helper.position);
      helper.rotation.set(0, turn, 0);
      helper.scale.setScalar(size * scale * grown);
      helper.updateMatrix();
      out.push(helper.matrix.clone());
    }
    return out;
  }

  /** ¿Puede crecer un árbol ahí? Ni dentro del agua ni en una casa ni pegado a ella. */
  private isFree({ x, y }: { x: number; y: number }): boolean {
    if (!onMap({ x, y }) || this.ground.metresAt({ x, y }) <= 0) return false;
    if (!this.town) return true;
    const { pixels, size } = this.town;
    const reach = CROWN_M / this.ground.sideM;
    return NEAR.every(([i, j]) => {
      const col = Math.floor((x + i * reach) * size);
      const row = Math.floor((y + j * reach) * size);
      return col < 0 || row < 0 || col >= size || row >= size || !pixels[row * size + col];
    });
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
