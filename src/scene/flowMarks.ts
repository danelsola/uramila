import {
  CanvasTexture,
  Group,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  SRGBColorSpace,
  type PerspectiveCamera,
} from 'three';
import { COLORS, reducedMotion } from '../config/app';
import type { Crossing } from '../sim/course';
import type { GroundSurface } from '../terrain/ground';

/** Lado de la marca en unidades de escena y, de lejos, en píxeles como mínimo. */
const SIZE = 0.62;
const MIN_PX = 30;
/** Hueco entre el borde de la maqueta y la marca, en partes de su lado. */
const GAP = 0.62;
const FADE_SECONDS = 0.9;

export interface FlowMarks {
  group: Group;
  /** Ajusta el tamaño a la cámara. Bajo la portada no se ven. */
  update: (camera: PerspectiveCamera, viewHeight: number, shown: boolean) => void;
  /** Aparecen o se desvanecen poco a poco. Devuelve true mientras cambian. */
  fade: (visible: boolean, dt: number) => boolean;
}

/** Dos trazos en ángulo, el de atrás más tenue, con el azul y el halo crema del rótulo del río. Señalan a la derecha. */
export function chevrons(): CanvasTexture {
  const px = 128;
  const canvas = Object.assign(document.createElement('canvas'), { width: px, height: px });
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.lineCap = ctx.lineJoin = 'round';
    for (const [x, alpha] of [[34, 0.5], [66, 1]]) {
      const stroke = (width: number, color: string): void => {
        ctx.lineWidth = width;
        ctx.strokeStyle = color;
        ctx.beginPath();
        ctx.moveTo(x, 34);
        ctx.lineTo(x + 28, 64);
        ctx.lineTo(x, 94);
        ctx.stroke();
      };
      ctx.globalAlpha = alpha;
      stroke(20, COLORS.halo);
      stroke(11, COLORS.riverLabel);
    }
  }
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}

/** Marcas tumbadas junto al corte de la maqueta, por fuera, donde el río principal entra y sale. */
export function createFlowMarks(ground: GroundSurface, crossings: readonly Crossing[]): FlowMarks {
  const group = new Group();
  const map = chevrons();
  const material = new MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false, opacity: 0 });
  const marks = crossings.map((crossing) => {
    const mesh = new Mesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), material);
    const edge = ground.place(crossing);
    edge.y += 0.05;
    mesh.rotation.y = -Math.atan2(crossing.dy, crossing.dx);
    mesh.renderOrder = 4;
    group.add(mesh);
    return { mesh, edge, crossing };
  });
  group.visible = false;

  let seen = 0;
  return {
    group,
    update: (camera, viewHeight, shown) => {
      group.visible = shown && seen > 0;
      if (!group.visible) return;
      const perPixel = (2 * Math.tan(MathUtils.degToRad(camera.fov / 2))) / viewHeight;
      for (const { mesh, edge, crossing } of marks) {
        const size = Math.max(SIZE, MIN_PX * perPixel * camera.position.distanceTo(edge));
        // Fuera del bloque: antes de entrar o después de salir.
        const away = (crossing.kind === 'out' ? 1 : -1) * GAP * size;
        mesh.scale.setScalar(size);
        mesh.position.set(edge.x + crossing.dx * away, edge.y, edge.z + crossing.dy * away);
      }
    },
    fade: (visible, dt) => {
      const goal = visible ? 1 : 0;
      if (marks.length === 0 || seen === goal) return false;
      const step = reducedMotion.matches ? 1 : dt / FADE_SECONDS;
      seen = goal > seen ? Math.min(1, seen + step) : Math.max(0, seen - step);
      material.opacity = 0.9 * seen * seen * (3 - 2 * seen);
      return true;
    },
  };
}
