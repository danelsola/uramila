# Uramila · Uraren bidea

El juego se llamaba antes Ibaiari. La carpeta, el nombre del paquete npm y las claves de `localStorage` (`ibaiari-…`) conservan ese nombre a propósito: así no se pierden las marcas ni los ajustes ya guardados.

Minijuego 3D de los ríos de Euskadi: se elige cualquiera de los 252 municipios, se colocan hasta seis piezas, llueve durante medio minuto y se ve cuánto pueblo ha tocado el agua. Se abre con la portada, sobre la maqueta de Ondarroa; `?herria=<id>` se la salta y entra directamente en esa localidad (`?herria=tolosa`). La línea legal del pie de la portada (`oharra.mezua`) aclara qué simula y qué no: ríos y agua de lluvia en la ladera, sin alcantarillado ni oleaje.
Vite + TypeScript + three.js, sin más dependencias. Necesita Node.js 22 o posterior y conexión a internet (los datos se piden en vivo).

```
npm install
npm run dev              # solo este PC
npm run dev -- --host    # también desde el móvil, en la misma Wi-Fi
npm run build            # comprueba tipos y genera dist/
npm test                 # objetivos, pistas, zona del suelo, sentido del río, rótulos, textos, y la guía y los gestos jugados en Chrome (tests/; alrededor de tres minutos)
npm run audit            # revisa los 252 municipios (usa el Chrome instalado y el dist/ ya generado)
```

## Nola berrerabili edo egokitu Uramila

Uramila kode irekikoa da (MIT lizentzia): edozein irakaslek, dibulgazio-erakundek edo udalek libreki erabil eta egoki dezake, programatzen jakin gabe ere. Hiru urrats dira:

1. **Eman proiektuaren esteka AA-tresna bati.** Kopiatu `https://github.com/danelsola/uramila` eta itsatsi elkarrizketan. Tresnak ezin badu esteka ireki, deskargatu proiektua GitHubeko «Code» botoitik («Download ZIP») eta eman fitxategi hori.
2. **Esan zer aldatu nahi duzun, zure hitzekin.** Adibidez:
   - Testuak ikasmaila batera egokitzeko: «Egokitu jokoaren testuak Lehen Hezkuntzako 6. mailako ikasleentzat, esaldi labur eta hitz errazekin».
   - Beste hizkuntza batera itzultzeko: «Itzuli jokoaren testu guztiak frantsesera, eta gehitu hizkuntza hori aukeretan».
   - Beste eskualde edo arro batera eramateko: «Egokitu jokoa Nafarroako Arga ibaiaren arrora, eta ordeztu Euskadiko datu-geruzak hango datu irekiekin». Hau da lan gehien eskatzen duena: hango uholde-eremuen, ibaien eta eraikinen mapa irekiak behar dira.
3. **Probatu eta berrikusi argitaratu aurretik.** Eskatu tresnari jokoa zure ordenagailuan irekitzeko eta gero argitaratzeko urratsak azaltzeko. Egiaztatu testuak eta datuak zuzenak direla, AAk hutsak egin ditzakeelako.

Argitaratzean, gorde `LICENSE` fitxategia eta aipatu datuen iturriak: mapek eta gainerako datuek beren lizentziak dituzte («Fuentes» atalean daude).

## Cómo reutilizar o adaptar Uramila

Uramila es de código abierto (licencia MIT): cualquier docente, entidad divulgativa o municipio puede usarlo y adaptarlo libremente, incluso sin saber programar. Son tres pasos:

1. **Pasa el enlace del proyecto a una herramienta de IA.** Copia `https://github.com/danelsola/uramila` y pégalo en la conversación. Si la herramienta no puede abrir el enlace, descarga el proyecto desde el botón «Code» de GitHub («Download ZIP») y dale ese archivo.
2. **Di qué quieres cambiar, con tus palabras.** Por ejemplo:
   - Para adaptar los textos a un nivel escolar: «Adapta los textos del juego a alumnado de 6.º de Primaria, con frases cortas y palabras sencillas».
   - Para traducirlo a otro idioma: «Traduce todos los textos del juego al francés y añade ese idioma a las opciones».
   - Para llevarlo a otra comarca o cuenca: «Adapta el juego a la cuenca del río Arga, en Navarra, y sustituye las capas de datos de Euskadi por los datos abiertos de allí». Es lo que más trabajo pide: hacen falta mapas abiertos de zonas inundables, ríos y edificios de ese lugar.
3. **Prueba y revisa antes de publicar.** Pide a la herramienta que te explique cómo abrir el juego en tu ordenador y cómo publicarlo después. Comprueba que los textos y los datos son correctos, porque la IA puede equivocarse.

Al publicarlo, conserva el archivo `LICENSE` y cita las fuentes de los datos: los mapas y los demás datos tienen sus propias licencias (están en el apartado «Fuentes»).

## Antes de publicar

Todo está en `src/config.ts`; después hay que volver a compilar.

- **Enlace al código**: `REPO_URL` apunta a <https://github.com/danelsola/uramila>, y los créditos enseñan el enlace. Si el repositorio cambia de sitio, hay que cambiarla ahí; si se deja vacía, el enlace no sale.

- **Tarjeta para compartir** (WhatsApp, Telegram): `public/og-uramila.png` (1200 × 630, unos 130 kB), hecha con la maqueta de Ondarroa. Las etiquetas `og:` y `twitter:` están en `index.html` con la dirección completa `https://uramila.eus/`; si la web se publica en otra, hay que cambiarla ahí.

## Portada

- **Velo** (`#title-screen`, `src/ui/titleScreen.ts`): se abre al entrar sin `?herria=` y al pulsar la marca «Uramila». Mientras está abierta, el juego queda debajo, oculto y sin foco. En su pie, en pequeño, está el aviso sobre la simulación, que antes era una ventana en la primera visita.
- **Tono de los textos**: el agua no es el enemigo y el juego no promete evitar inundaciones. Se habla de dar espacio al agua (urari lekua eman) y de reducir el impacto o los daños (kalteak murriztu); en castellano, las piezas «ralentizan» el agua, no la «frenan», salvo en la pista del bosque de ribera (`jokoa.emaitza.pista.basoa`), donde se eligió «frenar».
- **Marca y títulos**: el nombre «Uramila», los títulos de tarjetas y ventanas (`.town-card-name`, `.result h2`, `dialog h2`) y las dos cifras grandes del resultado (`.change`) van en Fraunces; el resto, en la sans-serif del sistema. `public/fonts/fraunces-uramila.woff2` (21 kB) se sirve en local: negrita (peso 700), con `SOFT` 80 y `WONK` 1 fijos y el eje `opsz` variable, y con las letras del euskera y el castellano, las cifras, los signos y las flechas. Sale de `fraunces-latin-full-normal.woff2` (paquete `@fontsource-variable/fraunces` 6.0.1), recortado con `subset-font`.
- **Colores de los controles** (`:root` en `src/style.css`): el azul marino macizo (`--accent`) es solo del botón principal de cada pantalla. Lo elegido en un selector y los controles encendidos van en azul claro con borde fino y texto oscuro (`--pick`, `--pick-edge`, `--pick-ink`): 8,9:1 el texto y 4,2:1 el borde sobre la tarjeta. El verde del objetivo conseguido es `#4a7a4f`, 5:1 con el blanco.
- **Giro lento** (`setDrift` en `src/scene/controls.ts`): una vuelta en algo menos de tres minutos. Al jugar, la cámara vuelve a donde la dejó el jugador o a la vista de la localidad. Con `prefers-reduced-motion` no gira. Los topónimos no se dibujan para no mezclarse con el texto.
- **Sin vídeo**: hasta el 28/12/2026 la portada enlazaba un tutorial de 26 s que nadie abría. Lo sustituye la primera partida guiada. Los vídeos siguen en el proyecto `../uramila-video/`.
- **Gehiago jakin / Saber más** (`learnContent` en `src/ui/dialog.ts`): primero, una ficha propia que distingue los azudes de piedra u hormigón en desuso, que en Euskadi retiran URA, las diputaciones forales y proyectos como MERLIN con la EHU, de las barreras permeables de madera, habituales en Reino Unido y Centroeuropa (`fitxak.bereizketa`); después, nueve enlaces de Elhuyar y, debajo, «Zer egin dezaket nik? / ¿Qué puedo hacer yo?», con un atajo al principio. Los dos primeros apartados de esta última parte resumen las recomendaciones de 112 SOS Deiak (Gobierno Vasco), enlazadas al pie; el tercero, a largo plazo, es propio.
- **Créditos y datos abiertos**: los abren la portada y el botón «i». Textos en `iturriak.kredituak` de `src/i18n/UI-TEXTOS-EU-ES.json`. El correo de contacto está en `CONTACT_EMAIL` (`src/config.ts`) y entra donde el texto pone `{posta}`.

## Localidades

- **Selector**: la pastilla de arriba a la izquierda o la tecla `L`. Buscador local, «Nire kokapena», siete localidades de ejemplo (`FEATURED` en `src/town/catalog.ts`): Ondarroa, Bilbo, Gasteiz, Oiartzun, Tolosa y dos municipios rurales pequeños, Orozko y Okondo (`src/ui/selector.ts`), y el botón «Ausazko herria / Pueblo aleatorio», que abre uno de los 252 al azar, nunca el que ya está abierto (`random`). La ubicación se compara en el propio navegador y no se envía a ningún sitio.
- **Índice**: `public/data/municipios-euskadi.json`. Si no llega, queda Ondarroa.
- **Nombres** (`townName` en `src/ui/i18n.ts`): en euskera se enseña solo `name`; en castellano, siempre `nameEs`, la denominación oficial del INE (2026): las bilingües, con el euskera delante («Donostia / San Sebastián»), y las que solo tienen un nombre oficial, con ese (Bilbao, Laguardia). Las grafías antiguas de `alt`, como «Oyarzun» o «Fuenterrabía», solo sirven para buscar. Los ríos van igual (`riverName`): `river` y, si en castellano se llaman de otra forma, `riverEs` (Nervión, Cadagua).
- **Río principal** (`river`): 245 de los 252 municipios tienen uno, con el nombre oficial de la red hidrográfica de URA. Lo elige `tools/ibaiak.mjs`: el río más largo y céntrico de los que tocan el casco o pasan muy cerca; si solo hay regatas cortas, el río grande más próximo. Los tramos «sin nombre» y los embalses no cuentan. Eltziego se elige a mano (`CHOSEN`): lleva el Ebro, que entra en la maqueta con 10.081,2 km² de cuenca, y no el Riomayor, que cruza el casco. Guardia, Elantxobe, Ereño, Ispaster, Abaltzisketa, Gaintza y Getaria se quedan sin río: en su encuadre solo hay regatas menores apartadas del casco.
- **Pueblos vecinos**: los municipios cuyo centro cae en la maqueta, a más de un 3 % del lado del corte, llevan también su nombre, en letra algo menor, más clara y translúcida (Amezketa en la de Abaltzisketa; Lezo y Errenteria en la de Pasaia). Salen del índice ya cargado, sin más descargas (`neighboursIn` en `src/town/neighbours.ts`). Mandan el pueblo que se juega y su río: en cada fotograma, `fitting` (`src/scene/declutter.ts`) quita el vecino que los pisaría, el que pisaría a otro vecino más próximo o el que quedaría cortado por el borde de la pantalla. En el móvil caben menos; al acercar la cámara vuelven. A cambio, el nombre del río se aparta de los vecinos si tiene otro tramo casi igual de bueno.
- **Rótulos** (`src/scene/labels.ts`): el pueblo y, si lo tiene, su río; nada más. El del río va en un punto de su cauce (`src/data/ibai-bideak.json`) separado del nombre del pueblo, lejos del borde de la maqueta y, si se puede, fuera del mar abierto. El del pueblo va en su propio casco, a menos de 350 m del centro real (`townCentre` en `src/game/zones.ts`): antes iba al núcleo más grande del encuadre, y en Güeñes caía sobre Aranguren, a 1,7 km. Si el encuadre está desplazado, el centro real va en `core` (Hondarribia y Oiartzun, en el índice; Ondarroa, en `HOME_FRAME`).
- **Sentido del río** (`src/scene/flowMarks.ts`): dos trazos en ángulo junto al borde, por donde entra y por donde sale el río del rótulo. El sentido sale del relieve, del extremo más alto al más bajo (`riverCrossings` en `src/sim/course.ts`), y si no es seguro no se pinta. Se desvanecen en 0,9 s al empezar la lluvia. `flowCrossings` reúne todas las de un municipio, con su respaldo: si no se sabe por dónde entra el río del rótulo, o no lo hay, van las entradas de `ibai-sarrerak.json`, justo donde el motor mete el agua (`inletCrossings`), y si tampoco se sabe por dónde sale, el final de esos lechos (`outletCrossings`). Así, todo municipio con entradas enseña al menos por dónde llega la crecida. En la costa y en las rías el agua está toda a la misma cota, así que solo vale un cruce que confirme la red hidrográfica, a menos de 0,2 lados: en Usurbil se ve por dónde sigue el Oria hacia Orio, y donde el río acaba en el mar no hay flecha de salida. En las divisorias de aguas, donde no entra ningún río de fuera, llevan también flecha de salida los demás cauces parecidos (`otherExits`): hasta tres en total, si con sus ramales suman al menos la mitad que el mayor. De los 14 municipios así, revisados el 28/12/2026, cambian dos: Elgeta, con tres, y Mallabia, con dos. Comprobado el 30/12/2026 con los datos reales de los 252, con detalle de PC: 186 con entrada y salida, 51 solo con entrada, 5 solo con salida (el río nace dentro) y 10 sin marca, porque no les entra ningún río de fuera y su salida no es segura (Beizama, Bidania-Goiatz, Getaria, Ibarrangelu, Ispaster, Nabarniz, Sopela, Sukarrieta, Urduliz y Zierbena).
- **Idioma**: siempre se empieza en euskera, sin mirar el navegador ni recordar la visita anterior. Solo cambia con el botón `ES`.
- **Encuadre**: 3,8 km de lado, 4,5 en Gasteiz y Donostia (`src/town/frame.ts`). Ondarroa conserva el recorte exacto del Paso 3. Hondarribia no se centra en el casco, sino 1,3 km al suroeste, para que entren el casco, Jaizubia, Amute y Mendelu; por el sur asoma parte de Irun, que también cuenta en el porcentaje. Oiartzun se centra 1,3 km al sureste del casco: antes, dos tercios del casco inundado eran una balsa de lluvia junto a Lezo, fuera de su valle, y el río entraba contado dos veces por donde sale. `tools/mugak.mjs` comprueba que los 252 centros caen en su municipio según los límites administrativos oficiales (solo el de Pasaia queda fuera, en el agua del puerto).
- **Costa o interior**: manda `isCoastal`. En el interior las cotas se cuentan desde el fondo del valle, no hay plano de mar, el agua sale por donde sale el río y los textos no hablan del mar. Son costeros 50. Aia, Zestoa, Amoroto, Gatika y Berriatua dejaron de serlo el 30/12/2026: en su encuadre no hay ni un píxel de mar (`eema_costeras`) ni de ría (`has_masas_agua_transicion_CAPV`). Al pasarlos a interior, su inundación sin piezas cambia como mucho 0,15 puntos en los nueve escenarios.
- **Relieve**: la exageración vertical (de 1,1 a 3) se ajusta para que un llano y un valle cerrado tengan un relieve parecido (`src/town/scale.ts`). De ahí sale también el punto de vista de cada maqueta.
- **Color del terreno**: sale de `precipitacionAnualMm`, la lluvia media anual del municipio (1971-2000, rejilla de 1 km, de 428 a 2162 mm; ver «Fuentes»). `src/terrain/palette.ts` mezcla siete paradas, de la piedra caliza y el trigo de Rioja Alavesa al musgo de los valles más lluviosos: valle, cima, ladera y cuánto cubre la ladera. Es un solo tono por maqueta, no un mapa de vegetación. Si falta el dato, se usan 1300 mm.
- **Casco**: la huella oficial (`EDI_FONDO_URBANO`) solo dibuja los cascos mayores; en 156 municipios no cubre el centro del pueblo. No basta con que haya casco en el encuadre: tiene que haberlo a menos de 400 m del centro real (`coversTown`), porque si no la huella de un pueblo vecino valía por la propia (Güeñes, con Aranguren). Ahí las manzanas se deducen de la capa oficial de edificios (`EDI_GENERICAS`, del mismo servicio), sin contar los caseríos sueltos (`townFromBuildings` en `src/overlays/masks.ts`).
- **Cambio de localidad**: un solo renderer, un solo lienzo y un solo worker. Lo de cada localidad cuelga de un grupo que se libera entero (`disposeTownGroup` en `src/town/world.ts`) antes de montar la siguiente. Quedan en memoria los datos de CPU de las tres últimas.
- **Si algo falla**: si una capa WMS da error o no llega a tiempo, la partida sigue sin ella y sale unos segundos el aviso `maketa.osatugabea` («Kartografia-datu osatugabeak / Datos cartográficos incompletos»), que espera a que se cierre la portada (`incomplete` en `src/overlays/overlays.ts`). Sin URA se pasa del paso 1 a las piezas y sus botones desaparecen; sin huella urbana no hay porcentaje; una tesela de relieve que falta en el mar se rellena a -5 m (`fillVoids` en `src/terrain/shore.ts`) y, si falta en tierra, se prueba el detalle ligero; sin relieve sale un aviso con «Saiatu berriro» y se puede seguir en la localidad anterior.

## Entrada a la partida

1. **Encuadre y escenario:** la maqueta limpia, con dos salidas: ver las zonas inundables o ir directo a las piezas. En el móvil no sale ahí el año ni la lluvia.
2. **Zonas inundables de URA:** tres mapas para comparar en un control segmentado (`.steps`), cada uno con su probabilidad anual y su horizonte: 10 % · 10 años, 1 % · 100 años y 0,2 % · 500 años. En pantallas estrechas el horizonte va debajo. Al lado, separado, un único botón que siempre dice «Piezak jarri / Colocar piezas». `Escape` o el botón «Zonas inundables» vuelven al paso 1.
3. **Piezas y lluvia:** la barra habitual. En PC se lee de izquierda a derecha: piezas, año y lluvia, y «Euria egin» (`src/ui/dock.ts` lleva `#choices` a la barra; en el móvil solo se ve en la cápsula de la lluvia); entre 640 y 1279 px, en dos filas. «Volver a intentarlo» vuelve aquí; al recargar la página se empieza por el paso 1.

**Cápsula de la lluvia** (`#rain-sheet`, `src/ui/rainSheet.ts`, solo en el modo móvil): «Euria egin» deja puesta la pieza que se ajustaba, si cabe, y abre sobre la maqueta una ventana con el año, el tipo de lluvia, el aviso de 2050 y 2100 si se elige uno de ellos, y «Euria hasi / Empezar lluvia», que la cierra y hace llover. La cruz, un toque fuera o `Escape` vuelven a las piezas sin perder ninguna, y lo elegido se conserva. «Probatu 2100ean» no pasa por ella. En PC no existe: «Euria egin» hace llover directamente.

El paso (`frame`, `risk`, `place`) lo lleva `src/game/game.ts` y se refleja en `data-step` de `#app`; el CSS enseña solo la barra que toca.

### Primera partida guiada

La primera vez que se juega desde la portada, una pastilla con una frase y un halo en el control que toca llevan por ocho pasos: elegir pueblo, explorar la maqueta, ver las zonas de URA y pulsar «Piezak jarri», elegir pieza, ponerla, conocer el selector de año y lluvia, hacer llover y comparar con y sin piezas. Se avanza jugando. En pantallas táctiles no hay paso 2 y en el modo móvil tampoco el 6, así que en un teléfono son seis; las frases (`gida.ukimenean`) son tan cortas que la pastilla nunca pasa de dos líneas.

Con la primera pieza puesta (pasos 6 y 7) no hay pastilla, solo el halo: así no tapa la maqueta ni se apila con los avisos al colocar. En el móvil tampoco la hay desde que se eligen piezas (pasos 4 y 5): qué hacer lo dice la línea de la bandeja (`#tray-line`). La frase se sigue leyendo en `#tour-live`.

- **El paso sale del estado de la partida** (`tourStep` en `src/game/tour.ts`), que `src/ui/hud.ts` va contando. Si alguien se adelanta o deshace algo, ve el paso que le corresponde. Durante la lluvia y mientras carga otro pueblo no se ve nada.
- **Paso 2, explorar la maqueta** (solo con ratón): se pasa al siguiente medio segundo después de acabar de girar, mover o acercar la maqueta, o de tocar la brújula (`onMoved` en `src/scene/controls.ts`); con «Jarraitu / Seguir», o yendo directamente a las zonas de URA o a las piezas. En los textos se puede marcar una parte con `<strong>`; `src/ui/i18n.ts` la pinta con nodos, nunca como HTML. Con el dedo no hace falta: desplazar y pellizcar ya se hace así en cualquier mapa.
- **Paso 6, el año y la lluvia** (solo con el selector en la barra): con la primera pieza puesta, el halo va al selector. En cuanto se toca, aunque no se cambie nada, pasa a «Euria egin». En el móvil se va directo a «Euria egin» y, con la cápsula abierta, el halo pasa a «Euria hasi». Quien hace llover directamente se lo salta, y quien ya lo había tocado no lo ve.
- **El halo**: un anillo naranja de 4 px, separado del botón por uno claro para que destaque igual sobre crema que sobre azul, y una onda ámbar cada 1,3 s que pasa por debajo de los botones vecinos. `--reach`, en `src/style.css`, dice hasta dónde llega en cada sitio.
- **Mientras dura** (clase `touring` y `data-tour` en `#app`, `src/ui/tour.ts`): en el paso 1 no están los dos botones del encuadre; en el 3, las zonas de URA se abren solas y el halo señala los tres mapas y el botón «Piezak jarri»; no salen la ficha del reto ni la frase larga de cada pieza (`#guide`).
- **Termina** al tocar «Zure piezekin / Piezarik gabe», al empezar otra partida, cambiar de escenario o de pueblo desde el resultado, o con «Saltatu». El navegador lo apunta en `ibaiari-gida` y ya no vuelve a salir. Se repite con «Gida berriro ikusi», en la ventana del botón «i»: vuelve al encuadre y quita las piezas.
- **Con `?herria=`** se entra directo, sin guía.
- **Accesibilidad**: cada paso se lee en su propia región `aria-live="polite"` (`#tour-live`), el foco va al control que toca al empezar y al saltar, y con `prefers-reduced-motion` el halo es un anillo fijo.

## Controles

- Ratón: arrastrar gira, rueda hace zoom, botón derecho desplaza. Con una pieza elegida, el clic la coloca; también se puede arrastrar desde la barra.
- Táctil (`pointer: coarse`): un dedo desplaza la maqueta y dos dedos solo hacen zoom, también con una pieza elegida; para girar está la brújula. El terreno sigue al dedo y ni el ángulo ni la distancia cambian (`clampPan` en `src/scene/controls.ts`).
- **Vuelo de bienvenida** (`src/scene/flight.ts` y `flyOver` en `src/scene/controls.ts`): al montar un pueblo nuevo, de 4 a 4,5 s a vista de pájaro. Empieza con el pueblo entero a la vista, quieto 0,4 s, y en un segundo baja hasta la cabecera; desde ahí sigue el río principal (`ibai-bideak.json`, ordenado y orientado con el relieve, alargado hasta por donde entra y sale y suavizado con `CatmullRomCurve3`). La cámara avanza por encima del cauce mirando a un tramo de más adelante y al final se eleva y se abre hasta el encuadre de siempre. Donde el encuadre mira valle arriba, como en Ondarroa, la media vuelta empieza antes y gira alrededor de lo que se mira, para que no maree. Nunca pasa a menos de 0,9 unidades del terreno que tiene debajo y a los lados, y sube si una ladera taparía lo que mira. En vertical va más alta y más inclinada. La vista general del principio puede ir girada hasta 60° respecto al encuadre, para que el acercamiento al río no obligue a dar media vuelta. Sin río claro, barrido suave de 55° alrededor del valle. Cualquier gesto, clic o tecla lo corta, y con `prefers-reduced-motion` no hay. No sale hasta que las casas están puestas, o a los 2,8 s si tardan o fallan (`src/town/ready.ts`): mientras, la cámara espera en la vista de salida.
- **Piezas que nacen** (`src/game/birth.ts` y `src/game/dust.ts`): al colocarlas, el bosque sale árbol a árbol en 350 ms, con un rebote ligero; la presa y el muro caen de 3 unidades en 220 ms y levantan un halo de polvo que se va en 300 ms; el suelo permeable se abre del centro al borde en 300 ms. En pantallas táctiles, una vibración de 14 ms donde el navegador la admite (Safari de iOS, no). Con `prefers-reduced-motion`, la pieza aparece ya acabada.
  - Sale una vez por cada pueblo que se monta, desde `mount` en `src/main.ts`; si está la portada, espera a que se cierre y la maqueta aparece con un fundido breve ya sobre la cabecera. Reintentar la partida no lo repite, y con `prefers-reduced-motion` no existe.
  - Cualquier gesto lo corta en el acto. Sobre la maqueta (arrastre, dedo, rueda o teclas de cámara) se queda donde está y manda el jugador; con un toque suelto, un botón o cualquier otra tecla, va al encuadre en 0,6 s, para no empezar a jugar desde un ángulo a medias.
- **Tablero y travelling** (`setStance` en `src/scene/controls.ts`, solo táctil): al colocar piezas la cámara sube a 65° en 0,45 s y se acerca hasta que el valle llena el ancho; al hacer llover baja a 39° en 0,7 s, para ver correr el agua, y al volver a las piezas sube otra vez. Se conserva el giro. Con `prefers-reduced-motion` el cambio es instantáneo. Con ratón solo existe la vista de siempre, a 42°.
- Colocar con el dedo (`src/game/placement.ts`, `src/game/touch.ts` y `src/ui/draftChip.ts`): un toque corto, de hasta 12 px, deja la pieza bajo el dedo sin ponerla todavía, con un anillo y sus botones al lado: «Jarri / Colocar», girar (solo presa y muro) y quitar. Con un dedo sobre ella se arrastra por el relieve sin mover la cámara; lejos de ella, el dedo mueve el mapa. Tocar una pieza puesta la vuelve a abrir igual. Al elegir otra pieza o hacer llover, la que ya está en buen sitio se queda; solo la cruz la quita. Con teclado: flechas, `R`, `Intro` y `Escape`.
- **Imán del dedo** (`nearestSpot` en `src/game/rules.ts`): si la pieza no cabe donde cae, va al sitio válido más próximo a 120 m como mucho; la presa, siempre a un cauce. Si no hay ninguno, el anillo sale en rojo y «Jarri», apagado, dice por qué al pulsarlo.
- **Ríos en pantallas táctiles** (`BOLD_RIVERS` y `BED_LIGHT` en `src/config/app.ts`, pintados en `src/terrain/materials.ts`): la misma máscara, algo más ancha y más azul, para que las regatas se vean en un móvil. Con la presa elegida se ilumina el cauce donde cabe (`src/game/damBed.ts`, con las mismas reglas que al colocarla). Es solo dibujo: el motor no lo usa.
- Al girar el móvil, la cámara se vuelve a encuadrar siempre y conserva el ángulo, el centro y el zoom que hubiera elegido el jugador (`refit`).
- **Modo móvil** (`compactView` en `src/config/app.ts` y el final de `src/style.css`, con el mismo corte): una sola barra arriba, con el botón del otro idioma. En vertical, una sola franja abajo, de menos de 120 px: cuatro botones de unos 50 px, con el icono y el nombre corto de la pieza (`jokoa.laburrean`), y el de la lluvia, con una línea que dice qué pieza es y dónde va; la de la presa de madera aclara de dónde viene el modelo. En apaisado, lo mismo en una columna a la derecha. La cuenta, «Desegin» y «Garbitu» solo salen con alguna pieza puesta; con una pieza en la mano, «Desegin» se queda en icono y «Garbitu» se esconde, para que quepa la línea. La tarjeta de las zonas de URA es más baja, con el aviso oficial completo y 44 px de zona táctil por botón. Si el mapa no señala zonas inundables, el aviso y el descargo van en una sola caja y la leyenda del nivel queda para los lectores de pantalla: la tarjeta no llega al 30 % de la pantalla.
- **Presa de madera** (`presa` en el código): es una presa permeable de troncos en regatas de cabecera (leaky dam), no un azud. En `src/game/pieceView.ts`, tres troncos cruzados sobre el cauce, con hueco debajo, y matas que siguen el terreno de cada orilla. El cambio de 26/12/2026 es de aspecto y de textos: el motor no se ha tocado y la trata como antes (obra de 3,5 m de alto, con remanso), y se puede poner también en el río principal.
- **La primera presa** (`src/ui/damNote.ts`, textos en `jokoa.lehenPresa`): la primera vez que se elige la presa de madera, una ventanita cuenta que no es una de hormigón y enlaza un artículo. Sale una sola vez por navegador (`ibaiari-presa`), nunca con la tormenta en marcha, y se cierra con su botón, con `Escape` o tocando fuera, con la presa aún en la mano. Si se arrastra desde la barra, espera a que se suelte.
- **Solo en un cauce**: a más de 110 m de cualquier cauce o vaguada, la presa no se puede poner (`OFF_STREAM` en `src/game/rules.ts`). Hasta el 29/12/2026 se admitía con el ratón, con un aviso, aunque ahí no hacía nada; con el dedo y con el teclado asistido ya no se podía.
- **Donde una pieza no cabe** se ve en rojo, con un aro alrededor, también con el ratón. En los casos más comunes (`AT_ONCE`: bosque sobre casas, presa fuera de un cauce y suelo fuera del casco), el aviso sale al pasar por encima, sin tener que pulsar; los dos primeros son de tres o cuatro palabras.
- **Suelo permeable** (`src/game/paving.ts`): una rejilla verde con el borde oscuro, pintada sobre la malla del relieve, sin grosor. Las casas la atraviesan y nunca quedan tapadas. El borde mide 13 m y, de lejos, nunca menos de 2,4 píxeles, para contar las piezas de un vistazo en cascos densos; donde dos se pisan, se ven los dos bordes. La rejilla va fija al mapa y se funde cuando sus barras bajan de un píxel. **Solo se puede poner en el casco**: la huella urbana más 60 m, sin el cauce (`asphalted` en `src/overlays/masks.ts`). Fuera, la pieza se ve en gris, no se coloca y sale una vez el aviso `jokoa.oharra.hirigunea`. Dentro se admite una pendiente de 25° en vez de 15°, porque con 15° los cascos en ladera, como Soraluze, se quedaban casi sin sitio. Si no hay huella urbana, no se bloquea nada, salvo que en su círculo no haya ni una calle. Fuera de Ondarroa **solo absorbe en edificios y calles** (`storeCells` en `src/sim/pieces.ts`), y la rejilla se pinta solo ahí: en prados y huertas queda apenas un hilo del borde, para ver hasta dónde llega. Si falla la capa urbana y no se sabe qué está sellado, actúa en todo su círculo.
- La presa se pone sola perpendicular al cauce y el muro, paralelo. `R`, `Mayús` + rueda o el botón `↻` giran 30° la pieza de la mano, la última puesta o la seleccionada.
- **Bosque de ribera** (`src/game/trees.ts` y `src/game/grove.ts`): quince frondosas de copa redondeada, cinco de cada tipo: alisos, fresnos y sauces, en tres verdes. **No se puede plantar encima de las casas**: ni con el centro en una celda del casco ni con más de la mitad de su círculo entre edificios (`onHouses` en `src/game/rules.ts`, aviso `jokoa.oharra.etxeak`). Si alguna casa queda dentro del círculo, sigue en su sitio: ahí ni crecen árboles ni se absorbe agua (`storeCells` en `src/sim/pieces.ts`).
- **Una presa de madera por partida** (`MAX_DAMS` en `src/sim/config.ts`): con ella puesta, su botón se apaga, sin cifras, y al pulsarlo sale `jokoa.oharra.presaBakarra`. Las demás piezas solo tienen el tope de seis en total.
- Tocar una pieza colocada la selecciona para girarla o quitarla.
- El botón del altavoz silencia el sonido en cualquier momento, también durante la lluvia; el navegador lo recuerda.
- Teclado: flechas giran, `+` y `-` hacen zoom, `R` vuelve a la vista inicial (salvo con una presa o un muro elegidos, que los gira). `1` a `4` eligen pieza; entonces las flechas mueven la mira, `Enter` coloca, `Retroceso` deshace y `Escape` suelta la pieza.

- La brújula señala el norte según gira la cámara; al pulsarla, la maqueta gira hasta dejarlo arriba (`src/ui/compass.ts` y `faceNorth` en `src/scene/controls.ts`). En pantallas táctiles, un toque gira 90° (lo indica el arco con flecha, que solo se ve ahí) y mantenerla pulsada pone el norte arriba. `R` vuelve a la vista inicial.
- **Antes y después** (`src/ui/holdView.ts`): mantener pulsado «Piezarik gabe / Sin piezas» enseña al instante la misma tormenta sin piezas, y al soltar, o al salirse del botón, vuelve la partida. Un toque de hasta 280 ms, `Intro` o la barra espaciadora la dejan fija, como siempre. Mientras se mantiene, la tarjeta no se mueve.
- La tarjeta final se pliega con la flecha, o sola al pulsar «con / sin piezas»: queda una barra al pie con los dos porcentajes y la maqueta entera a la vista. La flecha la despliega y el círculo `↻` reinicia la partida, igual que «Volver a intentarlo».
- También se puede apartar (`src/ui/movable.ts`): se arrastra por la cabecera; un toque en el tirador la lleva al otro lado (en móvil vertical, arriba o abajo) y, con el foco en él, las flechas la mueven. En móvil la maqueta se centra en el hueco que deja.
- «Compartir este pueblo» (`src/ui/share.ts`) abre el menú de compartir del móvil o copia el enlace `?herria=<id>` en PC.
- El botón «Uholde-eremuak / Zonas inundables», arriba a la derecha (`ura-top`; en móvil no sale al colocar piezas ni durante la lluvia), abre el explorador del mapa oficial: 10 %, 1 % y 0,2 % de probabilidad anual, cada escalón sumado al anterior. La capa es de peligrosidad, así que la interfaz nunca la llama «riesgo». Debajo va siempre el aviso `uraGeruza.oharra`: es cartografía oficial, no el resultado del juego, y que no aparezcan zonas inundables no garantiza ausencia de peligro. Se cierra con su enlace, con el mismo botón o con `Escape`, y se apaga solo al empezar la lluvia y al llegar el resultado. Desde la tarjeta final se abre en 500 y, mientras está abierto, la tarjeta no enseña ninguna cifra del juego ni los botones «con / sin piezas», para que no parezca que las piezas cambian el mapa oficial; vuelven al cerrarlo.
- Durante la lluvia: pausa, `2x` y salto al final. Si quedaba alguna pieza libre, se puede poner una sola en marcha.
- **Cámara narrativa** (`src/scene/story.ts` decide, `src/game/narrator.ts` la lleva): mientras llueve, dos o tres paradas lentas. Primero, una o dos piezas, de aguas arriba a aguas abajo y de tipos distintos si los hay; después, el casco. Sin piezas, el cauce y el casco. El casco se enseña por donde se está mojando en ese momento (`wettestTown` en `src/game/zones.ts`), porque en una ciudad extensa el centro puede seguir seco; si apenas hay agua, por el centro. Cada una lleva una micro-etiqueta (`#micro`, textos en `jokoa.kamera`), que no recoge toques y que los lectores de pantalla no leen, porque ya oyen los avisos. No gira la maqueta más de 7° y, al acabar, abre el plano general con el mismo giro. Tocar la maqueta, la rueda, una tecla de cámara, la brújula o el hueco de la última pieza la cortan en el acto: la cámara se queda donde está y ya no se vuelve a mover sola. Con `prefers-reduced-motion` no existe.
- **Cielo de la lluvia** (`src/scene/weather.ts`): el fondo y la luz cambian en 2,2 s, de gris azulado con Zirimiri luzea a gris pizarra con Euri-jasa, y al acabar vuelven al tono claro en 2 s, con un sol algo más cálido por el camino; con `prefers-reduced-motion`, de golpe. La luz ambiental casi no baja, para que el agua y las casas se lean igual, y no hay nubes ni velo sobre el valle. Con Euri-jasa caen dos relámpagos suaves en toda la tormenta (WCAG 2.3.1 admite hasta tres por segundo); con `prefers-reduced-motion`, ninguno.

## Retos, marcas y hallazgos

Todo está en `src/game/challenge.ts` y `src/game/progress.ts` y sale de comparar la partida con la misma tormenta sin piezas, así que sirve para cualquier localidad.

- **Objetivo de cada casilla** (`goalFor`): reducir la inundación un 15 %, igual en los 252 municipios y en las tres épocas (`CUT`), sin excepciones; la dificultad crece porque en 2050 y 2100 llega más agua. Hasta el 27/12/2026 se pedía del 15 al 30 % según la época y el tamaño del río, y Asparrena podía pedir el doble que Agurain; hasta el 30/12/2026, Ondarroa conservaba un 22 % en 2050 y un 30 % en 2100. Si la inundación sin piezas es mínima, hay que bajarla al menos una décima. Todo se calcula sobre el valor real y se decide a la décima de punto, la misma precisión que se lee en pantalla.
- **Cifras**: siempre con un decimal y coma. El porcentaje es la parte del casco urbano que queda bajo 15 cm de agua o más en la maqueta. El cambio se da en puntos porcentuales, restando las dos cifras que se leen (`pointsBetween`), para que la cuenta cuadre: de 6,1 a 4,3 %, -1,8 puntos. No se enseña ningún volumen: la línea de balance dice con palabras si las piezas han retenido poca agua, una parte o mucha, según la parte del agua que entró en el encuadre (`held` en `src/sim/chronicle.ts`; umbrales `SOME_HELD` y `MUCH_HELD` en `src/game/feedback.ts`).
- **2050 y 2100**: el selector avisa de que son escenarios divulgativos simplificados, igual en la costa y en el interior. En el móvil, la cápsula de la lluvia lo resume en una línea (`#rain-note`) que solo sale al elegir 2050 o 2100: «Escenario simplificado: lluvia más intensa y nivel medio del mar +75 cm», sin el mar en los pueblos del interior.
- **Pistas**: describen lo que pasa en el juego («Jokoan… / En el juego…»), no recomendaciones para ríos reales. Hay dos excepciones: la descripción de la presa de madera (`jokoa.gida.presa`), que explica qué es, y la pista del bosque de ribera (`jokoa.emaitza.pista.basoa`), que es una solución real en Euskadi.
- **Veredicto** (`verdictOf`): verde, conseguido; ámbar («Gertu zaude!»), si no llega pero baja al menos un 10 % de la inundación o 0,3 puntos; coral, si no hay mejora apreciable o empeora. Sin piezas, o si no había nada inundado, no hay veredicto.
- **Una sola frase** (`feedbackFor` en `src/game/feedback.ts`, `#feedback`): la tarjeta final nunca apila avisos. Sale el primero que haya: la explicación de las cubetas cerradas, muro que ha mojado el propio pueblo, lo que pasa río abajo, pista, hallazgo nuevo, río grande y, si no, el balance de las piezas. Sin veredicto, la línea de la comparación ya lo dice.
- **Pueblo seco** (`isDry` en `src/game/challenge.ts`): si no se moja ni una celda del casco, con piezas y sin ellas, la tarjeta dice «Herria lehor dago» y propone un pueblo de fondo de valle. Tiene que ser un 0 exacto: con un poco de agua, aunque se lea 0,0 %, sigue «Herria ia lehor». Medido el 30/12/2026 con detalle de PC, en Gaur con Euri-jasa pasa en seis municipios: Bilar, Iekora, Urizaharra, Beizama, Elgeta y Errezil.
- **Cubeta cerrada** (`closedBasin` en el índice de municipios, `jokoa.emaitza.haranItxia`): en Bidania-Goiatz e Ispaster el agua sale en la realidad por sumideros, y el motor, que solo lleva la de superficie, la acumula. La tarjeta lo explica en la caja de la pista, por delante de cualquier otra frase. El 30/12/2026 se buscaron en los 252, sobre el relieve sin rellenar, las hondonadas sin salida en superficie hasta el borde. Se pide que no entre ningún río y que la mayor parte del casco esté dentro. Cumplen dos: Bidania-Goiatz (46 m de hondo, 121 ha, el 77 % del casco y una inundación del 77,4 %) e Ispaster (42 m, 120 ha, 73 % y 73,7 %), que es costero en el índice, pero tiene el casco a casi 100 m de altura; es la única excepción en la costa. Se quedan fuera Ereño, cuya cubeta solo tiene el 7 % del casco; y Zaldibar, con 9 m y un 17 %. Los demás hoyos del relieve son sobre todo terraplenes y puentes que cortan valles abiertos.
- **Pista** (`src/game/hint.ts`): en ámbar y coral, una sola frase. Van por delante el bosque de ribera y el suelo permeable, las soluciones naturales de Euskadi, y la presa de madera queda como apoyo. Sale la primera que se cumpla: un muro ha mojado casco a menos de 200 m (`horma`); ha rebosado una presa de madera (`gainezka`: en el cauce principal se desborda y rinde mejor en regatas laterales pequeñas); no hay ningún bosque de ribera (`gehiago` si quedan piezas, `basoa` si no); menos de una décima parte de lo inundado está junto al río (`hondonada`: el agua es lluvia que se queda en las hondonadas del casco, y ahí va el suelo permeable); la mitad o más de los bosques y suelos solo recogió la lluvia que les caía encima (`lekua`); hay bosque y suelo, pero quedan piezas (`gehiago`); hay bosque y suelo, están puestas las seis piezas, ninguna es una presa de madera y el veredicto es ámbar (`presa`); y, si nada de eso se cumple, conectar las piezas en cadena en 2050 y 2100 (`klima`, la idea del «paisaje esponja conectado»: cabecera, ribera y casco) o la colocación hoy (`lekua`).
- **Tarjetita de la localidad**: al abrir cada municipio, y nunca encima de la portada, enseña su nombre, su objetivo y una frase con el motivo (`reasonFor`: solo lluvia, ciudad grande, ciudad llana, desembocadura, valle de cuenca grande, valle interior o llano). No recibe gestos: se va al tocar la maqueta, un control, una tecla o la «×».
- **Euri-jasa con río grande** (cuenca de 80 km² o más; `src/sim/reach.ts`): la tarjeta final puede recordar que las piezas del casco no detienen el agua que llega de aguas arriba, pero solo si ese río inunda más de la mitad del casco afectado. Si el agua viene de la ría, del mar o de una regata, no sale (Hondarribia, Irun, Zumaia, Orio). Una partida sin piezas nunca cuenta como superada.
- **Consecuencia de la jugada** (`src/game/downstream.ts`): una frase en el cierre y unos 3 s de señal en la maqueta. Si junto a un muro corre al menos un 8 % más de caudal (calado por velocidad) que sin piezas, unas flechas bajan por el río hasta la salida (`src/scene/surge.ts`) y la tarjeta avisa del pueblo de abajo, solo en el interior: en la costa el río acaba en el mar. Si se gana con bosque y suelo permeable y como mucho un muro, brillan esas piezas y se nombra el efecto esponja. Lee los resultados del motor; no los cambia.
- **«Probatu 2100ean»** (`#to-2100`): al ganar en Gaur o 2050, o al quedarse cerca con un 10 % menos de inundación, un toque hace llover en 2100 sobre las mismas piezas y con el mismo tipo de lluvia: solo cambia la época.
- **Gaur y 2100** (`src/game/today.ts`): la partida de Gaur con piezas guarda su agua máxima y su porcentaje. Si después se juega 2100 sin tocar las piezas ni la lluvia, con el botón o con el selector, la tarjeta añade una línea («2100 · Gaur % 7,0 zen») y el selector pasa a tener tres segmentos, `2100 | Gaur | Piezarik gabe`. El cierre es el de siempre; se compara a mano. Al cambiar de segmento, el agua (`flood.morphTo`) y el nivel del mar (`sea.setEpoch`) pasan de un resultado a otro en 0,8 s, a la vez, y las casas mojadas cambian con ellos. Con `prefers-reduced-motion`, y mientras se mantiene pulsado «Piezarik gabe», el cambio es inmediato. La referencia se borra al cambiar de municipio, de lluvia o cualquier pieza, y al volver a Gaur.
- **Nota de escala** (`jokoa.emaitza.eskala`): al pie de la tarjeta final, en una o dos líneas de letra pequeña, recuerda que el efecto de las piezas está amplificado y que los porcentajes no estiman la eficacia de obras reales, y desde qué calado cuentan (15 cm). Qué mide la cifra lo dice la etiqueta que lleva encima (`azalera`); el número sale una sola vez.
- **Marcas**: la mejor de cada casilla se guarda en el navegador (`localStorage`), separada por localidad. La tarjeta final solo la nombra cuando se mejora. Si se cambia un encuadre, hay que añadirlo a `REFRAMED` (`src/game/progress.ts`) para no comparar con marcas del anterior.
- **Hallazgos**: cinco fenómenos. Cada uno se enseña solo la primera vez que ocurre y como mucho uno por partida.

## Accesibilidad (WCAG 2.1 AA)

- **Colocación asistida** (`#assist`, `src/game/zones.ts`): con una pieza elegida, `Tab` llega a cuatro zonas del municipio: curso alto, llanura junto al río, casco o su entrada, y ladera. Se calculan con su relieve, su río y su casco, y cada una dice el rumbo y la distancia al centro. Al enfocarla se ve la pieza en su sitio; al pulsarla, se coloca y `#live` lee qué pieza es, dónde está y cuántas van. Si la pieza no cabe en una zona, el botón lo dice. No se ve hasta que recibe el foco; el lector de pantalla la encuentra siempre, también para la última pieza durante la lluvia.
- En pantallas táctiles, el nombre de la pieza elegida va en la línea de la barra (`#tray-line`), y cada botón lo lleva para los lectores de pantalla.
- Foco visible en todos los controles. Las ventanas se cierran con `Escape` y devuelven el foco a quien las abrió (`returnFocus` en `src/ui/dialog.ts`).
- Una sola región `aria-live="polite"` (`#live`, `src/ui/live.ts`) anuncia el cambio de localidad, los avisos durante la lluvia y el resultado.
- Contraste de texto de 4,5:1 o más, también en las cabeceras verde, ámbar y coral de la tarjeta final.
- Con `prefers-reduced-motion` no hay transiciones, gotas de lluvia ni oleaje.
- Ni los botones ni las tarjetas seleccionan texto al arrastrar o mantener pulsado; el buscador y las ventanas de lectura sí lo permiten.

## Mar, puerto, ría e imán

- **El relieve no sabe dónde acaba el mar.** Donde no hubo vuelo LiDAR, Mapterhorn da 0,00 m exactos, al ras del plano del mar (parpadeo azul y blanco); donde lo hubo, mide las olas, a veces a más de 1 m (bloque beige). Pasa en casi toda la costa.
- **Lámina oficial**: `src/sim/harbour.ts` rebaja a -0,50 m las celdas que no son urbanas y no pasan de 3,5 m donde URA dibuja ría (`has_masas_agua_transicion_CAPV`, basta con que la toque) o mar y puertos de costa (`eema_costeras`, al menos media celda, para no borrar espigones). `eema_costeras` tiene las mismas masas que `has_masas_agua_costeras_CAPV`, pero en color liso; esta otra las pinta con una trama de puntos que no sirve de máscara.
- **Agua unida al mar** (`connectedWater` en `src/terrain/shore.ts`): desde el borde y desde la lámina oficial se añade lo que está a 0 m o menos. Si la capa del mar no llega en 10 s, se acepta hasta 1,5 m. Nunca entra en el casco.
- **Malla y motor**: la malla se hunde a -1 m en la orilla y hasta -5 m mar adentro (`sinkWater`), y la tierra se dibuja a 0,15 m o más, así que nada queda al ras del agua. El motor no usa esas cotas: conserva su fondo de -0,50 m.
- Al soltar una presa o un bosque, `src/sim/snap.ts` los acerca al cauce: el oficial o, donde no hay, la vaguada que recoge al menos 0,15 km².

## Estructura

- `src/config.ts`: lo que se cambia al publicar. `src/config/app.ts`: colores, calidad y zoom.
- `src/town/`: índice, encuadre, carga y montaje de cada localidad.
- `tools/cuencas.mjs`: calcula por dónde entra cada río y con cuánta cuenca. No forma parte de la web. En Hondarribia descarta el Bidasoa (`ESTUARY_KM2`): ahí es ría, no un río que entre en el encuadre.
- `scripts/audit-municipios.mjs` (`npm run audit`): comprueba el relieve de los 252 municipios y el mar de los costeros, provoca fallos de descarga, saca capturas de control y cuenta en cuántos municipios señala URA zonas inundables en el casco. Deja el resultado en `auditoria/`. Tampoco forma parte de la web.
- `tools/mugak.mjs`: contrasta las coordenadas con los límites municipales. Tampoco forma parte de la web.
- `tools/ibaiak.mjs`: asigna a cada municipio su río principal y los puntos del cauce para el rótulo, a partir de los ficheros oficiales de URA (la cabecera dice cuáles y cómo usarlo). Tampoco forma parte de la web.
- `src/sim/`: motor de agua (tuberías virtuales, Mei et al. 2007) en un Web Worker. Todo lo recalibrable está en `config.ts`.
- `src/game/`: fases, reglas de colocación y piezas 3D. `src/game/challenge.ts`: objetivos.
- `tests/`: `npm test`. Casi todo va en Node; `tour.browser.test.mjs`, `mobile.browser.test.mjs`, `flight.browser.test.mjs`, `storm.browser.test.mjs`, `result.browser.test.mjs`, `dock.browser.test.mjs`, `rain.browser.test.mjs`, `ura.browser.test.mjs`, `closing.browser.test.mjs`, `labels.browser.test.mjs` y `rules.browser.test.mjs` juegan en el Chrome instalado, con la red simulada (`browser.mjs`), y se saltan si no lo hay. Los ficheros van de uno en uno: con varios Chrome a la vez, las tormentas no acaban a tiempo.
- `src/audio/`: sonido procedural con Web Audio, sin archivos.
- `src/water/`: mar, agua simulada con sus trazos de corriente, y cascada. `src/terrain/`: relieve, corte de madera y edificios.
- `src/overlays/`: capas WMS. `src/scene/`: luces, cámara, lluvia y topónimos.
- `src/ui/` y `src/i18n/`: interfaz, diálogos y textos. Los textos en euskera se revisaron el 24/12/2026.

## Ritmo y cálculo

La tormenta sigue durando 60 s en el motor, pero se ve en unos 27 s (14 s con `2x`): `playbackRate` en `src/sim/config.ts` la reproduce a cuatro segundos por segundo al principio y a dos después. Cambiarlo no altera los resultados.
Para llegar a esa velocidad, el núcleo del motor usa WebAssembly SIMD (`src/sim/kernel.ts`), generado al arrancar. Da los mismos porcentajes que la versión en JavaScript, que queda como reserva para navegadores sin SIMD.

## Gehiago jakin

La tarjeta final enseña uno solo, con una pregunta (`galdera`), según la partida (`src/game/learnMore.ts`): primero el caso del propio municipio (Bakio, Bilbo o la cuenca del Deba); si no, las presas, 2050 y 2100, el suelo permeable o, en general, las soluciones naturales. «Gehiago jakin / Saber más», en la ventana de la «i» y en la portada, abre los nueve enlaces divulgativos (artículos, vídeos y un podcast), de más reciente a más antiguo, salvo el segundo y el tercero, que explican una pieza y llevan delante su nombre (`gaia`): «Zigilatutako zoruak» (2012), el suelo permeable, y «Egur hila, erreka bizia» (2008, `egurra`), la presa de madera. Este último lo enlaza también la ventanita de la primera presa; la tarjeta final, con una presa puesta, sigue ofreciendo `oztopoak`. Están en `fitxak.estekak` de `src/i18n/UI-TEXTOS-EU-ES.json`: título, qué cuenta, dirección y referencia. En los dos idiomas llevan el título original y van a la página en euskera; en castellano, la referencia lo indica (`GEHIAGO-JAKIN-ES.md`).

## Mapa oficial de URA

La maqueta arranca limpia. La imagen de URA se pide una sola vez, cuando la maqueta ya está lista, para que el botón responda al momento.
`src/overlays/levels.ts` separa sus píxeles por el tono (T=10 `#FF5500`, T=100 `#FFAA00`, T=500 `#0070FF`, en `URA_LEVELS`). Los contornos y cauces dibujados encima toman el nivel de la zona que tapan; los arroyos de fuera no son de ninguno.
**Escalón sin zonas inundables**: al separar los niveles se mide lo que ocupan dentro del casco (`areasOf`). Si el escalón activo, con los anteriores sumados, no llega a 1400 m² (`VISIBLE_M2`, unos 10 x 10 píxeles), la tarjeta enseña en una caja ámbar (`.map-blank`, contraste 11,5:1) el aviso `uraGeruza.eremurikEz`: el mapa no señala zonas inundables en el casco porque solo recoge desbordamientos de ríos principales, no encharcamientos por lluvia local. Dentro del aviso, un enlace lleva a la ficha de `WMS_URA` en Open Data Euskadi, para consultar la cartografía completa. El descargo sigue siempre debajo. En escritorio, con el aviso a la vista, la tarjeta del paso 2 se ensancha y se aprieta para no tapar la maqueta. Ninguno de los dos textos dice «mancha» ni «orbanik». El casco (`townArea` en `src/overlays/masks.ts`) sale de la huella urbana: el núcleo mayor y más céntrico, entero, más lo edificado a menos de 1 km del centro, con 30 m alrededor. Así, en Mutriku sale en los tres escalones aunque en la esquina se vea la vega del Deba, y no sale donde un barrio próximo al centro toca el río (Zizurkil).
Cada escalón entra o sale con un fundido de 0,5 s (`stepOverlays` en `src/overlays/overlays.ts`). Mientras se explora, los edificios se hunden para no tapar los colores y, en pantallas pequeñas, la tarjeta final se pliega y vuelve al cerrar.

## Edificios y crónica de la tormenta

Los edificios son esquemáticos: `src/terrain/blocks.ts` encaja prismas en la huella urbana oficial (`EDI_FONDO_URBANO`, la misma imagen que ya se descarga), y `buildings.ts` los dibuja con una sola malla. No influyen en el agua. Se ponen de color carmesí cuando se inundan, y al final los que ha salvado el jugador (inundados sin piezas y secos con ellas; `src/terrain/saved.ts`) se iluminan en dorado, en una ola que va de aguas arriba a aguas abajo y dura 2,5 s; con `prefers-reduced-motion` no hay ola. Se apartan bajo la presa y el muro, y mientras se ve el mapa de URA. El bosque no quita ninguno: no se planta encima de las casas y sus árboles esquivan las de alrededor. El suelo permeable no los aparta: es una rejilla sin grosor, pintada sobre la malla del relieve (`src/game/paving.ts`), que se ve entre las casas.
Un edificio cuenta como inundado (`src/terrain/flooded.ts`) si se cumple todo esto: calado medio de al menos 25 cm entre su centro y sus cuatro esquinas (`FLOODED_DEPTH`), al menos tres de esos cinco puntos con 25 cm, y agua que llega de celda en celda desde el cauce, la ría o el mar. Durante la lluvia tiene que mantenerse un tercio de segundo. Los charcos de ladera se ven, pero no pintan edificios. El porcentaje del titular va aparte: cuenta celdas urbanas con 15 cm o más (`AFFECTED_DEPTH`).

`src/sim/chronicle.ts` lee el motor ocho veces por segundo simulado y avisa de lo que les pasa a las piezas: como mucho cuatro avisos por tormenta, uno por clase y separados al menos 4 s. Cada aviso sale arriba, con el icono de su pieza, y dura 6 s o hasta el siguiente. Los umbrales están al principio del archivo. De ahí sale también la línea de balance de la tarjeta final.

## Agua y piezas durante la crecida

Todo esto es dibujo. El motor solo se lee, así que los porcentajes son los mismos que sin ello (`tests/water.test.mjs` lo comprueba).

- **Corriente** (`writeCurrent` en `src/sim/engine.ts`, `src/sim/wire.ts`): con cada calado llega al hilo principal la velocidad que llevan los caudales del motor, en dos bytes por celda y hasta 6 m/s. Al acabar se enseña la más fuerte que pasó por cada celda, la que corresponde a la mancha máxima. Leerla cuesta en torno al 1 % del cálculo.
- **Color** (`src/water/palette.ts` y `flood.ts`): licencia artística, siempre azul. Río, ría, mar y crecida son de la misma familia (`COLORS` en `src/config/app.ts` y `WATER`), para que al juntarse no se note el cambio: azul claro y translúcido en calma, y azul más profundo, con algo de espuma blanca, donde corre o choca con hormigón; `RUSH` dice desde qué velocidad. El agua remansada refleja más quieta. El borde de la crecida se difumina y, donde ya hay ría o mar, se funde con ellos.
- **Orilla** (`smoothShore` en `src/terrain/shore.ts`): la malla de la ría y del mar cruza el cero en un contorno suavizado, y no de celda en celda. Es solo dibujo: la tierra no se toca, y el motor, las piezas y los edificios siguen usando las alturas de siempre.
- **Base y papel** (`src/terrain/materials.ts`): el corte es de un tono corcho claro, para que no pese más que el pueblo. En PC, el terreno lleva una fibra de papel muy tenue (cambia el color un 5 % como mucho), que se apaga antes de que el grano baje de un píxel. No hay caseríos ni arbolado de adorno: todo edificio sale de la cartografía y todo árbol es una pieza del jugador.
- **Trazos** (`src/water/currents.ts` y `streaks.ts`): 170 filetes en PC y 80 en móvil, en una sola malla que no crece, y dos como mucho por casilla. Siguen la corriente real; con `prefers-reduced-motion` no se ven.
- **Acentos junto a las piezas** (`src/water/mood.ts`): el agua se aclara y los trazos frenan en bosques y suelos permeables, y rompe y aprieta junto a muros y presas. Es un énfasis visual sobre la corriente del motor, no un resultado del cálculo.
- **Piezas** (`src/game/alive.ts` y `foam.ts`): las copas se mecen hacia donde va el agua, la presa echa espuma por la coronación cuando se llena, el muro por el lado mojado, y el suelo se oscurece según el agua que ha absorbido en el motor. La GPU mueve copas y espuma.

## Calibración del motor: Ondarroa

Valores finales: `GLOBAL_FORCING_SCALE = 0.95` y `PIPE_AREA_FACTOR = 12` (el brief proponía 1,0 y 0,35).
Con 0,35 la crecida del Artibai no llegaba al casco en los 60 s de tormenta; con 12 llega hacia el segundo 25-30 del motor.

Zona urbana afectada sin piezas, en % (PC / móvil; entre paréntesis, el rango del brief):

| | Zirimiri luzea | Zaparrada | Euri-jasa |
|---|---|---|---|
| Gaur | 6,0 / 7,5 (4-8) | 12,1 / 5,9 (8-14) | 28,1 / 20,8 (22-28) |
| 2050 | 13,9 / 13,7 | 19,0 / 14,0 (12-18) | 32,7 / 27,8 (26-33) |
| 2100 | 20,2 / 18,4 | 25,0 / 19,9 (18-25) | 34,7 / 31,4 (32-42) |

Medido el 27/12/2026 en Chrome, con el código publicado y las capas oficiales completas. **Por qué no coinciden PC y móvil**: el motor usa una rejilla de 256 × 256 celdas en PC (unos 15 m por celda) y de 192 × 192 en móvil (unos 20 m). Con celdas mayores, el cauce, las calles y el borde del casco se promedian más, y cambia qué celdas urbanas llegan a los 15 cm. En Ondarroa el móvil da casi siempre menos inundación, hasta 7,2 puntos en Gaur con Euri-jasa; solo en Gaur con Zirimiri luzea da más (1,5). El móvil carga además un relieve menos detallado, pero eso pesa poco: la rejilla de PC con ese relieve cambia menos de un punto en las nueve casillas. La lluvia y el caudal son los mismos. El objetivo se calcula en cada dispositivo sobre su propia inundación sin piezas, así que el reto pide la misma reducción relativa, pero los porcentajes de un PC y de un móvil no se deben comparar entre sí.

### Zirimiri luzea (lluvia persistente)

Representa varios días de zirimiri seguidos, comprimidos en los mismos 60 s. Llueve parejo y menos fuerte que en Zaparrada, y el río crece despacio hasta el segundo 42 y ya no baja.
El suelo natural empieza absorbiendo 45 mm/h y pierde capacidad según lo que ha llovido, hasta quedarse en 1 mm/h cuando han caído 80 mm, hacia la mitad de la tormenta (`SOAK` en `src/sim/config.ts`). El bosque y el suelo permeable conservan su infiltración y su depósito.
El mar pesa de verdad: en la rejilla móvil, la tormenta de 2100 inunda el 13,8 % con el mar de hoy y el 18,9 % con el de 2100.

Al abrir el puerto y la ría el agua desagua mejor, y las crecidas medias se quedaban cortas: Zaparrada lleva un 25 % más de lluvia y caudal que en el brief.
Las piezas también son más eficaces (presa de 7 celdas y 3,5 m, con remanso que retiene agua; bosque de 110 m de radio; suelo de 100 m y mucha más capacidad): con los valores anteriores la mejor jugada solo quitaba un 12 % en Euri-jasa y ningún reto de esa columna se podía superar. El más difícil es 2100 con Euri-jasa, donde hay que afinar.

Ajustes del motor respecto al brief, necesarios para que el río funcione con celdas de 15-20 m:

- El lecho del Artibai se rebaja donde el relieve dejaba escalones cuesta arriba (`riverbed.ts`).
- El fondo del valle del borde oeste está cerrado: si no, cerca del 80 % del caudal salía por donde entraba.
- La lluvia y el caudal usan el mismo paso (0,35 s) en PC y móvil, para que ambos reciban el mismo volumen.
- El bosque y el suelo permeable no actúan dentro del lecho, solo en las orillas. La presa sí: retiene agua en las dos celdas de cada lado.

## Calibración del motor: los demás municipios

Las tormentas son las mismas que en Ondarroa. Lo que cambia se deduce solo:

- **Entradas**: hasta tres ríos por encuadre, de `src/data/ibai-sarrerak.json`. No se pueden sacar del propio encuadre, porque la cuenca queda fuera. 20 municipios no tienen río entrante y solo reciben lluvia. En 16, el río sale del encuadre y vuelve a entrar más abajo, y el caudal se repartía entre los dos pasos. En Basauri y Legorreta se cuenta una sola vez (`COUNT_ONCE` en `tools/cuencas.mjs`), para que las presas se noten. En los otros 14 no mejoraba la partida y siguen como estaban; en Baliarrain, además, la Zirimiri luzea pasaba a inundar más que la Euri-jasa.
- **Caudal**: el de Ondarroa por la raíz de (cuenca / 93 km²), con tope `MAX_FLOW_SCALE = 0.5`. Es el único coeficiente ajustado. Con 1, la Zirimiri luzea ya mojaba una quinta parte de Tolosa, Balmaseda y Gernika-Lumo; con 0,5, «Gaur · Euri-jasa» queda cerca del mapa oficial de 100 años.
- **Zirimiri luzea**: fuera de Ondarroa llueve menos dentro del encuadre (× 0,45) y el río trae más (× 2) (`PERSISTENT` en `src/sim/config.ts`). Un temporal de días llega sobre todo por el río; con el reparto de antes, Gasteiz y Gernika-Lumo se encharcaban mucho más que en el mapa oficial.
- **Paso de cálculo**: 0,35 s también en móvil. Con 0,45 s los ríos rápidos desaguaban de más y Tolosa inundaba un tercio menos que en PC. Las cuentas por tormenta son las mismas.
- **Piezas**: fuera de Ondarroa alcanzan más (`WIDE_PIECES`): suelo permeable de 200 m de radio que absorbe mucho más, solo en edificios y calles, y no frena el agua del casco, bosque de 210 m que frena algo más que un prado, presa con un remanso de unos 40 m a cada lado que retiene más y muro tan largo como se dibuja. Con las piezas de Ondarroa, seis apenas cambiaban la inundación. Es una licencia de juego: esa retención es propia de un parque inundable o de una balsa de laminación, no de un simple pavimento ni de una presa de troncos.
- **Refuerzo del 24/12/2026**: el suelo permeable absorbe un 40 % más por metro cuadrado. Al bosque y a la presa hubo que darles más, porque aguas arriba su efecto medido era casi nulo y un 40 % más de casi nada no se habría notado. El muro no se ha tocado.
- **Alcance del 24/12/2026**: bosque de 130 a 155 m y suelo de 170 a 200 m. Con 175 y 230 m, 2100 se ganaba siempre en Tolosa. El rozamiento del bosque baja de 0,7 a 0,12, porque en la orilla baja hacía de tapón y podía subir la inundación. El remanso de la presa mide lo mismo en metros en PC y en móvil (`POOL_M` en `src/sim/pieces.ts`); en PC se quedaba corto.
- **Bosque del 27/12/2026**: de 155 a 180 m, absorbe y guarda algo más del doble, y su rozamiento baja de 0,12 a 0,05. Con los valores anteriores, seis bosques aguas arriba bajaban la inundación solo un 4 o 5 % en 2100 y en Güeñes y Aramaio la subían; ahora, un 10 %. Solos no ganan: la jugada es bosque arriba y suelo permeable en el casco.
- **Ajuste del 30/12/2026**: el suelo permeable deja de absorber en prados y huertas, y actúa solo en edificios y calles. El bosque pasa de 180 a 210 m, absorbe y guarda más que el suelo, y su rozamiento sube de 0,05 a 0,09. Ondarroa no cambia: 18 tormentas con seis piezas dan el mismo calado, celda a celda, que antes.
  - **Montaña pequeña** (Gaur y 2100, PC y móvil, jugadas colocadas sin buscar la mejor posición): el bosque, con o sin presa, supera al suelo en todos los casos medidos en Aramaio, Munitibar y Areatza, y en 6 de 8 en Zeanuri. En Elduain, en 10 de 18, y casi siempre se gana mezclando una presa, tres bosques y dos suelos. En Orexa y Arratzu sigue rindiendo más el suelo. Beizama no se inunda.
  - **Rozamiento**: seis bosques en la orilla baja, junto al casco inundado, no dejan más agua que no poner nada: Tolosa 32,8 → 22,9, Gernika-Lumo 30,9 → 23,5 y Gasteiz 13,4 → 11,7 (PC, Gaur, Euri-jasa). En Zeanuri, en cambio, esa jugada no mejora nada en 2100: ahí el bosque va aguas arriba.
- **Lecho**: el río se rebaja siguiendo el cauce oficial y se rellenan los hoyos del relieve, menos las hondonadas del casco (`src/sim/hydrology.ts`).

### Agua de lluvia en el casco

Hasta el 26/12/2026 se rellenaban todos los hoyos del relieve, también las plazas hundidas. En Zubiaga plaza (Mutriku), un hoyo real de 89 cm, el agua no pasaba de 5 cm. Ahora, con los valores de `PAVED` y `HOLLOW` (`src/sim/config.ts`), iguales para los 251 municipios automáticos:

- **Hondonadas**: se respetan las que tocan suelo pavimentado y no pasan de 2 m de hondo ni de 1,5 ha. Las mayores suelen ser pasos inferiores o valles cortados por un terraplén, que en realidad desaguan por debajo, y se siguen rellenando.
- **Suelo pavimentado**: la huella urbana más las calles (`RED_TRANS_VIA_URBANA`). En Zaparrada y Euri-jasa no absorbe nada (antes, 2 mm/h). Por sí solo cambia poco, unos 3,5 mm de una lluvia de unos 250; lo que se nota son las hondonadas y el freno.
- **Freno de las manzanas**: en cascos en ladera (pendiente media del 18 % o más en 100 m a la redonda) el agua baja más despacio por las calles. No se aplica en el llano, ni a menos de 200 m de un río que entra en el encuadre o de un arroyo que recoge 1 km² o más (`streamKm2`): allí llegaba a doblar la inundación (Aramaio pasaba del 19 al 39 %).

Con eso, la plaza llega a 34 cm (Gaur, Zaparrada), 46 (Gaur, Euri-jasa) y 53 (2100, Euri-jasa), y un suelo permeable encima la deja seca.

**El texto final no contradice al marcador.** Las piezas pueden retener mucha agua lejos del pueblo (en Mutriku, junto al Deba) sin que el casco lo note. Por eso `keptLine` (`src/game/feedback.ts`) solo dice que han retenido mucha agua si se ha ganado y, cuando no baja la inundación, dice que casi nada era de la que llega al casco (`balantzea.atxikiBestean`).

Zona urbana afectada sin piezas, en % (PC), y zona urbana dentro del mapa oficial de URA:

| | Gaur Z / Za / E | 2050 Z / Za / E | 2100 Z / Za / E | URA 10 / 100 / 500 |
|---|---|---|---|---|
| Gernika-Lumo | 14,3 / 25,5 / 30,9 | 14,9 / 27,4 / 32,6 | 15,6 / 29,2 / 35,2 | 7,4 / 30,3 / 42,3 |
| Bilbo | 7,0 / 7,9 / 10,1 | 7,5 / 8,7 / 10,9 | 8,0 / 9,5 / 11,7 | 0 / 5,0 / 6,6 |
| Balmaseda | 16,3 / 20,6 / 30,0 | 17,3 / 22,4 / 35,5 | 17,7 / 24,6 / 39,8 | 18,4 / 34,8 / 51,9 |
| Laudio | 6,9 / 15,5 / 20,7 | 7,6 / 16,9 / 22,7 | 8,1 / 18,4 / 24,8 | 1,4 / 9,9 / 36,2 |
| Gasteiz | 7,2 / 10,8 / 13,4 | 7,5 / 11,4 / 14,6 | 7,7 / 12,1 / 16,0 | 0 / 0,2 / 12,9 |
| Tolosa | 6,7 / 18,9 / 32,8 | 8,9 / 22,9 / 39,2 | 10,4 / 26,3 / 44,5 | 0,5 / 32,4 / 54,7 |
| Donostia | 4,6 / 7,9 / 10,3 | 4,8 / 8,6 / 12,1 | 5,2 / 9,7 / 13,8 | 1,3 / 3,1 / 5,4 |
| Hondarribia | 5,8 / 9,4 / 10,6 | 6,2 / 9,9 / 11,3 | 6,8 / 10,6 / 12,2 | 0,2 / 6,9 / 13,9 |

Z: Zirimiri luzea. Za: Zaparrada. E: Euri-jasa. Medido el 26/12/2026, con las hondonadas del casco. En los 252 municipios (rejilla móvil, Gaur, Euri-jasa) la mediana pasa del 9,2 al 10,2 %; solo Orio (0,9 → 8,0) y Astigarraga (8,3 → 12,2) suben más de 3 puntos, y los dos se superan con suelo permeable.

**Ondarroa sigue con su calibración manual.** El método automático no la reproduce: con el caudal entero da 2,6 / 26,1 en Zirimiri y Euri-jasa, frente a 6,0 / 28,1.

**Mutriku, Getaria y Eibar** (26/12/2026, 2100 con Euri-jasa, en el navegador y colocando con clics): en Mutriku, un suelo sobre la plaza baja del 3,3 al 2,4 % y uno en la ladera de encima, al 0,8 % (se pedía 2,7). En Getaria, tres suelos en el casco bajan del 3,4 al 0,6 % (2,8). En Eibar, dos presas en el Ego, una en cada uno de dos afluentes y dos suelos bajan del 30,7 al 18,6 % (21,5); era antes del límite de una presa.

**Las tres capitales con las reglas actuales** (30/12/2026, Gaur, en Node con el mismo motor y las reglas de `src/game/rules.ts`; coloca las piezas un programa que sabe dónde se inunda, sin buscar la mejor jugada). Inundación sin piezas → con cuatro suelos / con dos bosques y cuatro suelos / con una presa, dos bosques y tres suelos (lo que se pide):

| | Zirimiri luzea | Zaparrada | Euri-jasa |
|---|---|---|---|
| Bilbo, PC | 7,0 → 4,4 / 4,4 / 3,2 (5,9) | 7,9 → 5,1 / 5,0 / 5,0 (6,7) | 10,1 → 7,4 / 7,1 / 7,3 (8,6) |
| Donostia, PC | 4,6 → 3,1 / 2,3 / 2,6 (3,9) | 7,9 → 5,6 / 5,5 / 4,0 (6,8) | 10,3 → 8,4 / 7,6 / 6,0 (8,7) |
| Gasteiz, PC | 7,2 → 4,9 / 4,4 / 4,4 (6,2) | 10,8 → 8,5 / 7,0 / 7,2 (9,2) | 13,4 → 10,4 / 8,5 / 8,6 (11,4) |
| Bilbo, móvil | 6,6 → 3,9 / 3,8 / 3,0 (5,6) | 7,0 → 4,4 / 4,2 / 4,4 (5,9) | 9,2 → 6,6 / 6,3 / 6,6 (7,9) |
| Donostia, móvil | 5,5 → 3,2 / 2,4 / 2,6 (4,6) | 8,5 → 6,5 / 6,2 / 6,8 (7,2) | 11,3 → 9,0 / 8,0 / 7,9 (9,6) |
| Gasteiz, móvil | 7,0 → 5,0 / 4,3 / 4,3 (5,9) | 10,4 → 8,0 / 6,8 / 6,9 (8,9) | 12,9 → 9,8 / 8,1 / 8,3 (11,0) |

Antes del ajuste, solo con bosques no bastaba en Euri-jasa. No se ha repetido en las tres; en Gasteiz, seis bosques en la orilla baja se siguen quedando cortos (11,7 en PC).

Las jugadas de aquí abajo con dos presas o más son de antes de esa regla y ya no se pueden hacer.

**Retos comprobados antes de limitar las presas, de no plantar sobre las casas y del ajuste del 30/12/2026** (27/12/2026, en Node con el mismo motor, Euri-jasa, rejilla de PC). La jugada natural son dos bosques aguas arriba y cuatro suelos donde se inunda el casco; la otra cambia un bosque por una presa de madera. Inundación sin piezas → con la jugada natural / con presa (lo que se pide):

| | Gaur | 2050 | 2100 |
|---|---|---|---|
| Bilbo | 10,1 → 6,5 / 5,3 (8,6) | 10,9 → 7,6 / 6,3 (9,3) | 11,7 → 8,8 / 7,4 (9,9) |
| Galdakao | 11,5 → 7,1 / 7,0 (9,8) | 16,4 → 8,2 / 7,7 (13,9) | 19,4 → 11,3 / 10,3 (16,5) |
| Güeñes | 17,7 → 5,8 / 4,4 (15,0) | 20,1 → 9,9 / 8,2 (17,1) | 22,3 → 13,6 / 11,2 (19,0) |
| Mungia | 14,2 → 9,6 / 7,6 (12,0) | 15,5 → 11,0 / 8,9 (13,2) | 16,4 → 12,7 / 10,9 (14,0) |
| Asparrena | 10,8 → 8,7 / 8,8 (9,2) | 11,3 → 9,4 / 9,5 (9,6) | 12,2 → 10,1 / 10,6 (10,4) |
| Agurain | 22,0 → 7,4 / 11,2 (18,7) | 23,2 → 15,3 / 14,3 (19,7) | 24,1 → 16,7 / 16,1 (20,5) |
| Berantevilla | 5,2 → 1,9 / 1,3 (4,4) | 6,0 → 2,5 / 1,4 (5,1) | 6,4 → 2,6 / 2,3 (5,5) |

- **Ondarroa** pide más estrategia, como antes: lo que cuenta son los bosques aguas arriba. Con la regla de una presa (29/12/2026, PC), hoy se supera con dos bosques arriba y cuatro suelos (28,1 → 20,6; se pide 23,9) o con una presa, dos bosques y tres suelos (21,7), y no solo con suelos (25,9). En 2050, con cuatro bosques y dos suelos (32,7 → 24,2; con el corte del 15 % se pide 27,8). En 2100, con esa misma jugada y sin presa (34,7 → 24,3; se pide 29,5).
- **23 pueblos pequeños** (rejilla móvil): 20 se inundan. La jugada natural o la de la presa superan 18 hoy y 16 en 2100. Aramaio, Mallabia, Munitibar y Larraul tienen jugada ganadora en 2100, pero hay que buscarla: en Mallabia, seis suelos; en Larraul, dos presas y cuatro suelos; en Aramaio, cuatro bosques en las laderas y dos suelos.

**El corte único del 15 % en 2100 con Euri-jasa** (30/12/2026, con el ajuste de ese día, en Node con el mismo motor y las reglas de `src/game/rules.ts`, rejilla de PC, seis piezas y una presa como mucho). De 35 municipios de todas las tipologías, Beizama no se inunda y se superan 32 de los otros 34. Inundación sin piezas → con piezas (lo que se pide):

- **Con seis suelos en el casco inundado**: Bilbo 11,7 → 8,9 (9,9), Donostia 13,8 → 10,3 (11,8), Gasteiz 16,0 → 12,9 (13,6), Laudio 24,8 → 20,9 (21,1), Tolosa 44,5 → 32,7 (37,8), Durango 12,8 → 7,8 (10,9), Getxo 14,3 → 10,2 (12,2) y Zarautz 51,5 → 34,8 (43,8). Los ocho se superan también en móvil.
- **Con seis bosques**: Aramaio 22,8 → 19,4 (19,4), Munitibar 28,5 → 21,9 (24,3), Areatza 13,6 → 11,3 (11,6) y Zeanuri 21,3 → 17,8 (18,1), este buscando la posición.
- **Hay que buscar la jugada**: Eibar 30,7 → 26,1 (26,1), con una presa, un bosque y cuatro suelos.
- **Elduain** se queda a una décima: 8,5 → 7,3 (7,2). Con las piezas de antes, una búsqueda parecida llegaba a 7,4. Sus otros 17 escenarios, entre PC y móvil, se superan.
- **Arratzu** tampoco se supera: 3,2 → 2,8 (2,7), a una celda del objetivo. De sus 26 celdas inundadas, 16 están en el propio cauce, donde solo actúa la presa.
- **Sin repetir desde el ajuste**: Asparrena, Larraul, Oiartzun y Galdames, que antes se superaban.

**Retos comprobados antes, con otros objetivos** (24/12/2026, antes de respetar las hondonadas del casco, banco en Node con el mismo motor y jugadas de sentido común, sin buscar la mejor: una presa y un bosque aguas arriba y el resto suelo permeable donde se inunda el casco). Euri-jasa, rejilla móvil, bajada de la inundación con seis piezas:

| | Oiartzun | Usurbil | Ondarroa | Hondarribia | Bilbo | Gasteiz | Donostia | Tolosa | Laudio |
|---|---|---|---|---|---|---|---|---|---|
| Gaur (se pide 15 %) | 21 | 40 | 19 | 51 | 52 | 37 | 43 | 56 | 33 |
| 2050 (22 %) | 15 | 36 | 17 | 28 | 43 | 38 | 42 | 50 | 23 |
| 2100 (30 %) | 12 | 23 | 7 | 27 | 33 | 35 | 42 | 43 | 20 |

- **Jugador intuitivo**: esa jugada sabe dónde se inunda. Aparte se probaron jugadas al azar pero sensatas, sin saberlo: 1 o 2 presas aguas arriba, 1 a 3 bosques en laderas y 2 o 3 suelos junto al casco y el río, con 40 m de imprecisión. Con dos piezas de cada, en Euri-jasa, hoy ganan todas en Bilbo, Usurbil, Tolosa y Ondarroa, y al menos nueve de cada diez en Oiartzun. En 2100 no gana ninguna en Bilbo ni en Ondarroa y sí cuatro de cada diez en Tolosa. En Oiartzun, 2100 se supera con tres o cuatro presas repartidas por las dos cabeceras.
- **Hoy** (antes del último ajuste de alcance): de 29 municipios probados (los destacados y 18 al azar), 28 se inundan y 25 se superan así en Euri-jasa. Casi siempre bastan cuatro piezas.
- **2050 y 2100** (también antes de ese ajuste): en la muestra de 18, esa misma jugada supera 9 de los 17 que se inundan en 2050 y 3 en 2100. Para los demás hay que afinar. En Ondarroa, con el corte único del 15 %, 2100 con Euri-jasa se supera sin ninguna presa, con cuatro bosques aguas arriba y dos suelos en el casco: 34,7 → 24,3 en PC (se pide 29,5) y 31,4 → 25,3 en móvil (26,7).
- **La trampa del muro sigue ahí**: tres muros junto al cauce no mejoran casi nada y en Oiartzun, Hondarribia o Tolosa empeoran la inundación.

Los porcentajes que se piden en esta tabla, las piezas y los suelos fuera del casco son los de entonces.

**Límites conocidos**:

- Ibarra, Errigoiti e Itsasondo casi nunca se ganan a ojo: buena parte del agua se estanca lejos del río.
- Muskiz, Arratzu y Galdames no se superaban hoy en Euri-jasa con esas jugadas. En 2100, con el corte del 15 %, Muskiz y Galdames sí se superaban antes del ajuste del 30/12/2026; no se han repetido.
- **Arratzu, con Euri-jasa, no tiene jugada ganadora conocida** ni en Gaur ni en 2100. Sin piezas → la mejor (lo que se pide): en PC, 3,0 → 2,7 (2,6) y 3,2 → 2,8 (2,7); en móvil, 4,1 → 3,5 (3,4) en las dos épocas. En móvil, Gaur sí se ganaba antes del ajuste (3,3). Con Zirimiri luzea y con Zaparrada, en Gaur, sí se gana. **Elduain** en 2100 con Euri-jasa y en PC se queda en 7,3 (7,2). Son búsquedas limitadas: no prueban que sea imposible.
- Laudio en 2100 con Euri-jasa: la mejor jugada encontrada en una búsqueda corta baja un 24 %. No llegaba al 30 % que se pedía antes; ahora se pide un 15 %.
- Usurbil sigue siendo fácil en 2050 y 2100: su inundación es pequeña y viene sobre todo de lluvia que se queda en el llano, y el suelo permeable la absorbe.
- Las marcas guardadas antes de este cambio se conservan, aunque se lograran con otras piezas y otros objetivos.

La simulación es una aproximación didáctica y no sustituye al mapa oficial de URA.

## Licencia

El código fuente tiene licencia MIT (`LICENSE`). Esa licencia cubre solo el código, no los datos de terceros: la cartografía, el relieve, la precipitación y el índice municipal conservan las suyas, que se detallan en «Fuentes», y quien los reutilice tiene que cumplirlas y citar su origen. La tipografía Fraunces tiene licencia SIL OFL 1.1 (`public/fonts/fraunces-OFL.txt`). La estética de la maqueta se inspira en Cloudburst Map, sin usar su código ni sus materiales.

## Límites del modelo

El motor calcula lluvia, relieve, ríos que entran en la maqueta y, en la costa, un nivel medio del mar fijo por época. No modela alcantarillado, embalses, ríos soterrados, karst ni mareas u oleaje. La ventana «i» lo dice en los dos idiomas (`iturriak.kredituak`); la pantalla de juego no cambia.

## Fuentes

Las mismas que enseña el botón «i», con sus enlaces (`iturriak` en `src/i18n/UI-TEXTOS-EU-ES.json`).

- **Inundabilidad, ríos, masas de agua de transición y mar**: URA, Agencia Vasca del Agua, WMS_URA (geoEuskadi), capas `has_rios`, `inundabilidad_inundabilidad_CAPV_500`, `has_masas_agua_transicion_CAPV` y `eema_costeras`. Eusko Jaurlaritza / Gobierno Vasco, CC BY 4.0. https://opendata.euskadi.eus/catalogo/-/geograficos/servicio-de-visualizacion-de-las-capas-de-la-agencia-vasca-del-agua-ura/
- **Nombres de los ríos**: URA, red hidrográfica y masas de agua de la CAPV, ficheros publicados por geoEuskadi. https://www.geo.euskadi.eus/cartografia/DatosDescarga/Aguas_Interiores/HIDROGRAFIA/
- **Cartografía base y edificaciones**: geoEuskadi, WMS_KARTOGRAFIA. Eusko Jaurlaritza / Gobierno Vasco, CC BY 4.0. https://opendata.euskadi.eus/catalogo/-/sevicio-de-visualizacion-de-cartografia-base-y-cartografia-derivada-de-la-comunidad-autonoma-del-pais-vasco/
- **Precipitación media anual**: Escenarios proyectados de cambio climático en el País Vasco (Open Data Euskadi, Gobierno Vasco y Neiker-Tecnalia, CC BY 4.0, rejilla 1 km prcptot 1971-2000). https://opendata.euskadi.eus/catalogo/-/escenarios-proyectados-de-cambio-climatico-en-el-pais-vasco/. Conjunto relacionado: Atlas Climático del País Vasco, https://opendata.euskadi.eus/catalogo/-/informes-estudios/atlas-climatico-del-pais-vasco/
- **Municipios y límites administrativos**: Límites administrativos del País Vasco (Open Data Euskadi), CC BY 4.0, https://opendata.euskadi.eus/catalogo/-/limites-administrativos-del-pais-vasco/, y relación de 252 municipios del INE (2026). Índice preparado con apoyo de OpenStreetMap (ODbL) y Wikidata (CC0).
- **Qué sale de OpenStreetMap en el índice municipal** (`public/data/municipios-euskadi.json`; el detalle está en su campo `sources`): © colaboradores de OpenStreetMap, licencia ODbL 1.0, https://www.openstreetmap.org/copyright.
  - `lat` y `lon`: nodos `place` (city, town o village) de cada municipio. El 27/12/2026, 243 de los 252 coinciden con un nodo de OpenStreetMap a menos de 15 m. Excepciones: Amoroto, Arantzazu, Errigoiti y Munitibar-Arbatzegi Gerrikaitz, sin nodo propio, usan la coordenada de Wikidata; en Ondarroa, Gasteiz, Donostia, Hondarribia y Oiartzun el centro del encuadre se ajustó a mano.
  - `isCoastal`: se obtuvo cruzando la línea de costa (`natural=coastline`) y los límites municipales de OpenStreetMap con la capa `has_masas_agua_transicion_CAPV` de URA. El 30/12/2026 se corrigieron cinco municipios sin mar ni ría en su encuadre (ver «Costa o interior»).
  - Los demás campos no proceden de OpenStreetMap: `name` y `nameEs` son de Wikidata, contrastados con el INE; `river` y `riverEs`, de URA; `precipitacionAnualMm`, de los Escenarios proyectados de cambio climático; `id`, `alt`, `province`, `featured`, `sideKm`, `core` y `closedBasin` son propios o derivados de los anteriores.
- **Relieve 3D**: © Mapterhorn, https://mapterhorn.com/attribution/. CC BY 4.0.
- **Subida del nivel medio del mar** (+26 cm en 2050 y +75 cm en 2100): Ihobe / AZTI (Urban Klima 2050). Ihobe da 26 cm para 2050 y entre 51 cm y 1 m para 2100; los 75 cm del juego son un valor intermedio de esa horquilla. https://urbanklima2050.eu/es/ihobe-reune-a-los-principales-agentes-implicados-en-la-adaptacion-al-cambio-climatico-del-litoral-vasco/noticia/231/
- **Incremento de lluvias extremas**: Ihobe, INPLU, estudio de inundación pluvial en escenarios de cambio climático, CC BY 3.0. Con el RCP 8.5, su media para la lluvia máxima en una hora sube entre un 14 y un 23 % en 2041-2070 y entre un 18 y un 23 % en 2071-2100, con mucha incertidumbre. El juego lo simplifica: el pico de lluvia sube del 6 al 14 % en 2050 y del 11 al 30 % en 2100, según el tipo de lluvia (`PEAKS` en `src/sim/config.ts`). https://www.euskadi.eus/web01-a2kulond/es/contenidos/ds_geograficos/md_ideeu_inund_pluv_camb_clim/es_def/index.shtml
- **Motor 3D**: Three.js, licencia MIT.
- **Tipografía de la marca**: Fraunces, © 2018 The Fraunces Project Authors, SIL OFL 1.1. https://github.com/undercasetype/Fraunces

Los datos de Open Data Euskadi encajan en tres categorías de datos de alto valor de la UE (observación de la Tierra y medio ambiente, geoespacial y meteorología): Directiva (UE) 2019/1024 y Reglamento de Ejecución (UE) 2023/138.
