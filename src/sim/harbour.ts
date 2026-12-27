/** Cota del fondo bajo la lámina de agua oficial y altura máxima que se rebaja, en metros. */
const WATER_BED = -0.5;
const WATER_MAX = 3.5;

/**
 * El relieve da por tierra firme parte de los puertos y las rías. Donde el mapa oficial dice que hay
 * agua, se rebaja el terreno; las celdas urbanas y los muelles altos no se tocan. Vale para
 * cualquier localidad: sin lámina oficial, el relieve queda como estaba.
 */
export function carveWater(z: Float32Array, water: Uint8Array | null, urban: Uint8Array | null): void {
  if (!water) return;
  for (let i = 0; i < z.length; i++) {
    if (water[i] && !urban?.[i] && z[i] <= WATER_MAX) z[i] = Math.min(z[i], WATER_BED);
  }
}
