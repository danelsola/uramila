# GARAPENA · Uramila · Uraren bidea

Garapen egunkari publikoa, VI. Open Data Euskadi 2026 lehiaketaren 4.6 oinarria dokumentatzeko: AA-tresnen erabilera gardena eta egilearen esku-hartze sortzailea, teknikoa eta analitikoa.

*Resumen en castellano: diario público de desarrollo de Uramila. Recoge la autoría y las decisiones iniciales, las iteraciones descartadas, los problemas reales detectados y corregidos por el autor, el uso de herramientas de IA por fases, las peticiones WMS reales a los servicios oficiales y las instrucciones de despliegue y escalabilidad.*

## 1. Egiletza, helburua eta hasierako erabakiak

- **Egilea:** Danel Solabarrieta, pertsona fisikoa. Kode irekia, MIT lizentzia.
- **Helburua:** uholdeei buruzko informazio teknikoa herritarrei eta ikasleei hurbiltzea, 60-90 segundoko minijoko dibulgatibo baten bidez.
- **Lerro gorria:** Uramila 3Dko minijoko dibulgatibo garbia, erakargarria eta jostagarria da, Cloudburst Mapen estetikarekin. Ez da udalentzat edo teknikarientzat egindako GIS tresna bat, eta pantaila ez da datuz betetzen.
- **Diseinu printzipioa:** «lehenik jokatu, gero ikasi». Jolasean pantaila garbia; azalpenak eta dibulgazio fitxak amaieran, jokalariak eskatuta.
- **Hizkuntza:** aplikazioa beti euskaraz hasten da, eta gaztelania berdintasunean eskaintzen du.
- **Lurralde eremua:** Euskadiko hiru lurralde historikoak (Araba, Bizkaia eta Gipuzkoa), datu ofizial irekien kalitate bera dutelako udalerri guztietan. Nafarroa eta Iparralde eskalagarritasunaren atalean aipatzen dira.
- **Marka:** «Ibaiari lekua itzuli» izenetik «Ibaiari» izenera, eta gero «Uramila» izenera (2026-12-24). Azpititulua: «Uraren bidea».

## 2. Baztertutako iterazioak eta arrazoiak

| Iterazioa | Erabakia | Arrazoia |
|---|---|---|
| Kostaldeko olatuak | Baztertua; itsas mailaren igoera baino ez, itsasadarretan | Pantaila eta eredua sinplifikatzeko |
| 1983 jokatzeko agertoki gisa | Baztertua; erreferentzia historiko gisa geratzen da | Eskuragarri zeuden datuek ez zuten tokiko errealitatea islatzen |
| «Eskailera klimatikoa» modu bereizia (Gaur, 2050, 2100 hiru txandatan) | Baztertua; 3×3 modu libre bakarra | Fluxu bakarra, garbiagoa eta laburragoa |
| «Azken pieza» (euria ari duela pieza bat jartzea) | Hasieran baztertua; azken bertsioan sartuta dago | Piezak euria hasi aurretik jartzen dira, baina sei piezetakoren bat libre geratzen bada, bakar bat jar daiteke euria ari duela: ikusitakoari erantzuteko aukera ematen du, planifikazioa ordezkatu gabe |
| Herri bakoitzeko helburua leiho modal batean | Baztertua; txartel labur ez blokeatzailea | Modalak klik bat gehitzen zuen eta «lehenik jokatu» printzipioa hausten zuen |
| Ondarroa herri pilotu bakarra | 2026-12-24an Euskadiko udalerri guztietara zabaldu zen | Datu ofizial berak daude udalerri guztietan |
| Emaitzako metro kubikoak (m³) | Kentzea erabaki zen 2026-12-25eko kanpo auditoriaren ondoren | Kalibrazio fisikorik gabeko zehaztasun faltsua ematen zuten; azalpen kualitatiboa eta maketan urpean dagoen azaleraren ehunekoa geratzen dira |

## 3. Egileak detektatu eta zuzendutako arazo errealak

- **Ondarroako portua eta itsasadarra (2026-12-23):** Danelen proba errealean, arrantza portuko dartsena lur krematsua bezala agertzen zen, eta ez ura bezala. Mapterhorn erliebeko teilek dartsena 0,00 m-tik gora uzten zuten (itsasgora, ontziak eta leuntzea). Konponbidea: `WMS_URA` zerbitzuko `has_masas_agua_transicion_CAPV` geruza, Euskadi osora orokortua.
- **Bilbo, Donostia eta Gasteiz (2026-12-24):** `Euri-jasa` euriarekin helburua ia ezinezkoa zen. Danelen erabakia: beti sei pieza, helburua % 15era jaistea arro edo hiri handietan, eta zergatia azaltzea. Ondarroak bere kalibrazioa eta % 35eko helburua mantendu zituen; 2026-12-30etik, helburua % 15ekoa da Ondarroan ere.
- **Oiartzun (2026-12-24):** Danel konturatu zen Oiartzun (Gaur + Euri-jasa) ezin zela irabazi. Arrazoia ez zen piezen erradioa: aurreko enkadraketak uraren zati handi bat Lezoko putzu batean pilatzen zuen, eta ibai bat bi aldiz kontatzen zuen. Oiartzun bere haranean berriro enkadratu zen, basoaren marruskadura doitu zen, eta presaren atzerapena metrotan berdindu zen mugikorreko eta ordenagailuko sareen artean.
- **Basauri eta Legorreta:** ibaiaren zenbaketa bikoitzaren akats bera zuzendu zen. Baliarrainen zuzenketak `Zirimiri luzea` okertzen zuen, eta aurreko datuetara itzuli zen.
- **Lurzoruaren kolorea:** Oiartzun, oso berdea dena, tonu horixkarekin agertzen zen. Danel urteko batez besteko prezipitazio errealaren araberako gradientea aukeratu zuen (berde atlantikoa isurialde kantauriarrean, harri epela Arabako Errioxan).
- **Eraikinik gabeko udalerriak:** `EDI_FONDO_URBANO` geruzak ez du edukirik 156 udalerri txiki edo ertainetan. Konponbidea: `EDI_GENERICAS` geruza ofiziala erreserba gisa.
- **Toponimia ofiziala:** gaztelaniazko izenak Eusko Jaurlaritzaren irizpide ofizialera egokitu ziren (INE 2026 eta Euskaltzaindia). 42 udalerrik dute gaztelaniazko forma desberdina.
- **2026-12-25eko kanpo auditoriaren ondorengo erabakiak:** metro kubikoak kentzea, «Uholde-arrisku ofiziala» ordez «URAren uholde-eremuak» erabiltzea (geruza arriskugarritasunarena da, ez arrisku ofizialarena), gaztelaniazko bertsioan euskaraz geratzen ziren testuak garbitzea, kredituak lehen pertsona singularrean jartzea, eta teklatu bidezko kokapen lagundua gehitzea, testuz deskribatutako eremuekin. Aldaketa horiek aplikazioan txertatu eta egiaztatu dira.
- **Mutriku eta 252 udalerrien hobekuntzak (2026-12-26):** Danelen proba errealean ikusi zen Zubiaga plazako sakonunea lautu egiten zela; motorra doitu zen hiriguneko sakonuneak errespetatzeko, `L` teklaren lasterbidea zuzendu zen bilatzailean ez sartzeko, eta 252 udalerrietako ibaien izenak geoEuskadi/URA sare ofizialarekin bateratu ziren.
- **15 udalerritako proba-txanda eta zorroztasun zientifikoa (2026-12-27):** Danelek uholde berriak izan dituzten 15 udalerritan egindako probetan (Galdakao, Güeñes, Mungia, Asparrena, Agurain, Berantevilla...) detektatu eta zuzendutako hobekuntzak: `Lurzoru iragazkorra` hiriguneko maskara ofizialera (`WMS_KARTOGRAFIA`) mugatzea (asfaltoa edo hormigoia dagoen tokira bakarrik) eta zailtasun-helburua bateratzea; barnealdeko herrietan ibai nagusiaren norabidea ertzetan modu sotilean adieraztea; ondoko herrigune batek eraikinak eta etiketa ezkutatzea saihestea (Güeñes); `Ausazko herria` botoia gehitzea; eta «Gehiago jakin» atalean zorroztasun instituzionala (URA, foru-aldundiak eta MERLIN/EHU) eta egurrezko presa iragazkorren (*leaky dams*, Erresuma Batua eta Europa erdialdea) testuingurua argitzea.
- **Lehiaketarako kanpo auditoriaren ondorengo aldaketak (2026-12-27):** jokoaren emaitza eta URAren geruza ofiziala guztiz bereiztea (mapa ofiziala irekita dagoela, emaitzaren txartelak ez du jokoaren ehunekorik erakusten); adierazleari «Hiriguneko azalera urpean (jokoan)» izena jartzea, eta piezen eragina handituta dagoela ohartaraztea; `Eusko Jaurlaritza / Gobierno Vasco` aitortza eta `WMS_URA` fitxaren esteka gehitzea; kartografia-geruzaren bat falta denean aldi baterako oharra erakustea; eta Ondarroako ordenagailuko eta mugikorreko emaitzak berriro neurtzea (`README.md`). Ez da fisika aldatu, ezta udalerrien kalibrazioa ere.
- **Piezen arauak, ibaiertzeko basoa eta itxura (2026-12-29):** Danelen erabakiz, partida bakoitzean egurrezko presa bakarra jar daiteke, eta ibaiertzeko basoa ezin da etxeen gainean landatu; lurzoru iragazkorra, berriz, bai. Koniferoen ordez, ibaiertzeetako zuhaitz hostozabalak daude orain: haltzak, lizarrak eta sahatsak. Zailtasuna ukitu aurretik neurtu zen arau berriekin Bilbo, Donostia eta Gasteiz irabaz daitezkeela `Gaur` agertokian, eta hala da hiru euri motekin: ez da helbururik aldatu. Interfazean, urdin iluna botoi nagusirako bakarrik gorde da, amaierako txartela baxuagoa da mugikorrean, eta uraren urdin guztiak familia berekoak dira. Maketan ez dago apaingarrizko baserririk edo zuhaitzik: eraikin guztiak datu errealetatik datoz, eta zuhaitz guztiak jokalariaren piezak dira.
- **Zorroztasun hidrologikoa (2026-12-30):** Aia, Zestoa, Amoroto, Gatika eta Berriatua barnealdeko udalerritzat hartzen dira orain, haien enkadraketan ez baitago itsasorik ez itsasadarrik; 50 udalerri geratzen dira kostaldekotzat. Eltziegon, Ebro da maketako ibaia. «i» leihoan, `eema_costeras` geruza eta klima-iturriak (Urban Klima 2050 eta INPLU) aitortzen dira, eta ereduak zer ez duen simulatzen azaltzen da. Usurbilen eta gainerako itsasadarretan, geziek ibaia nondik sartzen den erakusten dute.
- **Helburu bakarra eta piezen oreka (2026-12-30):** uholdearen eragina % 15 murriztea da helburua 252 udalerrietan eta hiru agertokietan, Ondarroan ere bai. Ondarroatik kanpo, lurzoru iragazkorrak eraikinetan eta kaleetan bakarrik xurgatzen du ura: lehen, belardietan ere xurgatzen zuen, eta basoak baino gehiago laguntzen zuen herri txikietan. Ibaiertzeko basoak 210 m-ko erradioa du orain, eta lurzoruak baino ur gehiago xurgatzen eta gordetzen du. Emaitzak berriro neurtu ziren (`README.md`).
- **Azken auditoria (2026-12-31):** kamerak ez du jauzirik egiten hasierako hegaldian leihoaren tamaina aldatzen bada. Amaierako txarteletik irekitako mapa ofiziala ixtean, teklatuaren fokua mapa ireki zuen botoira itzultzen da. «Gehiago jakin» leihoko artikuluen estekek leiho berria irekitzen dutela jakinarazten diote pantaila-irakurleari.

## 4. AA-tresnen erabilera gardena (4.6 oinarria)

Danel Solabarrietak asmatu, zuzendu eta balioztatu du proiektua. AA-tresnak laguntzaile izan dira, haren erabakien pean. Taula hau bat dator lehiaketako memoriaren 7. atalarekin.

| Tresna | Lagundu zuen fasea | Egileak erabaki eta egiaztatu zuena |
|---|---|---|
| Grok | Iturri ofizialen ikerketa, `WMS_URA` zerbitzuaren proba eta plan nagusia (2026-12-23) | Minijoko dibulgatiboaren kontzeptua, estetika, elebitasuna, olatuak eta 1983 agertokia baztertzea, Ondarroa pilotu gisa |
| Grok Bot (koordinatzailea eta espezialistak) | Datuen egiaztapena, udalerrien katalogoa, zehaztapenak, Claude Coderako briefak eta dokumentazioa | Lurralde eremua, jokagarritasunaren oreka, helburuak herri bakoitzeko, marka |
| Claude Code (Opus 5.6) | Kodearen inplementazioa, proba automatizatuak eta arazketa | Aldaketa bakoitzaren onarpena, ordenagailuko eta mugikorreko proba errealak |
| ChatGPT | Kanpo auditoria kritikoa, epaimahai zorrotz baten ikuspegitik (2026-12-25) | Kritikak iragaztea eta zein hobekuntza aplikatu erabakitzea |
| Elia eta Latxa | Euskarazko testuen kontrastea | Euskarazko testuen eta toponimiaren azken zuzenketa |

Lehiaketako memoria ere AA laguntzarekin prestatu da. Egileak proiektua probatu, iturri ofizialekin kontrastatu eta zuzendu du. Egunkari honetako erabakiak datarekin jasota daude.

## 5. Web zerbitzu ofizialen berrerabilpen egiaztagarria

Uramilak geoEuskadiren WMS zerbitzuak zuzenean eskatzen ditu nabigatzailetik. Beheko eskaerak Ondarroako enkadraketari dagozkio (EPSG:3857), eta 2026-12-25ean egiaztatu dira: guztiek HTTP 200 eta PNG RGBA irudia itzuli dute, edukiarekin. `eema_costeras` geruzaren eskaera 2026-12-31n egiaztatu da, emaitza berarekin.

### WMS_URA (URA, Uraren Euskal Agentzia)

```
https://www.geo.euskadi.eus/WMS_URA?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=inundabilidad_inundabilidad_CAPV_500,has_rios&STYLES=&CRS=EPSG:3857&BBOX=-273731.0,5358271.0,-268507.0,5363495.0&WIDTH=1024&HEIGHT=1024&FORMAT=image/png&TRANSPARENT=TRUE
```

```
https://www.geo.euskadi.eus/WMS_URA?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=has_rios&STYLES=&CRS=EPSG:3857&BBOX=-273731.0,5358271.0,-268507.0,5363495.0&WIDTH=1024&HEIGHT=1024&FORMAT=image/png&TRANSPARENT=TRUE
```

```
https://www.geo.euskadi.eus/WMS_URA?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=has_masas_agua_transicion_CAPV&STYLES=&CRS=EPSG:3857&BBOX=-273731.0,5358271.0,-268507.0,5363495.0&WIDTH=1024&HEIGHT=1024&FORMAT=image/png&TRANSPARENT=TRUE
```

```
https://www.geo.euskadi.eus/WMS_URA?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=eema_costeras&STYLES=&CRS=EPSG:3857&BBOX=-273731.0,5358271.0,-268507.0,5363495.0&WIDTH=1024&HEIGHT=1024&FORMAT=image/png&TRANSPARENT=TRUE
```

| Geruza | Funtzioa jokoan |
|---|---|
| `inundabilidad_inundabilidad_CAPV_500` | URAren uholde-eremu ofizialak (10, 100 eta 500 urte), «URAren uholde-eremuak» botoian erakusten direnak |
| `has_rios` | Ibaia beti ikusgai, eta uraren ibilbidea fintzeko |
| `has_masas_agua_transicion_CAPV` | Itsasadarrak, dartsenak eta estuarioak; erliebeak 0 m-tik gora uzten dituen ur azalerak zuzentzeko |
| `eema_costeras` | Itsasoa eta kostaldeko portuak; kostaldeko udalerrietan, erliebea ur-azaleraren mailara zuzentzeko |

### WMS_KARTOGRAFIA (Eusko Jaurlaritza)

```
https://www.geo.euskadi.eus/WMS_KARTOGRAFIA?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=EDI_FONDO_URBANO&STYLES=&CRS=EPSG:3857&BBOX=-273731.0,5358271.0,-268507.0,5363495.0&WIDTH=1024&HEIGHT=1024&FORMAT=image/png&TRANSPARENT=TRUE
```

```
https://www.geo.euskadi.eus/WMS_KARTOGRAFIA?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=EDI_GENERICAS&STYLES=&CRS=EPSG:3857&BBOX=-273731.0,5358271.0,-268507.0,5363495.0&WIDTH=1024&HEIGHT=1024&FORMAT=image/png&TRANSPARENT=TRUE
```

```
https://www.geo.euskadi.eus/WMS_KARTOGRAFIA?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=RED_TRANS_VIA_URBANA&STYLES=&CRS=EPSG:3857&BBOX=-273731.0,5358271.0,-268507.0,5363495.0&WIDTH=1024&HEIGHT=1024&FORMAT=image/png&TRANSPARENT=TRUE
```

```
https://www.geo.euskadi.eus/WMS_KARTOGRAFIA?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=RED_TRANS_EJES_RED_VIARIA&STYLES=&CRS=EPSG:3857&BBOX=-273731.0,5358271.0,-268507.0,5363495.0&WIDTH=1024&HEIGHT=1024&FORMAT=image/png&TRANSPARENT=TRUE
```

| Geruza | Funtzioa jokoan |
|---|---|
| `EDI_FONDO_URBANO` | Eraikinak eta hiri eremuaren maskara |
| `EDI_GENERICAS` | Eraikinen erreserba, `EDI_FONDO_URBANO` hutsik dagoen 156 udalerrietan |
| `RED_TRANS_VIA_URBANA` | Hiriguneko kaleak |
| `RED_TRANS_EJES_RED_VIARIA` | Errepideen ardatzak, enkadraketa zabalagoetan |

### Datu ofizialak eta simulazioa

- **Datu ofizialak:** erliebea (Mapterhorn, LiDAR CNIG/IGN), eraikinak eta kaleak (`WMS_KARTOGRAFIA`), ibaiak eta uholde-eremuak (`WMS_URA`), urteko prezipitazioa (Eusko Jaurlaritza eta Neiker-Tecnalia) eta udalerrien zerrenda (INE 2026).
- **Simulazio dibulgatibo sinplifikatua:** euriaren intentsitatea, uraren mugimendua, piezen eragina eta maketan urpean geratzen den azalera. Ez da eredu hidrauliko ofiziala, ezta iragarpena ere.
- **URAren uholde-eremuak** alderatzeko erakusten dira. Arriskugarritasunaren kartografia dira, eta uholde-eremurik ez egoteak ez du arriskurik eza bermatzen.

## 6. Despliegue erreproduzigarria eta eskalagarritasuna

### Konpilazioa

```
npm install
npm run build
```

Emaitza `dist/` karpetan geratzen da: fitxategi estatikoak, bide erlatiboekin. Tokian probatzeko: `npm run dev`.

### Argitalpena

- **GitHub Pages** edo **Cloudflare Pages**: `dist/` karpeta ostatatze estatikoan argitaratzen da, eta `uramila.eus` domeinua lotzen zaio. Ez du zerbitzari propiorik ez datu-baserik behar.
- **Kanpoko mendekotasunak:** Mapterhorn erliebeko teilak eta geoEuskadiren WMS zerbitzuak. Zerbitzu horietakoren bat erortzen bada, dagokion geruza ez da kargatzen. Kartografia-geruza bat falta bada, jokoak aurrera jarraitzen du eta aldi baterako ohar bat agertzen da: «Kartografia-datu osatugabeak».

### Beste lurralde batzuetara eramatea

Beste udalerri edo lurralde batzuk (Nafarroa edo Iparralde, adibidez) gehitzeko, hauek egokitu behar dira:

1. Udalerrien katalogoa (`municipios-euskadi.json`): identifikatzailea, izenak, koordenatuak, kostaldea den ala ez, eta urteko prezipitazioa.
2. Erliebea: Mapterhorn globala da, baina iturriaren atribuzioa egiaztatu behar da.
3. WMS geruzak: `WMS_URA` eta `WMS_KARTOGRAFIA` Euskadikoak dira. Nafarroan edo Iparralden baliokideak diren zerbitzuak bilatu behar dira, edo, halakorik ezean, geruza horiek gabe utzi.
4. Testuak: hizkuntzak eta toponimia ofiziala.
5. Jokagarritasuna: herri bakoitzeko helburua eta piezen kalibrazioa, proba errealekin.

Egokitzapenak lana eskatzen du, baina kode irekiak baliokide bat hutsetik garatzea saihesten du.

---

**Egiletza:** Danel Solabarrieta, 2026. MIT lizentzia. Cloudburst Map inspirazio bisuala izan da; ez dut haren koderik edo materialik erabili.
