/** Lo más que espera el vuelo de bienvenida a que estén los edificios. */
export const BUILDINGS_WAIT_MS = 2800;

/** Se cumple cuando acaba el trabajo, aunque falle, y nunca más tarde de `ms`. */
export const readyOrLate = (work: Promise<unknown>, ms = BUILDINGS_WAIT_MS): Promise<void> =>
  new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    const done = (): void => {
      clearTimeout(timer);
      resolve();
    };
    work.then(done, done);
  });
