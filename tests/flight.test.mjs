/** La trayectoria del vuelo de bienvenida, sin navegador. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { CLEARANCE, easeInOutCubic, eyeOf, LEAD, mainCourse, planFlight, RISE, toEdges } from '../src/scene/flight.ts';

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const rivers = read('../src/data/ibai-bideak.json');
const inlets = read('../src/data/ibai-sarrerak.json');
const { items: towns } = read('../public/data/municipios-euskadi.json');

const RAD = Math.PI / 180;
const PC = { turn: 0.7, tilt: 42 * RAD, radius: 19, aspect: 1.6 };
const PHONE = { ...PC, radius: 48, aspect: 390 / 844 };
const STEPS = Array.from({ length: 241 }, (_, k) => k / 240);
/** El vuelo desde que está sobre la cabecera, con `u` de 0 a 1 en el tramo del río: antes van la vista general y el zoom. */
const along = ({ seconds, at }) => (u) => at((LEAD + u * (seconds - LEAD)) / seconds);
/** Fin del acercamiento, medido en ese tramo. */
const OVER = 0.09;
const near = (a, b, margin = 1e-9) => assert.ok(Math.abs(a - b) <= margin, `${a} no es ${b}`);
const flat = () => 0.2;
/** Laderas empinadas a los dos lados de un río que va de oeste a este por el centro. */
const gorge = (x, z) => Math.min(2.6, 0.3 + 1.4 * Math.abs(z));

/** Distancia de un punto de la escena al río. */
const awayFrom = (course, { x, z }) => {
  let best = Infinity;
  for (let k = 1; k < course.length; k++) {
    const [a, b] = [course[k - 1], course[k]].map(([u, v]) => [(u - 0.5) * 10, (v - 0.5) * 10]);
    const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
    const part = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[1]) * dz) / Math.max(1e-9, dx * dx + dz * dz)));
    best = Math.min(best, Math.hypot(a[0] + part * dx - x, a[1] + part * dz - z));
  }
  return best;
};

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

test('el recorrido llega hasta por donde entra y sale el río, si está cerca', () => {
  const course = [[0.1, 0.5], [0.9, 0.5]];
  assert.deepEqual(toEdges(course, [[0, 0.52, 90, 1, 0.48]]), [[0, 0.52], ...course, [1, 0.48]]);
  assert.deepEqual(toEdges(course, [[0.5, 0, 90, 0.5, 1]]), course);
  assert.deepEqual(toEdges(course, [[0, 0.52, 90, null, null]]), [[0, 0.52], ...course]);
});

test('la curva es cúbica, simétrica y acaba quieta', () => {
  assert.equal(easeInOutCubic(0), 0);
  assert.equal(easeInOutCubic(0.5), 0.5);
  assert.equal(easeInOutCubic(1), 1);
  assert.ok(1 - easeInOutCubic(0.99) < 1e-5);
});

test('va sobre el cauce, río abajo y mirando a un tramo de más adelante', () => {
  const course = [[0.05, 0.5], [0.3, 0.44], [0.55, 0.55], [0.75, 0.47], [0.97, 0.5]];
  for (const [end, reach] of [[{ ...PC, turn: -Math.PI / 2 }, 1.2], [{ ...PHONE, turn: -Math.PI / 2 }, 0.2]]) {
    const at = along(planFlight({ course, top: 1, heightAt: flat }, end));
    let last = -Infinity;
    for (const t of STEPS.filter((t) => t > OVER && t < RISE)) {
      const pose = at(t);
      const eye = eyeOf(pose);
      assert.ok(awayFrom(course, eye) < 0.9, `a ${awayFrom(course, eye)} del río en ${t}`);
      assert.ok(awayFrom(course, pose) < 1.2, `mira a ${awayFrom(course, pose)} del río en ${t}`);
      assert.ok(eye.x > last - 1e-6 && pose.x > eye.x + 1.5, `no avanza hacia delante en ${t}`);
      last = eye.x;
    }
    assert.ok(eyeOf(at(OVER)).x < -3.2 && last > reach, `recorre el valle: hasta ${last}`);
  }
});

test('se adapta al relieve: ni toca las laderas ni baja a ras del agua', () => {
  // El encuadre queda a contracorriente y de lado: en la vuelta, la cámara sale del cauce y cruza las laderas.
  for (const turn of [0, 1.2, Math.PI / 2, 2.6]) {
    for (const end of [{ ...PC, turn }, { ...PHONE, turn }]) {
      const { at } = planFlight({ course: [[0.02, 0.5], [0.98, 0.5]], top: 2.6, heightAt: gorge }, end);
      for (const t of STEPS) {
        const { x, y, z } = eyeOf(at(t));
        if (Math.max(Math.abs(x), Math.abs(z)) > 5) continue;
        for (const [dx, dz] of [[0, 0], [0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]]) {
          assert.ok(y - gorge(x + dx, z + dz) >= CLEARANCE - 0.03, `a ${y - gorge(x + dx, z + dz)} de la ladera en ${t}`);
        }
      }
    }
  }
  const [low, high] = [0.2, 1.4].map((height) => eyeOf(along(planFlight({ course: [[0, 0.5], [1, 0.5]], top: 2, heightAt: () => height }, PC))(0.3)).y);
  near(high - low, 1.2, 0.01);
});

test('en el último tramo se eleva y se abre hasta el encuadre', () => {
  const at = along(planFlight({ course: [[0, 0.5], [1, 0.5]], top: 1, heightAt: flat }, PC));
  assert.ok(RISE >= 0.7 && RISE <= 0.75);
  const low = at(RISE);
  assert.ok(low.radius < 6, `sigue bajo hasta el despegue: ${low.radius}`);
  let last = eyeOf(low).y;
  for (const t of STEPS.filter((t) => t > RISE)) {
    const { y } = eyeOf(at(t));
    assert.ok(y >= last - 1e-6, `baja en ${t}`);
    last = y;
  }
});

test('en los 252 municipios, en PC y móvil: duración, suavidad y aterrizaje exacto', () => {
  const heightAt = (x, z) => 0.7 + 0.6 * Math.sin(1.3 * x) * Math.cos(1.1 * z);
  for (const { id } of towns) {
    // El relieve de verdad se descarga; aquí basta con las dos pendientes posibles.
    for (const slope of [1, -1]) {
      const doors = inlets[id] ?? [];
      const course = mainCourse(rivers[id] ?? [], doors, ({ x, y }) => 500 + slope * 300 * (x + 0.37 * y), 3800);
      for (const end of [PC, PHONE]) {
        const { seconds, at } = planFlight({ course: course && toEdges(course, doors), top: 2.4, heightAt }, end);
        assert.ok(seconds >= 4 && seconds <= 4.5, `${id}: ${seconds} s`);
        let last = at(0);
        for (const t of STEPS.slice(1)) {
          const pose = at(t);
          const degrees = (Math.abs(pose.turn - last.turn) / RAD) * (240 / seconds);
          assert.ok(degrees < 145, `${id}: gira a ${degrees}° por segundo`);
          assert.ok(pose.tilt > 20 * RAD && pose.tilt < 80 * RAD, `${id}: inclinación de ${pose.tilt / RAD}°`);
          assert.ok(Math.max(Math.abs(pose.x), Math.abs(pose.z)) < 5.9, `${id}: mira fuera de la maqueta`);
          assert.ok(pose.radius <= 1.1 * end.radius + 1e-6 && Math.abs(pose.radius / last.radius - 1) < 0.06, `${id}: salto de distancia`);
          last = pose;
        }
        near(Math.cos(last.turn), Math.cos(end.turn));
        near(Math.sin(last.turn), Math.sin(end.turn));
        near(last.tilt, end.tilt);
        near(last.radius, end.radius);
        near(last.x, 0);
        near(last.z, 0);
      }
    }
  }
});

test('sin río claro, el barrido suave sobre el valle, lejos del suelo', () => {
  const { seconds, at } = planFlight({ course: null, top: 9, heightAt: () => 9 }, PC);
  assert.ok(seconds >= 4 && seconds <= 4.5);
  near((at(0).turn - PC.turn) / RAD, 55, 1e-6);
  for (const t of STEPS) {
    assert.ok(eyeOf(at(t)).y >= 12.6);
    assert.deepEqual([at(t).x, at(t).z], [0, 0]);
  }
  const low = planFlight({ course: null, top: 1, heightAt: () => 1 }, { ...PC, radius: 13 });
  assert.ok(STEPS.every((t) => low.at(t).radius >= 12 - 1e-9));
});

test('arranca con el pueblo entero a la vista, quieto, y baja a la cabecera antes de seguir el río', () => {
  const course = [[0.05, 0.5], [0.3, 0.44], [0.55, 0.55], [0.75, 0.47], [0.97, 0.5]];
  for (const base of [PC, PHONE]) {
    // Con el encuadre mirando río abajo, de lado y a contracorriente.
    for (const turn of [-Math.PI / 2, 0.4, Math.PI / 2]) {
      const end = { ...base, turn };
      const { seconds, at } = planFlight({ course, top: 1, heightAt: flat }, end);
      const first = at(0);
      assert.deepEqual([first.x, first.z], [0, 0], 'mira al centro de la maqueta');
      assert.ok(first.radius >= end.radius && first.radius <= 1.2 * end.radius, 'tan lejos como el encuadre, o algo más');
      near(first.tilt, end.tilt);
      for (const t of STEPS.filter((t) => t * seconds < 0.39)) {
        const [a, b] = [eyeOf(first), eyeOf(at(t))];
        assert.ok(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < 1e-6, `se mueve a los ${t * seconds} s`);
      }
      // Se acerca siempre, sin rebotes, y a los 1,4 s está baja y sobre la cabecera.
      let last = first;
      for (const t of STEPS.filter((t) => t * seconds >= 0.4 && t * seconds <= 1.35)) {
        assert.ok(at(t).radius <= last.radius + 1e-6, `se aleja a los ${t * seconds} s`);
        last = at(t);
      }
      const low = at(1.4 / seconds);
      assert.ok(low.radius < 0.45 * first.radius, `queda a ${low.radius}`);
      assert.ok(eyeOf(low).x < -3 && awayFrom(course, eyeOf(low)) < 0.9, 'está sobre la cabecera');
    }
  }
});

test('del acercamiento al río no hay parón ni tirón', () => {
  const plan = planFlight({ course: [[0, 0.5], [1, 0.5]], top: 1, heightAt: flat }, { ...PC, turn: -Math.PI / 2 });
  const speed = (seconds) => (eyeOf(plan.at((seconds + 0.02) / plan.seconds)).x - eyeOf(plan.at((seconds - 0.02) / plan.seconds)).x) / 0.04;
  const cruise = speed(2);
  assert.ok(cruise > 1);
  for (let s = 1.3; s < 2; s += 0.05) assert.ok(speed(s) > 0.6 * cruise && speed(s) < 2.5 * cruise, `${speed(s)} a los ${s} s`);
});
