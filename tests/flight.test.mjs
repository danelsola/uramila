/** La trayectoria del vuelo de bienvenida, sin navegador. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { easeInOutCubic, mainCourse, planFlight } from '../src/scene/flight.ts';

const rivers = JSON.parse(readFileSync(new URL('../src/data/ibai-bideak.json', import.meta.url), 'utf8'));
const { items: towns } = JSON.parse(readFileSync(new URL('../public/data/municipios-euskadi.json', import.meta.url), 'utf8'));

const RAD = Math.PI / 180;
const HOME = 23.4;
const END = { turn: 0.7, tilt: 42 * RAD };
const STEPS = Array.from({ length: 121 }, (_, k) => k / 120);
const height = ({ radius, tilt }) => radius * Math.sin(tilt) - 0.1;
const near = (a, b, margin = 1e-9) => assert.ok(Math.abs(a - b) <= margin, `${a} no es ${b}`);

const winding = [[0.5, 0.5], [0.1, 0.4], [0.9, 0.6], [0.3, 0.55], [0.7, 0.45]];

test('el río se ordena de la cabecera a la salida, según el relieve', () => {
  const west = [[0.1, 0.4], [0.3, 0.55], [0.5, 0.5], [0.7, 0.45], [0.9, 0.6]];
  assert.deepEqual(mainCourse(winding, [], ({ x }) => 100 - 50 * x, 3800), west);
  assert.deepEqual(mainCourse(winding, [], ({ x }) => 50 * x, 3800), west.toReversed());
});

test('en un llano manda la red hidrográfica, y sin ella no hay río claro', () => {
  assert.deepEqual(mainCourse(winding, [[0.95, 0.62, 40, 0, 0.4]], () => 5, 3800)[0], [0.9, 0.6]);
  assert.equal(mainCourse(winding, [], () => 5, 3800), null);
  assert.equal(mainCourse([], [], () => 5, 3800), null);
  assert.equal(mainCourse([[0.5, 0.5], [0.55, 0.5]], [], ({ x }) => x * 1000, 3800), null);
});

test('la curva es cúbica, simétrica y acaba quieta', () => {
  assert.equal(easeInOutCubic(0), 0);
  assert.equal(easeInOutCubic(0.5), 0.5);
  assert.equal(easeInOutCubic(1), 1);
  assert.ok(1 - easeInOutCubic(0.99) < 1e-5);
});

test('en los 252 municipios: duración, giro, altura, distancia y aterrizaje', () => {
  for (const { id } of towns) {
    // El relieve de verdad se descarga; aquí basta con las dos pendientes posibles.
    for (const slope of [1, -1]) {
      const course = mainCourse(rivers[id] ?? [], [], ({ x, y }) => 500 + slope * 300 * (x + 0.37 * y), 3800);
      const { seconds, at } = planFlight({ course, top: 2.4 }, END);
      assert.ok(seconds >= 2.6 && seconds <= 3, `${id}: ${seconds} s`);
      const start = at(0, HOME);
      const sweep = Math.abs(start.turn - END.turn) / RAD;
      assert.ok(course ? sweep >= 34.9 && sweep <= 80.1 : sweep >= 50 && sweep <= 60, `${id}: gira ${sweep}°`);
      assert.ok(start.radius < HOME && start.tilt > END.tilt, `${id}: empieza más cerca y más alto`);
      let last = start;
      for (const t of STEPS) {
        const pose = at(t, HOME);
        assert.ok(height(pose) >= 2.4 + 3.8, `${id}: a ${height(pose)}`);
        assert.ok(pose.radius >= 12 && pose.radius <= HOME, `${id}: a ${pose.radius} del centro`);
        assert.ok(Math.abs(pose.x) < 4.2 && Math.abs(pose.z) < 4.2, `${id}: mira fuera de la maqueta`);
        // Ni tirones ni marcha atrás: a 60 imágenes por segundo, menos de grado y medio y de un tercio de unidad.
        const turned = (pose.turn - last.turn) * Math.sign(END.turn - start.turn);
        assert.ok(turned >= -1e-9 && turned < 2 * RAD, `${id}: salto de ${turned / RAD}°`);
        assert.ok(Math.hypot(pose.x - last.x, pose.z - last.z) < 0.33, `${id}: la mirada salta`);
        last = pose;
      }
      const landed = at(1, HOME);
      near(landed.turn, END.turn);
      near(landed.tilt, END.tilt);
      near(landed.radius, HOME);
      near(landed.x, 0);
      near(landed.z, 0);
    }
  }
});

test('empieza sobre la cabecera y mira río abajo cuando el encuadre lo permite', () => {
  // Río de norte a sur, con el encuadre desde el noreste: aguas arriba queda a 45°.
  const course = [[0.5, 0.05], [0.5, 0.5], [0.5, 0.95]];
  const start = planFlight({ course, top: 2 }, { turn: 135 * RAD, tilt: 42 * RAD }).at(0, HOME);
  near(start.turn, 180 * RAD, 1e-6); // La cámara, al norte.
  assert.ok(start.z < -1.5, `mira al tramo alto: ${start.z}`);
});

test('un relieve muy alto o una pantalla muy próxima no acercan la cámara al suelo', () => {
  const tall = planFlight({ course: null, top: 9 }, END);
  for (const t of STEPS) assert.ok(height(tall.at(t, HOME)) >= 12.8);
  assert.ok(planFlight({ course: null, top: 1 }, END).at(0, 13).radius >= 12);
});

test('al cerrar la portada sale de donde está la cámara, sin corte y sin ir y volver', () => {
  const from = { turn: END.turn + 2 * Math.PI - 1.2, tilt: 0.75, radius: 21, x: 0.3, z: -0.2 };
  const { at } = planFlight({ course: [[0.1, 0.1], [0.9, 0.9]], top: 2 }, END, from);
  const start = at(0, HOME);
  near(Math.cos(start.turn), Math.cos(from.turn));
  near(Math.sin(start.turn), Math.sin(from.turn));
  for (const key of ['tilt', 'radius', 'x', 'z']) near(start[key], from[key]);
  let last = start;
  for (const t of STEPS) {
    const pose = at(t, HOME);
    assert.ok(pose.turn >= last.turn - 1e-9 && pose.turn - last.turn < 2 * RAD);
    assert.ok(Math.abs(pose.radius - last.radius) < 0.4 && Math.hypot(pose.x - last.x, pose.z - last.z) < 0.33);
    last = pose;
  }
  near(last.radius, HOME);
});
