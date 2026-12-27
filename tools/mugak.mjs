/**
 * Comprueba el índice de municipios con los límites administrativos oficiales (geoEuskadi, capa
 * LIM_MUNICIPIOS): cada coordenada debe caer dentro de su municipio. No forma parte de la web.
 * Pasaia es la excepción esperada: su encuadre se centra en el puerto, que queda fuera del límite municipal.
 *
 *   node tools/mugak.mjs
 */
import fs from 'node:fs';

const { items } = JSON.parse(fs.readFileSync(new URL('../public/data/municipios-euskadi.json', import.meta.url), 'utf8'));
const plain = (text) =>
  text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[^a-z]+/g, ' ').trim();

/** Nombres del municipio oficial que contiene un punto. */
async function official({ lat, lon }) {
  const d = 0.0005;
  const url =
    'https://www.geo.euskadi.eus/WMS_KARTOGRAFIA?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetFeatureInfo&LAYERS=LIM_MUNICIPIOS' +
    `&QUERY_LAYERS=LIM_MUNICIPIOS&STYLES=&CRS=EPSG:4326&BBOX=${lat - d},${lon - d},${lat + d},${lon + d}` +
    '&WIDTH=101&HEIGHT=101&I=50&J=50&FORMAT=image/png&INFO_FORMAT=application/geo%2Bjson';
  const response = await fetch(url, { signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const { NOMBRE_TOP, NOMBRE_EUS, NOMBRE_CAS } = (await response.json()).features[0]?.properties ?? {};
  return [NOMBRE_TOP, NOMBRE_EUS, NOMBRE_CAS].filter(Boolean).flatMap((name) => [name, ...name.split('/')]);
}

const queue = items.slice();
const odd = [];
await Promise.all(
  Array.from({ length: 10 }, async () => {
    for (let town = queue.shift(); town; town = queue.shift()) {
      const names = await official(town).catch((error) => [`ERROR ${error.message}`]);
      const known = [town.name, ...(town.alt ?? [])].map(plain);
      if (!names.some((name) => known.includes(plain(name)))) odd.push(`${town.id}: ${names.join(' | ') || 'fuera'}`);
    }
  }),
);
console.log(`${items.length - odd.length} de ${items.length} dentro de su municipio.`);
for (const line of odd) console.log(line);
