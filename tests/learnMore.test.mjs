import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { resourceFor } from '../src/game/learnMore.ts';

const { eu, es } = JSON.parse(readFileSync(new URL('../src/i18n/UI-TEXTOS-EU-ES.json', import.meta.url), 'utf8'));
const { items: towns } = JSON.parse(readFileSync(new URL('../public/data/municipios-euskadi.json', import.meta.url), 'utf8'));
/** Los recursos que ya tenía «Gehiago jakin». La tarjeta no puede llevar a ningún otro sitio. */
const KNOWN = {
  deba: 'https://zientzia.eus/teknopolis/teknopolis-erreportaiak/deba-ibaia-berreskuratzeko-ahaleginetan/',
  zoruak: 'https://zientzia.eus/teknopolis/teknopolis-erreportaiak/zigilatutako-zoruak/',
  egurra: 'https://zientzia.eus/artikuluak/egur-hila-erreka-bizia/',
  bakio: 'https://zientzia.eus/teknopolis/teknopolis-erreportaiak/bakiok-aurrea-hartu-dio-uholde-arriskuari/',
  bilbo: 'https://zientzia.eus/teknopolis/teknopolis-erreportaiak/hiriak-klima-aldaketaren-aurrean/',
  valentzia: 'https://zientzia.eus/podcastak/ekosfera/ekosfera-valentzia-hondamendi-baten-gaineko-gogoet/',
  zuhaitzak: 'https://aldizkaria.elhuyar.eus/analisiak/zuhaitzen-garrantzia-hirietan/',
  oztopoak: 'https://zientzia.eus/artikuluak/ibaietako-oztopoak-eraisten/',
  uholdeak: 'https://zientzia.eus/artikuluak/uholdeak-konponbide-berriak-betiko-arazoari/',
};
const played = (id, epoch = 'gaur', ...types) =>
  resourceFor({ town: towns.find((town) => town.id === id), epoch, pieces: types.map((type) => ({ type })) });

test('primero, el caso real del propio municipio, se juegue como se juegue', () => {
  for (const play of [[], ['e2100'], ['e2050', 'presa'], ['gaur', 'lurzorua']]) {
    assert.equal(played('bakio', ...play), 'bakio');
    assert.equal(played('bilbo', ...play), 'bilbo');
    for (const id of ['arrasate', 'bergara', 'elgoibar', 'eibar', 'onati', 'deba']) assert.equal(played(id, ...play), 'deba', id);
  }
});

test('si no, lo que ha pasado en la partida, y al final el más general', () => {
  assert.equal(played('tolosa', 'e2050', 'presa', 'basoa'), 'oztopoak');
  assert.equal(played('tolosa', 'e2050', 'basoa'), 'bilbo');
  assert.equal(played('tolosa', 'e2100'), 'bilbo');
  assert.equal(played('tolosa', 'gaur', 'basoa', 'lurzorua'), 'uholdeak');
  assert.equal(played('tolosa', 'gaur', 'horma'), 'uholdeak');
  assert.equal(played('tolosa', 'gaur', 'lurzorua'), 'zoruak');
  assert.equal(played('tolosa'), 'uholdeak');
});

test('los enlaces son los de siempre, con una pregunta de una línea en cada idioma', () => {
  for (const { fitxak } of [eu, es]) {
    assert.deepEqual(Object.fromEntries(fitxak.estekak.map(({ id, url }) => [id, url])), KNOWN);
    for (const { galdera } of fitxak.estekak) assert.ok(/\?$/.test(galdera) && galdera.length <= 57, galdera);
  }
  for (const town of towns) assert.ok(KNOWN[played(town.id)], town.id);
});

test('el de la madera se reconoce por la pieza, en los dos idiomas, y el de las presas viejas sigue', () => {
  const pick = ({ fitxak }, id) => fitxak.estekak.find((one) => one.id === id);
  assert.equal(pick(eu, 'egurra').gaia, eu.jokoa.presa);
  assert.equal(pick(es, 'egurra').gaia, es.jokoa.presa);
  assert.equal(pick(eu, 'egurra').iturria, 'Elhuyar Zientzia · 2008');
  assert.equal(pick(es, 'egurra').iturria, 'Elhuyar Zientzia · 2008 · en euskera');
  for (const texts of [eu, es]) {
    // La ventanita de la primera presa enlaza el mismo artículo, con su título.
    assert.ok(texts.jokoa.lehenPresa.esteka.endsWith(`«${pick(texts, 'egurra').izena}»`));
    assert.ok(pick(texts, 'oztopoak'));
  }
});
