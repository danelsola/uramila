import { BufferAttribute, Color, CylinderGeometry, IcosahedronGeometry, Vector3, type BufferGeometry } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Árboles de las riberas vascas, a escala de maqueta: aliso (haltza), de copa ovalada y verde oscuro; fresno
 * (lizarra), más alto y abierto; y sauce (sahatsa), ancho, bajo y de un verde más claro.
 */
export type Species = 'haltza' | 'lizarra' | 'sahatsa';
export const SPECIES: readonly Species[] = ['haltza', 'lizarra', 'sahatsa'];

/** Alto del árbol más alto, en unidades de escena: de ahí para abajo las copas se mecen menos. */
export const TREE_HEIGHT = 0.18;

/** Bola de hojas: centro, radio a lo ancho y a lo alto. */
type Puff = readonly [x: number, y: number, z: number, wide: number, tall: number];
interface Tree {
  bark: string;
  trunk: number;
  /** Del verde de abajo, en sombra, al de la parte alta de la copa. */
  shade: string;
  light: string;
  puffs: readonly Puff[];
}
const TREE_OF: Record<Species, Tree> = {
  haltza: {
    bark: '#7C6248',
    trunk: 0.06,
    shade: '#4C7350',
    light: '#6F9A66',
    puffs: [[0, 0.094, 0, 0.041, 0.052], [0.017, 0.074, 0.012, 0.03, 0.03], [-0.015, 0.08, -0.013, 0.031, 0.034]],
  },
  lizarra: {
    bark: '#8E7A60',
    trunk: 0.075,
    shade: '#5F8A57',
    light: '#8DB277',
    puffs: [[0, 0.126, 0, 0.044, 0.044], [0.027, 0.102, 0.008, 0.034, 0.031], [-0.024, 0.106, 0.014, 0.033, 0.031], [-0.002, 0.1, -0.026, 0.033, 0.03]],
  },
  sahatsa: {
    bark: '#8A7350',
    trunk: 0.045,
    shade: '#7C9F68',
    light: '#ABC48A',
    puffs: [[0, 0.079, 0, 0.049, 0.038], [0.032, 0.056, 0.01, 0.031, 0.034], [-0.029, 0.058, 0.014, 0.031, 0.035], [0.002, 0.055, -0.032, 0.031, 0.034]],
  },
};

/** Irregularidad de la copa, igual en los vértices que comparten sitio: así la malla no se abre. */
const lumpy = ({ x, y, z }: Vector3, seed: number): number =>
  1 + 0.07 * Math.sin(5.1 * x + seed) * Math.cos(4.3 * z - seed) + 0.06 * Math.sin(4.7 * y + 2 * seed);

function paint(geometry: BufferGeometry, colorAt: (y: number) => Color): BufferGeometry {
  const plain = geometry.index ? geometry.toNonIndexed() : geometry;
  const position = plain.getAttribute('position');
  const colors = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) colorAt(position.getY(i)).toArray(colors, i * 3);
  plain.setAttribute('color', new BufferAttribute(colors, 3));
  return plain;
}

/** Tronco y copa de una especie en una sola malla, con el color en los vértices. */
export function treeGeometry(species: Species): BufferGeometry {
  const { bark, trunk, shade, light, puffs } = TREE_OF[species];
  const [dark, bright, mixed] = [new Color(shade), new Color(light), new Color()];
  const top = Math.max(...puffs.map(([, y, , , tall]) => y + tall));
  const base = Math.min(...puffs.map(([, y, , , tall]) => y - tall));
  const crown = puffs.map(([x, y, z, wide, tall], k) => {
    const ball = new IcosahedronGeometry(1, 1);
    const position = ball.getAttribute('position');
    const at = new Vector3();
    for (let i = 0; i < position.count; i++) {
      at.fromBufferAttribute(position, i);
      const size = lumpy(at, k + species.length);
      position.setXYZ(i, x + at.x * wide * size, y + at.y * tall * size, z + at.z * wide * size);
    }
    ball.computeVertexNormals();
    return paint(ball, (height) => mixed.lerpColors(dark, bright, Math.min(1, Math.max(0, (height - base) / (top - base)))));
  });
  const wood = new Color(bark);
  // El tronco baja un poco del suelo, para que no quede en el aire en una ladera.
  const stem = paint(new CylinderGeometry(0.006, 0.0095, trunk + 0.03, 6).translate(0, (trunk - 0.03) / 2, 0), () => wood);
  return mergeGeometries([stem, ...crown]);
}
