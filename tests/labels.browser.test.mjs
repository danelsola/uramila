/** En el Chrome instalado (véase `browser.mjs`): rótulos de los pueblos vecinos, sin solapes, y flechas del borde. */
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { launch, PC as DESKTOP, PHONE as MOBILE } from './browser.mjs';

// Sin vuelo de bienvenida: aquí solo importa el encuadre.
const [PC, PHONE] = [DESKTOP, MOBILE].map((device) => ({ ...device, reducedMotion: 'reduce' }));

let chrome;
let missing = false;
before(async () => {
  chrome = await launch();
  if (!chrome) missing = 'No hay Chrome instalado';
});
after(() => chrome?.close());

const still = (page) =>
  page.waitForFunction(() => {
    const labels = window.ibaiari?.world()?.labels?.group;
    return labels?.visible && !window.ibaiari.rig.isFlying() && labels.children[0].material.opacity > 0.99;
  });

/** Rótulos a la vista, con su recuadro en píxeles. Los que no llevan punto ni son el río son los vecinos. */
const labels = (page) =>
  page.evaluate(() => {
    const { camera, world } = window.ibaiari;
    const { clientWidth: width, clientHeight: height } = document.querySelector('#maketa');
    const perPixel = (2 * Math.tan((camera.fov * Math.PI) / 360)) / height;
    return world().labels.group.children.map((sprite) => {
      const { x, y } = sprite.position.clone().project(camera);
      const [w, h] = [sprite.scale.x / perPixel, sprite.scale.y / perPixel];
      const [left, top] = [((x + 1) / 2) * width - w / 2, ((1 - y) / 2) * height - h / 2];
      return { name: sprite.name, seen: sprite.visible, opacity: sprite.material.opacity, left, top, right: left + w, bottom: top + h };
    });
  });

const assertClear = (all, where) => {
  const seen = all.filter((label) => label.seen);
  seen.forEach((a, k) => {
    for (const b of seen.slice(k + 1)) {
      const apart = a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top;
      assert.ok(apart, `${where}: ${a.name} pisa ${b.name}`);
    }
  });
};

/** Flechas del borde: dónde están, en fracción del lado, y hacia dónde señalan. */
const arrows = (page) =>
  page.evaluate(() => {
    const flow = window.ibaiari.world().flow?.group;
    if (!flow) return null;
    return flow.children.map(({ position, rotation }) => ({
      seen: flow.visible,
      x: position.x / 10 + 0.5,
      y: position.z / 10 + 0.5,
      dx: Math.cos(rotation.y),
      dy: -Math.sin(rotation.y),
    }));
  });

describe('rótulos de vecinos y flechas', { concurrency: 2 }, () => {
  for (const [held, device] of [['PC', PC], ['móvil', PHONE]]) {
    test(`en ${held}, los vecinos salen más discretos que el pueblo y sin pisarse`, async (t) => {
      if (missing) return t.skip(missing);
      for (const [id, expected] of [['abaltzisketa', ['Amezketa']], ['beasain', ['Lazkao']], ['pasaia', ['Lezo', 'Errenteria']]]) {
        const { context, page, errors } = await chrome.visit(device, `?herria=${id}`);
        await still(page);
        const all = await labels(page);
        const [main] = all;
        assert.ok(main.seen && main.name.startsWith('• '));
        for (const name of expected) {
          const label = all.find((one) => one.name === name);
          assert.ok(label, `${id}: falta ${name}`);
          assert.ok(label.opacity < main.opacity);
          if (held === 'PC') assert.ok(label.seen, `${id}: ${name} no se ve`);
        }
        assertClear(all, id);
        assert.deepEqual(errors, []);
        await context.close();
      }
    });

    test(`en ${held}, al girar y alejar la cámara tampoco se pisan, y el principal no se quita`, async (t) => {
      if (missing) return t.skip(missing);
      // Con cuatro vecinos, el encuadre más cargado de los que hay.
      const { context, page, errors } = await chrome.visit(device, '?herria=tolosa');
      await still(page);
      for (let k = 0; k < 8; k++) {
        await page.keyboard.press(k % 4 === 3 ? '-' : 'ArrowRight');
        await page.waitForTimeout(250);
        const all = await labels(page);
        assert.ok(all[0].seen);
        assertClear(all, `giro ${k}`);
      }
      assert.deepEqual(errors, []);
      await context.close();
    });

    test(`en ${held}, Abaltzisketa enseña por dónde entra el agua aunque no tenga río con nombre`, async (t) => {
      if (missing) return t.skip(missing);
      const { context, page, errors } = await chrome.visit(device, '?herria=abaltzisketa');
      await still(page);
      await page.waitForFunction(() => window.ibaiari.world().flow?.group.visible);
      const marks = await arrows(page);
      assert.equal(marks.length, 2);
      for (const { seen, x, y, dx, dy } of marks) {
        assert.ok(seen);
        assert.ok(x > 1 || y > 1, 'va por fuera, en los bordes este y sur');
        assert.ok(dx * (0.5 - x) + dy * (0.5 - y) > 0, 'señala hacia dentro');
      }
      assert.deepEqual(errors, []);
      await context.close();
    });
  }

  for (const [held, device] of [['PC', PC], ['móvil', PHONE]]) {
    test(`en ${held}, Usurbil, en una ría llana, enseña por dónde entra el Oria y por dónde sale`, async (t) => {
      if (missing) return t.skip(missing);
      const { context, page, errors } = await chrome.visit(device, '?herria=usurbil', true, null, null, 'oria');
      await still(page);
      await page.waitForFunction(() => window.ibaiari.world().flow?.group.visible);
      const marks = await arrows(page);
      assert.equal(marks.length, 2, JSON.stringify(marks));
      const [into, out] = marks;
      assert.ok(into.seen && into.x > 1 && into.dx < -0.5, 'entra por el este');
      assert.ok(out.seen && out.x < 0 && out.dx < -0.5, 'sale por el oeste');
      assert.deepEqual(errors, []);
      await context.close();
    });
  }

  test('los nombres de los vecinos cambian con el idioma', async (t) => {
    if (missing) return t.skip(missing);
    const { context, page, errors } = await chrome.visit(PC, '?herria=ortuella');
    await still(page);
    const names = async () => (await labels(page)).map(({ name }) => name);
    assert.ok((await names()).includes('Abanto Zierbena'));
    await page.click('[data-lang="es"]');
    const spanish = await names();
    assert.ok(spanish.includes('Abanto Zierbena / Abanto y Ciérvana'), spanish.join(', '));
    assertClear(await labels(page), 'ortuella');
    assert.deepEqual(errors, []);
    await context.close();
  });

  test('también en la costa: Elantxobe lleva la de su entrada, e Ispaster, sin entradas, ninguna', async (t) => {
    if (missing) return t.skip(missing);
    for (const [id, count] of [['elantxobe', 1], ['ispaster', undefined]]) {
      const { context, page } = await chrome.visit(PC, `?herria=${id}`, true, null, null, true);
      await still(page);
      assert.equal((await arrows(page))?.length, count, id);
      await context.close();
    }
  });
});
