/** El botón «sin piezas»: mantenerlo, tocarlo o usar el teclado. Sin navegador. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { connectHold, createHoldView, TAP_MS } from '../src/ui/holdView.ts';

const listen = () => {
  const said = [];
  return { said, view: createHoldView((withPieces) => said.push(withPieces ? 'con' : 'sin'), () => said.push('fija')) };
};

test('al pulsar se ve al instante sin piezas; al soltar, vuelve', () => {
  const { said, view } = listen();
  view.press(1000);
  assert.deepEqual(said, ['sin']);
  view.release(1000 + TAP_MS + 1);
  // El clic que manda el navegador al soltar es de ese mismo gesto.
  view.click(1000 + TAP_MS + 2, false);
  assert.deepEqual(said, ['sin', 'con']);
});

test('un toque corto deja fija la vista sin piezas, una sola vez', () => {
  const { said, view } = listen();
  view.press(1000);
  view.release(1090);
  view.click(1091, false);
  assert.deepEqual(said, ['sin', 'fija']);
});

test('si el puntero se sale o el sistema corta el gesto, vuelve; soltar después no hace nada', () => {
  const { said, view } = listen();
  view.press(0);
  view.cancel();
  view.release(50);
  view.cancel();
  assert.deepEqual(said, ['sin', 'con']);
});

test('con el teclado o un lector de pantalla alterna siempre, también justo después de un gesto', () => {
  const { said, view } = listen();
  view.click(5, true);
  view.press(1000);
  view.release(2000);
  view.click(2010, true);
  assert.deepEqual(said, ['fija', 'sin', 'con', 'fija']);
  // Un clic suelto sin pulsación previa, como el de algunas ayudas técnicas.
  view.click(9000, false);
  assert.equal(said.at(-1), 'fija');
});

/** Botón de mentira: lo justo para probar los gestos conectados. */
class Button extends EventTarget {
  disabled = false;
  captured = new Set();
  hasPointerCapture(id) {
    return this.captured.has(id);
  }
  releasePointerCapture(id) {
    this.captured.delete(id);
  }
  send(type, data = {}) {
    const event = new Event(type, { cancelable: true });
    for (const [key, value] of Object.entries({ pointerId: 1, button: 0, detail: 1, ...data })) Object.defineProperty(event, key, { value });
    this.dispatchEvent(event);
    return event;
  }
}

test('gestos conectados: pointerdown, pointerup, pointerleave, pointercancel y clic de teclado', async () => {
  const { said, view } = listen();
  const button = new Button();
  connectHold(button, view);
  for (const end of ['pointerleave', 'pointercancel']) {
    said.length = 0;
    button.captured.add(1);
    button.send('pointerdown');
    assert.equal(button.hasPointerCapture(1), false, 'el dedo queda libre para poder salirse');
    // Otro dedo no manda.
    button.send('pointerup', { pointerId: 2 });
    assert.deepEqual(said, ['sin']);
    button.send(end);
    assert.deepEqual(said, ['sin', 'con']);
  }
  said.length = 0;
  button.send('pointerdown');
  await new Promise((done) => setTimeout(done, TAP_MS + 60));
  button.send('pointerup');
  button.send('click');
  assert.deepEqual(said, ['sin', 'con']);
  said.length = 0;
  button.send('click', { detail: 0 });
  assert.deepEqual(said, ['fija'], 'Intro y espacio');
  said.length = 0;
  button.send('pointerdown', { button: 2 });
  button.disabled = true;
  button.send('pointerdown');
  assert.deepEqual(said, []);
  assert.equal(button.send('contextmenu').defaultPrevented, true);
});
