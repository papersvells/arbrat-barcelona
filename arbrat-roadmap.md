---
type: roadmap
description: Document viu d'idees i backlog per a la futura web de l'arbrat de Barcelona.
version: "1.44"
created: 2026-12-17T21:06:00
updated: 2026-12-25T23:46:00
creator: deepseek-flash
---
# Roadmap — Arbrat de Barcelona

## 1. Visió i objectius

- **Objectiu:** una web interactiva que expliqui i visualitzi l'arbrat de Barcelona a partir de dades obertes: evolució temporal d'espècies, mapes, fitxes d'arbres notables, estadístiques per barri i districte i creuaments amb altres dades.
- **Eix principal:** timeline de composició i evolució d'espècies (nombres absoluts, quota i índex), complementat amb mapa, rànquings, comparador territorial, fitxes d'espècie i anàlisi avançada d'altes i baixes, substitucions, diversitat i gestió.
- **Arquitectura:** web estàtica amb dades precalculades; sense backend, ràpida de carregar i desplegable a GitHub Pages, Netlify o Cloudflare Pages.
- **Principis:**
  - No inventar dades ni omplir buits sense indicar-ho.
  - Traçabilitat de fonts, dates i criteris de normalització.
  - Idioma de la interfície i la documentació: català.
  - Accessibilitat, disseny responsive i URL compartibles.
  - Respectar la llicència CC-BY 4.0 i l'atribució de l'Ajuntament de Barcelona i de les fonts externes.

---

## 2. Abast i inventaris d'arbrat

### 2.1 Els tres inventaris

Els tres datasets són complementaris i no se solapen: cada exemplar és viari, de zona o de parcs. Tenen la mateixa estructura de 22 camps i codis (`codi`) disjunts, així que es poden concatenar afegint una columna `ambit`.

| Àmbit | On és l'arbre | Registres (2026_3T) | Historial |
|---|---|---:|---|
| **Viari** (`arbrat-viari`) | Carrers, generalment en escocell a la vorera | 145.034 (140.271 arbres + 4.763 palmeres) | 2018_1T – 2026_3T (35 trimestres) |
| **Zona** (`arbrat-zona`) | Places, parterres, glorietes i petits espais enjardinats | 43.902 (42.161 arbres + 1.741 palmeres) | 2018_2T – 2026_3T (34 trimestres) |
| **Parcs** (`arbrat-parcs`) | Dins d'espais verds i parcs | 33.336 (31.009 arbres + 2.327 palmeres) | 2021_1T – 2026_3T (23 trimestres) |

- **Total ciutat (2026_3T):** 222.272 exemplars.
- **Espècies dominants:**
  - Viari: Plàtan, Lledoner, Acàcia del Japó, Tipuana, Mèlia.
  - Zona: Tipuana, Pi pinyoner, Plàtan, Xiprer, Pi blanc.
  - Parcs: Pi pinyoner, Pi blanc, Olivera, Tipuana, Alzina.
- **Recursos:** `arbrat-zona` té 92 recursos (34 trimestres en CSV) i `arbrat-parcs` 48 recursos (23 trimestres en CSV).
- **Format:** CSV trimestral (~43 MB comprimit cadascun per viari; JSON també disponible però no és necessari per al pipeline).

### 2.2 Detall del viari i camps

- Camps actuals (estructura de 22 camps des del 23/03/2021): `codi`, `x_etrs89`, `y_etrs89`, `latitud`, `longitud`, `tipus_element`, `espai_verd`, `adreca`, `cat_especie_id`, `cat_nom_cientific`, `cat_nom_castella`, `cat_nom_catala`, `categoria_arbrat`, `data_plantacio`, `tipus_aigua`, `tipus_reg`, `geom`, `catalogacio`, `codi_barri`, `nom_barri`, `codi_districte`, `nom_districte`.
- Camps antics (només disponibles abans del 2021): `CODI`, `X_ETRS89`, `Y_ETRS89`, `LATITUD_WGS84`, `LONGITUD_WGS84`, `TIPUS_ELEMENT`, `ESPAI_VERD`, `ADRECA`, `ALCADA`, `CAT_ESPECIE_ID`, `NOM_CIENTIFIC`, `NOM_CASTELLA`, `NOM_CATALA`, `CATEGORIA_ARBRAT`, `AMPLADA_VORERA`, `DATA_PLANTACIO`, `TIPUS_AIGUA`, `TIPUS_REG`, `TIPUS_SUPERFICIE`, `TIPUS_SUPORT`, `COBERTURA_ESCOCELL`, `MIDA_ESCOCELL`, `VORA_ESCOCELL`.
- **A verificar:** l'arxiu d'idees esmenta alçada, perímetre de tronc, amplada de vorera i estat de copa com a camps del viari. A les dades inspeccionades consten alçada i amplada de vorera només en fitxers anteriors al 2021; no hi consta perímetre de tronc ni estat de copa. Cal confirmar-ho abans de documentar-ho a la web.
- El camp `Codi_Districte` / `codi_districte` i `Codi_Barri` / `codi_barri` enllacen directament amb la cartografia, el padró i altres datasets.

### 2.3 Estratègia d'abast

- Modelar els **tres àmbits des del principi** amb una columna `ambit`.
- Fer el **MVP centrat en viari** (relat més net i conegut, 2018–2026).
- Afegir zona i parcs amb un selector d'àmbit: `Viari`, `Zona`, `Parcs`, `Tota la ciutat`.
- A «Tota la ciutat», mostrar sempre el desglossament per àmbit i avisar de la disponibilitat desigual de dades.

### 2.4 Limitacions conegudes

1. **Tall metodològic el 23/03/2021:** canvi de format i filtratge d'estats. El nombre de registres baixa per aquest motiu, no només per tala o substitució. Marcar-ho visualment a les sèries.
2. **Cobertura temporal desigual:** fins al 2020 només hi ha viari + zona; parcs comença el 2021. Una sèrie «tota la ciutat» anterior al 2021 no inclou parcs.
3. **Nomenclatura variable:** p. ex. `Platanus x hispanica` → `Platanus × acerifolia`; noms catalans amb variants (`Melia; mèlia`, `-`, buits). Normalitzar per nom científic i taula de sinònims; usar `cat_especie_id` quan sigui fiable.
4. **És un inventari d'estat, no un historial d'esdeveniments:** no hi ha registre explícit de talades o plantacions. El camp `data_plantacio` és incomplet.
5. **Camps antics no comparables:** alçada, amplada de vorera, tipus de superfície, escocell, etc. només existeixen als fitxers anteriors al 2021. No serveixen per a un timeline llarg; com a molt, una vista històrica 2018–2020 amb avís.

### 2.5 Primera comprovació de dades (viari)

| Mètrica | 2018_1T | 2026_3T |
|---|---:|---:|
| Total registres | 156.254 | 145.034 |
| Arbres viaris | 150.927 | 140.271 |
| Palmeres viàries | 5.327 | 4.763 |
| Plàtan | 44.178 | 40.067 (-9,3%) |
| Lledoner | 19.478 | 19.387 (-0,5%) |
| Acàcia del Japó | 8.872 | 8.164 |
| Tipuana | 6.619 | 6.635 |
| Mèlia | 5.617 | 6.258 |

Conclusió: els plàtans baixen en absolut; els lledoners es mantenen i guanyen quota perquè el total baixa. Cal separar sempre xifra absoluta i quota.

---

## 3. Edat dels arbres i plantacions

- `data_plantacio` només està informat en una part dels registres: **13,8%** el 2018 i **21,8%** el 2026. La sospita del Sr. Víctor està confirmada: el camp existeix sobretot per a plantacions recents o documentades.
- **Exemple de la Rambla:** hi ha 214 plataners i només 19 tenen data de plantació (2008–2021, substitucions); els històrics no en porten cap.
- La web ha de distingir sempre **tres nivells d'edat**:
  1. **Data de plantació coneguda:** només arbres recents o documentats.
  2. **Any estimat de naixement:** arbres catalogats o notables, amb font (fitxa municipal, Viquipèdia, catàleg).
  3. **Desconeguda:** la gran majoria de l'inventari.
- Funcionalitats associades: mapes i distribucions de plantacions recents, distribució per anys de `data_plantacio`, i avís explícit del percentatge de cobertura.

---

## 4. Arbres notables, emblemàtics i monumentals

### 4.1 Fonts i catàlegs

- **Catàleg de la Generalitat — arbres monumentals:**
  - Pàgina oficial: `mediambient.gencat.cat`, categories AL (arbres locals), AC (arbres comarcals), AM (arbres monumentals).
  - Xifres: 299 arbres monumentals individuals + 3 arbredes declarades.
  - Problema: no hi ha dataset descarregable oficial i el portal de dades obertes de la Generalitat és clausurat. La llista estructurada més completa és la de la **Viquipèdia** («Llista d'arbres monumentals de Catalunya», per comarques, amb coordenades, protecció i any estimat de naixement); ja baixada com a `dades/barcelones.wiki.json`.
  - Novetat 2025: 24 arbres monumentals nous declarats, per primer cop amb exemplars al Barcelonès; les fitxes del Barcelonès encara no són penjades al web de la Generalitat.
- **Catàleg municipal d'arbres d'interès local:**
  - Dataset `arbres-interes-local` d'Open Data BCN: **208 registres**.
  - Format: CSV en UTF-16 i JSON ric amb descripció, nom científic, imatges i coordenades EPSG:4326.
  - L'inventari viari marca **674 arbres** amb `catalogacio=INTERÈS LOCAL`.
- **Altres candidats:** `categoria_arbrat = EXEMPLAR`, curació manual i catàlegs oficials addicionals.

### 4.2 Integració a la web

- Una sola capa de mapa i llistat amb:
  1. Els 208 arbres d'interès local del dataset municipal (amb descripció i imatges).
  2. Els arbres monumentals de la Generalitat al Barcelonès (via Viquipèdia, per manca de dataset oficial).
  3. Els 674 marcats `INTERÈS LOCAL` a l'inventari viari (només posició i espècie).
- **Fitxa per arbre:** espècie, adreça, barri, coordenades, edat en els tres nivells de la secció 3, protecció/catalogació, descripció, font i enllaç al mapa.
- **Fotos:** integrar imatges amb llicència i atribució (Wikimedia Commons via API, enllaços a Street View o fotos pròpies). Evitar copiar imatges sense permís.
- Destacar-los al mapa general i permetre filtrar-los com a capa pròpia.
- Revisar primer la cobertura real de `catalogacio` i complementar-la amb fonts oficials.

### 4.3 Casos emblemàtics documentats

- **El ginjoler del carrer Arimon:** exemplar catalogat d'interès local, «nascut cap al 1857», present al dataset municipal amb coordenades (Arimon 14 al dataset, Arimon 7 a la Viquipèdia; mateixes coordenades).

---

## 5. Cartografia, territori i població

### 5.1 Cartografia oficial

- **Dataset:** «Districtes i barris» (`20170706-districtes-barris`, codi `20170706_Districtes_Barris`) — unitats administratives de Barcelona.
- **Fitxer verificat:** `0301100100_UNITATS_ADM_POLIGONS.json`, a `dades/unitats-admin.zip`.
- **Contingut:**
  - **73 barris** (conjunt `010413`): polígons amb `DISTRICTE`, `BARRI`, `CODI_UA`, `NOM`.
  - **10 districtes** (conjunt `010412`), amb perímetre i àrea oficials.
  - **233 àrees estadístiques bàsiques (AEB)**, **1.068 seccions censals**, **74 zones auditades (ZUA)** i **40 grans barris**.
- **Formats:** GeoJSON/JSON, KML i SHP.
- **Clau de creuament:** `Codi_Districte` (01–10) i `Codi_Barri` (01–73), idèntics als de l'inventari d'arbres i al padró.

### 5.2 Població: padró municipal 2026

- **Dataset:** «Població de Barcelona agregada per barris i seccions censals» (fitxer `pad_mdbas.csv`; via Estadística BCN: `www.bcn.cat/estadistica/catala/dades/tpad/pdbarris/a2026/pad_mdbas.csv`).
- **Camps:** `Codi_Districte`, `Nom_Districte`, `Codi_Barri`, `Nom_Barri`, `AEB`, `Seccio_Censal`, `Valor` (habitants).
- **Referència:** 2026-01-01. **Total: 1.729.963 habitants.**
- Ve per secció censal, així que es pot agregar a qualsevol nivell (barri, AEB, districte).
- **Font de veritat:** `dades/pad_mdbas_2026.csv` (les taules resum són còpia generada el 2026-12-17).

| Codi | Districte | Habitants |
|---|---|---:|
| 1 | Ciutat Vella | 115.829 |
| 2 | Eixample | 277.353 |
| 3 | Sants-Montjuïc | 196.040 |
| 4 | Les Corts | 83.773 |
| 5 | Sarrià-Sant Gervasi | 152.943 |
| 6 | Gràcia | 126.830 |
| 7 | Horta-Guinardó | 183.006 |
| 8 | Nou Barris | 183.280 |
| 9 | Sant Andreu | 158.284 |
| 10 | Sant Martí | 252.625 |
| | **Total** | **1.729.963** |

> La taula completa dels 73 barris és a `ARXIU-PROJECTE.md` (secció 5.3) i al CSV de referència.

### 5.3 Mètriques i visualització territorial

- Creuar arbrat amb població i superfície per calcular **arbres per habitant** i **arbres per km²** per barri i districte.
- Mapes de barris i districtes amb **Leaflet** (lleuger, ideal per a web estàtica) o **MapLibre GL JS** (vectorial, més modern); decisió oberta.
- Dues capes base: districtes (visió general) i barris (la que interessa per estadístiques).
- Arbres com a capa de punts clusteritzats (`Leaflet.markercluster` o equivalent): 146.000 punts són massa sense agrupar.
- Mapes de fons: **OpenStreetMap** o **CARTO Positron** (minimalista, deixa els colors de les dades al davant). Tots dos gratuïts per a aquest ús.

---

## 6. Funcionalitats de la web

### 6.1 Nucli: timeline interactiu

- Selector de mètrica: **nombres absoluts**, **quota (%)** o **índex 2018 = 100**.
- Cerca i selecció d'espècies (fins a 5–6 simultànies).
- Filtre per àmbit, districte i barri.
- Botó de reproducció per recórrer els trimestres.
- Gràfic de línies, àrea 100% apilada o streamgraph.
- Marca visible del tall metodològic de març de 2021.
- Tooltips amb valors exactes i variació respecte al trimestre anterior.

### 6.2 Mapa interactiu

- Selector temporal i d'espècie/àmbit.
- Mode punts per a una espècie concreta.
- Mode densitat/hexbins per a la visió general.
- Filtres per districte i barri.
- Pregunta que respon: *on són els plàtans que queden? on han aparegut els lledoners?*

### 6.3 Rànquing i guanyadors/perdedors

- Top espècies per trimestre amb variació absoluta i percentual.
- Gràfic de bump/ranking per veure canvis de posició.
- Scatter «mida vs canvi» per detectar espècies grans que baixen i petites que pugen.
- Resum dinàmic de titulars («X ha guanyat Y exemplars», etc.).

### 6.4 Comparador de dos moments o territoris

- «2018 vs 2026», «Eixample vs Sant Martí» o qualsevol parella de trimestres/territoris.
- Taula de canvis i gràfic comparatiu.
- Estat seleccionat a la URL per compartir una vista concreta.

### 6.5 Cercador i fitxa d'espècie

- Cerca per nom català, castellà o científic, incloent palmeres.
- Fitxa amb evolució, quota, rànquing, districtes on és més abundant, any de plantació declarat, edat estimada si existeix i mapa.
- Normalització de noms i sinònims per evitar duplicats.

### 6.6 Altes i baixes reals per `codi`

- Emparellar arbres entre trimestres consecutius.
- Distingir altes, baixes i canvis.
- Separar el creixement net en incorporacions/plantacions vs retirades.
- Pregunta: *els plàtans baixen perquè es talen o perquè no es replanten?*
- Validar prèviament que els codis siguin estables entre trimestres.

### 6.7 Substitucions per ubicació: què es planta on es retira un arbre

- Detectar desaparicions de `codi` i aparicions de nous codis a la mateixa ubicació (coordenades ETRS89 dins una tolerància, mateixa adreça/barri) entre trimestres.
- Finestra temporal configurable per al reemplaçament i càlcul del temps transcorregut fins que apareix el nou arbre.
- Sortides:
  - Matriu de transició espècie retirada → espècie nova.
  - Diagrama de flux/Sankey i taules de casos.
  - Mapa de substitucions i exemples concrets.
  - Percentatge de retirades amb substitució, replantació de la mateixa espècie vs canvi d'espècie, i temps mitjà de reemplaçament.
- **Caveat:** la causa de la retirada no consta a les dades (pot ser mort, tala, obres o error d'inventari). La substitució és una inferència; cal validar l'estabilitat dels codis, excloure o marcar el tall 2020_4T → 2021_1T i mostrar el nivell de confiança.

### 6.8 Diversitat i concentració

- Índex de Shannon i Simpson per barri, districte i trimestre.
- Pes de les 5 espècies principals.
- Pregunta: *Barcelona és cada cop més diversa o més dependent de poques espècies?*

### 6.9 Arbres vs palmeres i categories

- Separar arbres i palmeres amb `tipus_element`.
- Explorar `categoria_arbrat` (PRIMERA, SEGONA, TERCERA, EXEMPLAR) per territori i evolució.
- Explorar `catalogacio` després de comprovar-ne la qualitat i cobertura.

### 6.10 Arbres notables

- Llistat, fitxes, fotos i capa de mapa segons la secció 4.
- Enllaç directe des de la fitxa d'espècie quan l'arbre sigui d'una espècie destacada.

### 6.11 Plantacions i edat declarada

- Mapes i distribucions de plantacions recents.
- Distribució per anys de `data_plantacio` i tres nivells d'edat de la secció 3.
- Presentar sempre com «data declarada» o «edat estimada», amb cobertura explícita.

### 6.12 Reg i aigua

- Explorar `tipus_reg` i `tipus_aigua` per espècie, districte i trimestre.
- Angle de sostenibilitat i gestió de l'aigua.
- Revisar abans la qualitat de dades i els valors buits.

### 6.13 Exportació i compartició

- Permalink amb l'estat de la vista.
- Exportar gràfic com a PNG.
- Descarregar agregats en CSV.
- Opcional: incrustar gràfics.

### 6.14 Metodologia i dades

- Font, llicència CC-BY 4.0 i enllaços als datasets originals.
- Explicació de límits, tall de 2021, cobertura desigual, edat en tres nivells i qualitat de dades.
- Enllaç de descàrrega dels agregats.

### 6.15 No recomanat com a eix principal

- Els camps d'alçada, amplada de vorera, escocell, superfície, etc. només existeixen abans del 2021. Com a molt, una vista històrica 2018–2020 amb avís.

---

## 7. Creuaments amb altres datasets i narratives

### 7.1 Idea de fons

Cada arbre i cada barri tenen codi de districte i de barri; qualsevol dataset amb aquests codis es pot creuar. Aquests són els candidats verificats al catàleg d'Open Data BCN (2026-12-17).

| Dataset (opendata-ajuntament) | Què aporta | Creuament proposat |
|---|---|---|
| `espais-verds-publics` | Espais verds d'ús públic >0,5 ha | m² de verd per habitant i barri (padró) |
| `cobertura-vegetal-ndvi` | NDVI, primera identificació de la infraestructura verda de BCN | verd real (satèl·lit) vs. nombre d'arbres de l'inventari |
| `presencia-absencia-vegetacio` | Absència de vegetació (vulnerabilitat) | barris amb més arbres vs. absència de verd |
| `consum-aigua` | Consum d'aigua domèstic per habitant i barri | correlació amb densitat d'arbrat |
| `renda-disponible-llars-bcn` + sèries `atles-renda` | Renda per barri (diverses variants) | arbrat i renda: qui té ombra i verd |
| `equipaments-i-parcs-refugi` | Espais i equipaments refugi davant onades de calor | xarxa de refugis vs. arbrat dels voltants |
| `poblacio-vulnerable` | Població exposada a la calor per franges | barris calents amb poc arbrat: mapa de risc |
| `impacte-de-la-calor` | Estimació de població exposada a la calor | mateix eix, dades de l'Agència de Salut Pública |
| `factor-de-vulnerabilitat` | Factors de vulnerabilitat davant onades de calor | completar el mapa de risc |
| `deficit-proximitat-espai-verd` | Temps de desplaçament a l'espai públic més proper | dèficit de verd vs. arbrat del barri |
| `proximitat-espais-verds` | Proximitat a l'espai verd per edat de la població | qui pot arribar a peu a un parc |
| `contaminacio-atmosferica` | Població exposada a NO2 per grup d'edat | arbrat vs. contaminació per barri |
| `mapes-immissio-qualitat-aire` | Mapes d'immissió detallats (63 recursos) | capa de fons per al mapa d'arbres |
| `risc-contaminacio-acustica` | Població exposada a contaminació acústica | arbres com a pantalla acústica |
| `poblacio-exposada-mapa-estrategic-soroll` | % de població exposada al soroll | mateix eix |
| `zbe-ambit` | Zona de baixes emissions | arbres dins la ZBE |
| `mercats-municipals` | Mercats municipals geolocalitzats | «camí al mercat a l'ombra»: arbres als accessos |
| `cens-locals-planta-baixa-act-economica` | Cens de locals de planta baixa | voreres amb comerç vs. arbrat |
| `terrasses-comercos-vigents` | Terrasses vigents per temporada | terrasses vs. arbres: conflictes d'espai |
| `afectacions-turistiques-a-espais-verds` | Espais verds en àrees d'intensitat turística | pressió turística sobre parcs i arbres |
| `afectacions-turistiques` | Àrees amb més afectació per turisme | eix turisme vs. verd |
| `mobilitat-quotidiana` | Condicionants de mobilitat quotidiana | arbrat i mobilitat |
| `estat-estacions-bicing` / `informacio-estacions-bicing` | Estacions del nou Bicing | camí a l'estació a l'ombra |
| `qualitat-aire-estacions-bcn` + `qualitat-aire-detall-bcn` | Estacions i mesures de qualitat de l'aire | validació física del creuament arbre-aire |
| `comportament-energetic-edificis` | Paràmetres energètics d'edificis residencials | ombra d'arbres vs. consum energètic |
| `formacio-poblacio-insuficient` | Indicador d'ASPB de formació insuficient | perfil sociodemogràfic per barri |

### 7.2 Sis narratives desenvolupades

1. **«L'ombra que et pertoca»** — m² d'espai verd per habitant (`espais-verds-publics` + padró) i temps a peu al parc més proper (`deficit-proximitat-espai-verd`), per barri. És l'estadística més explicativa i fàcil d'entendre.
2. **«On fa més calda»** — població exposada a la calor (`poblacio-vulnerable` + `impacte-de-la-calor`) creuada amb l'arbrat viari per barri. Identifica barris on plantar-hi més és una urgència sanitària.
3. **«Arbres i renda»** — arbres per habitant vs. renda disponible per llar. Correlació incòmoda que sol sortir: els barris amb més renda tenen més verd. Bon material periodístic.
4. **«La Rambla com a laboratori»** — els 214 plataners de la Rambla amb dates de substitució (2008–2021) permeten explicar la gestió de l'arbrat: plantar no és plantar un arbre, és mantenir una població.
5. **«El soroll i la fulla»** — exposició acústica per barri vs. arbrat: on els arbres fan de pantalla.
6. **«Camí a l'ombra»** — estacions de Bicing i mercats municipals vs. arbrat dels recorreguts: quines voreres són habitables a l'estiu.

### 7.3 Datasets amb potencial encara no explorat

- `culturailleure-parcsjardins` — llistat de parcs, jardins i interiors d'illa: enllaçar cada parc amb els seus arbres (`arbrat-parcs`).
- `np-jardins-botanics` — jardins botànics: fitxes descriptives útils per a la web.
- `mediambient-puntsverdsbarri` — punts verds de barri.
- `metadades-variables-est-meteo` — XEMA (xarxa meteorològica): validar la relació arbrat-temperatura amb dades reals.
- `prediccio-meteorologica-del-barcelones` — predicció del Servei Meteorològic de Catalunya.
- `edificis-amics-de-la-bici-barcelona` — equipaments amics de la bici.
- `rasters-mapa-estrategic-soroll` — ràster continu de soroll (25 recursos): capa de fons per a mapes.

### 7.4 Fonts fora de l'Ajuntament

- **Viquipèdia** («Llista d'arbres monumentals de Catalunya» i llistes per comarca): única llista estructurada d'arbres monumentals amb coordenades; ja baixada com a `dades/barcelones.wiki.json`.
- **Observatori Forestal de Catalunya:** notícies i seguiment del catàleg de la Generalitat (font de la novetat dels 24 arbres nous del 2025).
- **Open-Meteo:** API gratuïta per a dades històriques de temperatura per coordenada; útil per validar els creuaments de calor.
- **Classificació autòctona/exòtica:** taula externa a decidir, si es vol incorporar aquesta dimensió.

### 7.5 Mandat permanent: anar proposant creuaments nous

- Seguir buscant datasets a Open Data BCN i a qualsevol altra font útil i fer propostes de creuament amb una idea de relació al darrere.
- No basta llistar-los: cal explicar **què explicarien** creuats amb l'arbrat.
- Cada nova troballa s'afegeix al final del document (o a la secció d'idees noves) amb quatre coses: **el dataset**, **què aporta**, **com es creua** (per quin codi o camp) i **quina història explica**.

---

## 8. Arquitectura tècnica i dades

### 8.1 Pipeline de dades (build-time)

- **Python 3 + DuckDB + `requests`**.
- Descarregar i cachejar els CSV trimestrals dels tres datasets (JSON no és necessari).
- Normalitzar espècies i noms; mapejar camps antics i nous.
- Integrar població, cartografia, arbres notables i datasets creuats.
- Generar agregats petits en JSON a `public/data/`, carregats sota demanda quan calgui.
- Generar també un Parquet o base DuckDB de treball per a anàlisis avançades.
- Informe de qualitat de dades per trimestre i font.

### 8.2 Agregats precalculats previstos

- `species_timeseries`: per trimestre i espècie (total, noms, categoria, tipus).
- `territory_timeseries`: per trimestre, espècie, districte i barri.
- `scope_timeseries`: per trimestre i àmbit (viari/zona/parcs).
- `movers`: altes, baixes i canvis per trimestre i espècie.
- `replacements`: substitucions inferides per ubicació (arbre retirat → nou arbre), amb espècies, dates, distància i confiança.
- `diversity`: Shannon/Simpson i concentració per trimestre i territori.
- `map_aggregates`: densitat per barri o graella, i punts per espècie quan calgui.
- `species_profile`: metadades i estadístiques per fitxa d'espècie.
- `emblematic_trees`: llistat d'arbres emblemàtics/catalogats amb metadades, coordenades, font i foto.
- `plantings`: distribucions per `data_plantacio` (amb avís de cobertura i edat en tres nivells).
- `irrigation`: distribucions per `tipus_reg` i `tipus_aigua`.
- `population`: padró 2026 per barri, districte, AEB i secció censal; ràtios arbres/habitant i arbres/km².
- `cross_datasets`: mètriques creuades per barri (verd, calor, renda, soroll, etc.) quan s'incorporin.

### 8.3 Frontend

- **Vite + Svelte + Observable Plot** per a l'aplicació i els gràfics.
- Svelte per a l'estat reactiu (espècies seleccionades, àmbit, districte, barri, mètrica, trimestre).
- Observable Plot per a línies, àrees apilades, small multiples, scatter i gràfics de rànquing.
- **Mapa:** Leaflet + `Leaflet.markercluster` (simple i lleuger) o MapLibre GL JS (vectorial, més modern), amb tiles OpenStreetMap o CARTO Positron. Decisió oberta.
- Estil responsive, accessible amb teclat i amb URL compartible.

### 8.4 Hostatge

- Web estàtica a **GitHub Pages** (compte `papersvells`, candidat natural), Netlify o Cloudflare Pages.
- Els JSON agregats han de ser lleugers; les dades per barri o mapa es carregaran sota demanda.

### 8.5 Estructura orientativa del repositori

```
/dades/             # còpies persistents de datasets clau (padró, cartografia, wiki, interessos locals)
/data-raw/          # fitxers descarregats grans (cache, no versionar)
/pipeline/          # scripts de descàrrega, normalització, agregació i qualitat
/public/data/       # JSON agregats generats
/src/               # aplicació Svelte
  /lib/             # components, gràfics, mapes i utilitats
  /routes/          # vistes
pla.md              # pla d'execució detallat
ARXIU-PROJECTE.md   # arxiu d'idees i recerca (append-only)
arbrat-roadmap.md   # aquest document
AGENTS.md           # instruccions breus per a agents
```

> Nota: l'arxiu d'idees fa referència a fitxers dins `dades/`; si en aquest repositori encara no hi són, la Fase 1 ha d'incorporar-los o enllaçar-los com a persistents.

---

## 9. Fases i fites

### Fase 0 — Decisions i preparació

- [x] Confirmar abast inicial (MVP viari + model dels tres àmbits).
- [x] Confirmar stack frontend i llibreria de mapa (Leaflet vs MapLibre).
- [x] Confirmar hostatge (GitHub Pages `papersvells`).
- [x] Revisar i resoldre les decisions obertes de la secció 11.

### Fase 1 — Pipeline i model de dades

- [x] Crear estructura del repositori i scripts de descàrrega amb cache.
- [x] Implementar normalització d'espècies, noms i camps antics/nous.
- [x] Integrar viari, zona i parcs amb columna `ambit`.
- [x] Incorporar cartografia de barris/districtes i padró 2026.
- [x] Generar agregats JSON i validar totals contra els fitxers originals.
- [x] Detectar substitucions per ubicació entre trimestres i calcular-ne la confiança.
- [x] Extreure candidats a arbres emblemàtics/notables i preparar la integració de fotos amb llicència.
- [x] Documentar decisions de normalització i informe de qualitat.

### Fase 2 — MVP web (viari)

- [x] Configurar Vite + Svelte + Observable Plot. *(Esmenat: Astro + TypeScript + SVG, secció 18.1.)*
- [x] Implementar timeline amb mètrica absoluta/quota/índex.
- [-] Afegir selector d'espècies, filtre de districte/barri i reproducció temporal. *(Fets selector d'espècies i filtre territorial; reproducció temporal fora d'objectiu, secció 37.)*
- [x] Marcar el tall de 2021 i afegir pàgina de metodologia.
- [x] Desplegar una primera versió estàtica.

### Fase 3 — Exploració, comparació i fitxes

- [x] Rànquing i guanyadors/perdedors amb bump chart i scatter. *(Bump chart retirat expressament, secció 29; rànquing i scatter fets.)*
- [-] Comparador de dos moments/territoris. *(Fora d'objectiu, secció 37.)*
- [x] Cercador i fitxa d'espècie.
- [-] Permalinks, exportació PNG i descàrrega CSV. *(Permalinks fets; exportació PNG i descàrrega CSV fora d'objectiu, secció 37.)*
- [x] Selector d'àmbit amb zona i parcs.

### Fase 4 — Mapes, territori i arbres notables

- [-] Precalcular agregats per barri/graella i punts per espècie. *(Fets barri/districte i punts per espècie; agregats per graella fora d'objectiu, secció 37.)*
- [-] Implementar mapa amb selector temporal, d'espècie i d'àmbit. *(Fet filtre per espècie; selector temporal i filtre d'àmbit fora d'objectiu, secció 37.)*
- [x] Integrar cartografia de barris/districtes i mètriques per habitant/km².
- [x] Implementar llistat, fitxes i capa de mapa d'arbres notables/emblemàtics amb fotos i atribució.
- [x] Optimitzar càrrega i rendiment per a mòbils. *(Fases 1 i 2 fetes, seccions 31 i 36.)*

### Fase 5 — Anàlisi avançada

- [-] Altes i baixes per `codi` amb validació prèvia d'estabilitat. *(Fora d'objectiu, secció 45.)*
- [x] Substitucions per ubicació: matriu de transicions, fluxos, mapa i validació d'una mostra.
- [x] Diversitat (Shannon/Simpson) i concentració per territori. *(Secció 44: ciutat i districtes.)*
- [-] Arbres vs palmeres, categories i catalogació. *(Fora d'objectiu, secció 45.)*
- [-] Plantacions i edat declarada amb els tres nivells d'edat. *(Fora d'objectiu, secció 45; any de plantació i edat estimada ja són a `/especies/`.)*
- [-] Reg i aigua després de revisar la qualitat. *(Fora d'objectiu, secció 45.)*

### Fase 6 — Creuaments amb altres datasets i narratives

- [x] Prioritzar els creuaments de la secció 7.2 i començar pels acordats. *(Iniciat amb «L’ombra que et pertoca», secció 49.)*
- [ ] Incorporar els datasets creuats amb clau de barri/districte i validar les agregacions. *(Parcial: `espais-verds-publics` incorporat, secció 49, i `deficit-proximitat-espai-verd` amb el padró 2018 per edat, secció 51; queda la resta de creuaments.)*
- [ ] Implementar les narratives i les visualitzacions associades.
- [x] Afegir classificació autòctona/exòtica si es decideix. *(Implementada a `/origen/`, secció 38.)*
- [ ] Continuar la recerca de datasets segons el mandat permanent.

### Fase 7 — Poliment i llançament

- [x] Accessibilitat, responsive i rendiment. *(Corregit a les issues #12–#17, #21–#25, #35–#37; checklist reduïda a SEO i auditoria final.)*
- [ ] SEO i auditoria final de poliment. *(SEO tècnic fet, secció 46; falta l’auditoria final.)*
- [ ] Textos interpretatius, documentació final i llicència/atribució.
- [ ] Validació final de dades i enllaços.
- [ ] Llançament i comunicació.

---

## 10. Riscos i mitigacions

| Risc | Mitigació |
|---|---|
| Tall metodològic de 2021 | Marcar-lo visualment i permetre veure sèries amb i sense tall |
| Disponibilitat desigual de parcs | Selector d'àmbit i avís a la vista «Tota la ciutat» |
| Noms d'espècies inconsistents | Normalització per nom científic + sinònims + revisió manual |
| Codis inestables entre trimestres | Validació prèvia i taxes d'emparellament per trimestre |
| `data_plantacio` incompleta | Presentar com a dada declarada amb percentatge de cobertura i tres nivells d'edat |
| Mapa pesat en mòbil | Agregats per barri/graella, clustering i càrrega sota demanda |
| Confondre estat amb esdeveniment | Explicar a metodologia que són inventaris trimestrals |
| `catalogacio` incomplet o variable | Complementar amb catàlegs oficials i curació manual, indicant la font |
| Fotos amb drets d'autor | Utilitzar Wikimedia Commons amb llicència i atribució, enllaços a Street View o fotos pròpies |
| Substitucions inferides poden ser errors d'inventari | Tolerància espacial, finestra temporal, validació d'una mostra i indicador de confiança |
| Camps descrits a l'arxiu que no consten a les dades | Verificar abans de publicar-los i corregir la documentació |
| Catàleg de la Generalitat sense dataset oficial | Usar Viquipèdia com a font estructurada i citar-ne la procedència |
| Dades externes desactualitzades o canviants | Indicar data de referència, font i versió; validar les claus de creuament |

---

## 11. Decisions obertes

1. **Integració dels tres inventaris:** una sola capa amb selector d'àmbit (proposta) o només viari per començar.
2. **Secció «Arbres notables»:** endavant amb la integració de les quatre fonts i fotos.
3. **Prioritat dels creuaments:** per quin dels sis narratives de la secció 7.2 comencem.
4. **Format de la web i mapa:** web estàtica amb Leaflet + markercluster o MapLibre GL JS.
5. **Hostatge:** GitHub Pages (compte `papersvells`) com a candidat natural.
6. **Stack d'interfície:** Svelte + Observable Plot (proposta) o alternativa.
7. **Relació entre documents:** `arbrat-roadmap.md` com a document viu d'idees/backlog i `pla.md` com a pla d'execució detallat, o unificar-los.
8. **Classificació autòctona/exòtica:** incorporar taula externa o deixar-ho fora de l'abast inicial.
9. **Fotos dels arbres notables:** Commons, Street View, fotos pròpies o combinació.

---

## 12. Conveni de treball

- Aquest document és **append-only**: no s'elimina res del que ja hi és escrit.
- Cada idea nova s'afegeix al final, ben desenvolupada, amb el mateix nivell de detall que una resposta escrita.
- Si cal corregir o matissar una secció antiga, no es reescriu: s'afegeix una secció nova al final que l'esmena o completa, citant què esmena.
- L'única llicència de format és el **Registre de canvis** del peu, que s'allarga amb una línia per cada canvi.
- Criteri de qualitat per a propostes de creuament: dataset, què aporta, com es creua i quina història explica.

---

## 13. Idees noves (afegir sempre al final)

> Espai reservat per a futures idees, seguint la convenció append-only.

---

## 14. Investigació de creuament de datasets (2026-12-17)

> Secció afegida a la versió 1.1. Recull la cerca feta via API CKAN d'Open Data BCN el 2026-12-17. Complementa i amplia la secció 7; tots els datasets citats existeixen al portal en el moment de la consulta. Cal confirmar llicència, vigència i qualitat de cada font abans de publicar-ne res.

### 14.1 Priorització proposada

1. **IRIS** (gestió i queixes) + **substitucions**.
2. **Atles de la Biodiversitat** (arbres i flora) + **NDVI**.
3. **Confort tèrmic + refugis climàtics + temperatures històriques + XEMA**.
4. **ESM** (percepció del verd) + **renda/Gini** + **turisme**.
5. **Bancs + fonts + patis escolars + carrers pacificats** (ombra útil i recorreguts).

### 14.2 Incidències i queixes ciutadanes: `iris`

- **Dataset:** `iris` — incidències, queixes, suggeriments, consultes i agraïments gestionats per l'Ajuntament de Barcelona (26 recursos, CSV anuals).
- **Camps verificats:** `FITXA_ID`, `TIPUS`, `AREA`, `ELEMENT`, `DETALL`, dates d'alta i tancament, `CODI_DISTRICTE`, `DISTRICTE`, `CODI_BARRI`, `BARRI`, `SECCIO_CENSAL`, `TIPUS_VIA`, `CARRER`, `NUMERO`, coordenades X/Y, latitud/longitud, suport i canals de resposta.
- **Rellevància per a l'arbrat:** hi ha milers de registres amb `ELEMENT = Arbrat` i àrea «Manteniment de l'espai urbà»: poda per molèsties, escocells, protecció d'arbres singulars, etc. Al fitxer de 2026, una cerca de «arbrat» dona unes 2.866 coincidències (cal filtrar per `ELEMENT` i revisar el recompte exacte).
- **Creuaments i històries:**
  - Quines espècies i barris generen més queixes per poda, escocells o brutícia?
  - Temps de tancament de les incidències per districte.
  - Relacionar queixes amb densitat d'arbrat, espècie dominant o vulnerabilitat del barri.
  - *«On es queixa la gent de l'arbrat?»* / *«Quins barris esperen més per una poda?»*.
  - Contrastar la gestió percebuda amb les **altes i baixes reals per `codi`** i amb les **substitucions**.
- **Caveat:** les queixes reflecteixen notificació ciutadana, no necessàriament l'estat real de l'arbrat; cal normalitzar tipus, tractar dates i barris buits i evitar comparacions directes sense ajustar per població.

### 14.3 Atles de la Biodiversitat: arbres i flora

- **Arbres:**
  - `atles-biodiversitat-arbrat-especies`
  - `atles-biodiversitat-arbrat-geometries`
  - `atles-biodiversitat-arbrat-rel-geometria-especie`
- **Flora:**
  - `atles-biodiversitat-flora-especies`
  - `atles-biodiversitat-flora-geometries`
  - `atles-biodiversitat-flora-rel-geometria-especie`
- **Contingut verificat:** datasets del 2025. Els d'arbres tenen geometries puntuals i relació amb espècies; els de flora inclouen polígons i punts. Les taules d'espècies porten `especie_id`, noms en català/castellà/anglès (`nom_ctf`, `nom_cat`, `nom_cas`, `nom_eng`) i **descripcions en català, castellà i anglès**.
- **Creuaments i històries:**
  - Comparar la riquesa d'espècies de l'inventari amb l'Atles de la Biodiversitat.
  - Creuar riquesa d'arbres, riquesa de flora i NDVI per barri o graella: *«Els barris amb més arbres també tenen més biodiversitat?»*.
  - Les descripcions poden ajudar a classificar hàbitat, origen o trets de les espècies, tot i que no són un camp estructurat.
  - *«Illes de biodiversitat a Barcelona»*.
- **Caveat:** la relació geometria-espècie és indirecta (cal fer el join per `geom_fid` / `especie_id`) i cal verificar que l'Atles no sigui una font parcial o amb metodologia diferent de l'inventari.

### 14.4 Calor, confort tèrmic i refugis climàtics

- `confort-termic`: mapes GPKG de nivells de confort tèrmic de l'Atles de Resiliència (etiquetes 2011, 2013 i 2014; cal revisar quins recursos hi ha realment).
- `xarxa-refugis-climatics`: 567 registres de refugis climàtics amb coordenades, barri i districte (cal desduplicar per equipament/register_id).
- `temperatures-hist-bcn`: temperatures mitjanes mensuals de Barcelona des del **1780**.
- `precipitacio-hist-bcn`: precipitació acumulada mensual des del **1786**.
- `mesures-estacions-meteorologiques`: 15 fitxers anuals (1996–2026) amb lectures de les estacions XEMA (`CODI_ESTACIO`, `DATA_LECTURA`, variable `ACRÒNIM`, `VALOR`).
- `metadades-estacions-meteorologiques`: estacions amb barri, districte, altitud i coordenades (`CODI_ESTACIO`, `CODI_BARRI`, `LATITUD`, `LONGITUD`, etc.).
- **Creuaments i històries:**
  - *«On l'arbrat no arriba a compensar la calor»*: confort tèrmic + densitat d'arbres + NDVI + vulnerabilitat.
  - *«Refugis climàtics a l'ombra?»*: quanta ombra d'arbre hi ha als voltants dels refugis i quina població vulnerable en depèn.
  - Context històric: *«Barcelona s'escalfa: 1780–2026»* i relació entre temperatures, pluges i plantacions declarades.
  - Comparar estacions meteorològiques amb cobertura d'arbrat i confort tèrmic.
- **Caveat:** els mapes de confort tèrmic i els refugis no tenen la mateixa granularitat temporal que l'inventari; calen creuaments espacials i no es pot inferir causalitat directa.

### 14.5 Percepció ciutadana: `esm-bcn-evo`

- **Dataset:** Enquesta anual de Serveis Municipals de Barcelona (`esm-bcn-evo`), amb microdades/registres per `DISTRICTE`, `BARRI` i `ANY`.
- **Variables útils verificades:** `VAL_VERD`, `EVO1A_VERD`, `US_VERD` (valoració, evolució i ús del verd), `VAL_SOROLL`, `VAL_NETEJA`, `VAL_URBA`, entre moltes altres.
- **Creuaments i històries:**
  - *«On hi ha més arbres, la gent valora millor el verd?»*.
  - Contrastar la valoració subjectiva del verd amb densitat real d'arbres, diversitat i queixes d'IRIS.
  - Comparar la percepció del soroll amb el mapa de soroll per trams de carrer.
- **Caveat:** cal revisar el disseny mostral i el pes de cada registre abans d'agregar per barri; és una enquesta, no un cens.

### 14.6 Ombres útils i espai públic

- `infraestructures-inventari-bancs`: inventari de bancs públics amb coordenades, carrer, barri i districte; recursos trimestrals 2023–2026 (camps com `x_etrs89`, `y_etrs89`, `latitud`, `longitud`, `data_alta`, `data_baixa`).
- `fonts`: 1.760 fonts d'aigua potable amb coordenades, carrer, barri i districte.
- `patis-escolars`: 88 registres de patis escolars oberts al públic amb coordenades i barri.
- `equipament-educacio`: equipaments educatius geolocalitzats.
- `sanitat-farmacies` i `sanitat-hospitals-atencio-primaria`: farmàcies, CAPs i hospitals amb coordenades i barri.
- `np-jardins-interiors-illa`: jardins interiors d'illa amb coordenades i barri.
- `horts-urbans`: 15 horts urbans amb coordenades i barri.
- **Creuaments i històries:**
  - *«Bancs a l'ombra»*: distància del banc a l'arbre més proper, per barri i espècie.
  - *«Rutes d'aigua i ombra»*: fonts i arbres com a refugi en els desplaçaments a peu.
  - *«Patis sense ombra»*: patis escolars oberts al públic, escoles i refugis climàtics creuats amb l'arbrat dels voltants.
  - *«Camí a l'ombra»*: recorreguts a farmàcies, CAPs, escoles i mercats.
  - *«El verd amagat dels interiors d'illa»*: `np-jardins-interiors-illa` + `arbrat-zona` + NDVI.
- **Caveat:** diversos datasets amb estructura `values_*` (refugis, patis, horts) poden tenir diverses files per equipament; cal desduplicar per `register_id` o equivalent abans de comptar.

### 14.7 Carrers pacificats, zona 30 i mobilitat

- `carrers-vianants-bcn`: carrers sense vehicles motoritzats (GeoJSON i recursos trimestrals).
- `carrers-plataforma-unica-bcn`: carrers amb prioritat de vianants.
- `carrers-30-bcn` i `zones30-carrers`: carrers i zones 30 (GeoJSON/ZIP; cal triar la font canònica).
- `corredors-bici-bcn` i `carril-bici`: xarxa ciclista.
- `infraestructures-inventari-pas-vianants`, `infraestructures-inventari-reductors-velocitat`, `infraestructures-inventari-pilones`, `infraestructures-inventari-cameres`, `infraestructures-inventari-senyalitzacio`: altres capes d'espai públic.
- **Creuaments i històries:**
  - *«Els carrers pacificats tenen més arbres?»*.
  - Sèrie temporal: quan un carrer es converteix en zona 30 o de vianants, augmenta l'arbrat o canvia l'espècie?
  - Comparar densitat d'arbres, amplada de carrer i tipologia de via.
  - *«Voreres habitables a l'estiu»*: ombra + fonts + carrers de vianants + comerç.
- **Caveat:** cal fer creuaments espacials per geometria de carrer o adreça; els recursos trimestrals permeten comparar canvis, però les dates de cada capa poden no coincidir.

### 14.8 Soroll més granular

- `tramer-mapa-estrategic-soroll`: nivells de soroll per trams de carrer (CSV/GPKG; anys 2009, 2012 i 2017; camps `TOTAL_D`, `TOTAL_E`, `TOTAL_N`, `TOTAL_DEN`, `TRANSIT_*` i `GEOM_WKT`).
- `xarxasoroll-equipsmonitor-instal` i `xarxasoroll-equipsmonitor-dades`: instal·lacions de la xarxa de monitoratge (amb barri, districte i coordenades) i dades minut a minut (49 ZIPs mensuals).
- `facanes-mapa-estrategic-soroll`, `isofones-mapa-estrategic-soroll`, `rasters-mapa-estrategic-soroll`, `capacitat-mapa-estrategic-soroll`: capes complementàries de soroll i zonificació acústica.
- **Creuaments i històries:**
  - *«Les voreres més sorolloses són també les més arbrades?»*.
  - Identificar trams on l'arbrat podria fer de pantalla acústica, amb cautela perquè no implica causalitat.
  - Validar amb les dades minut a minut de les estacions de monitoratge properes.
- **Caveat:** els mapes de soroll tenen períodes quinquennals i escales diferents de l'inventari; cal alinear trams de carrer i no sobreinterpretar correlacions.

### 14.9 Desigualtat, turisme i cohesió social

- `atles-renda-index-gini` i `atles-renda-p80-p20-distribucio`: desigualtat per barri i secció censal (recursos anuals fins al 2024; camps `Codi_Barri`, `Seccio_Censal`, `Index_Gini`, etc.).
- `renda-tributaria-per-persona-atlas-distribucio` i `renda-tributaria-unitat-consum-atlas-distribucio`: variants de renda.
- `intensitat-activitat-turistica` (GPKG 2016, 2017 i 2019), `densitat-huts` (GPKG 2017 per illa), `habitatges-us-turistic`, `allotjaments-hotels` i `mapa-peuat`.
- `manteniment-lloguer` i `exclusio-residencial`: esforç econòmic i risc d'exclusió residencial (2016–2018).
- `cohesio-social`: potencial de cohesió social (GPKG 2018).
- `densitat-activitats`: densitat d'activitats a l'espai públic (GPKG 2018).
- **Creuaments i històries:**
  - *«La desigualtat també es veu en l'arbrat?»*: Gini i P80/P20 dins del barri vs densitat d'arbres i ombra.
  - *«Turisme i verd»*: pressió turística, HUTs i hotels vs arbrat i ús dels parcs.
  - *«Vulnerabilitat social i calor»*: renda, exclusió residencial i confort tèrmic.
  - *«Cohesió social i verd de proximitat»*.
- **Caveat:** força datasets són d'anys concrets (2016–2019) i en GPKG; caldrà harmonitzar dates i escales (illa, secció censal, barri).

### 14.10 Altres datasets exploratoris

- `plaques-fotovoltaiques`: cobertes municipals amb producció solar; possible creuament amb ombra d'arbres, però cal pensar bé la interpretació.
- `consum-electricitat-bcn`: consum elèctric per codi postal, sector i tram horari; podria validar l'efecte de l'ombra en la demanda de fred, però el codi postal és una escala pitjor que el barri.
- `espais-prioritaris-neteja-barcelona` i `punts-critics-neteja-barcelona`: estat de zones de neteja; possible relació amb escocells i queixes.
- `piezometres_detall`: mesures de piezòmetres i pous; interessant només si es vol explorar aigua subterrània i reg.
- `contractes-menors`, `resums-trimestrals-contractacio`, `modificacions-de-contractes`: per buscar contractes d'arbrat, poda o plantació i reconstruir la despesa pública, però requereix filtrar textos i pot ser feina considerable.
- `fonts-ornamentals`: fonts ornamentals geolocalitzades; complement opcional de les fonts d'aigua potable.

### 14.11 Caveats generals i properes passes

- Alguns datasets són **GPKG** (caldrà GeoPandas/QGIS) i molts no són trimestrals sinó d'anys concrets.
- Cal confirmar la llicència de cada font, desduplicar registres en datasets amb estructura `values_*` (refugis, patis, horts) i fer creuaments espacials quan no comparteixin codi de barri.
- Evitar afirmacions causals: la majoria de creuaments són correlacions ecològiques o territorials.
- Quan es comenci la Fase 6, prioritzar els cinc blocs de 14.1 i documentar cada incorporació amb dataset, camp de creuament, any de referència i història associada.

---

---

## 15. Esmenes, decisions d'arquitectura i Fase 1 aprimada (2026-12-17)

> Secció afegida a la versió 1.2 seguint la convenció append-only. No reescriu les seccions anteriors: les esmena, completa o concreta on calia.

### 15.1 Esmenes a continguts anteriors

- **Barris i districtes abans del 2021 (esmena 2.2, 2.4, 6.1 i 8.2):** els fitxers anteriors al 23/03/2021 no porten `codi_barri` ni `codi_districte`. Per construir `territory_timeseries` de 2018–2020 caldrà derivar el territori amb aquesta prioritat:
  1. heretar barri/districte pel `codi` des del primer trimestre on aparegui informat;
  2. per als arbres que desapareixen abans del 2021, fer un *spatial join* punt-dins-polígon amb la cartografia oficial;
  3. desar la procedència (`inventari`, `heretat_codi`, `spatial_join`) i mostrar-la a la metodologia.
  Cap gràfic territorial pre-2021 no es publicarà sense aquesta derivació i el seu avís.
- **Referències i fitxers (esmena 5.2, 8.5 i 11.7):** `pla.md`, `ARXIU-PROJECTE.md` i els fitxers de `dades/` no són al repositori actual. Les dades de referència (padró, cartografia, arbres d'interès local) s'han de poder descarregar amb un script reproducible (`pipeline/fetch_reference.py` o equivalent) a partir d'un manifest d'URLs oficials; les dades brutes grans viuran a `data-raw/` (ignorat per Git) i els agregats petits a `public/data/`. La taula dels 73 barris no ha de dependre d'un document extern: es generarà des del padró descarregat. La decisió oberta 7 es tanca: `arbrat-roadmap.md` és el document canònic; `pla.md` i `ARXIU-PROJECTE.md` queden com a context històric extern.
- **Arbres notables (esmena 4.1 i 4.2):** cal desduplicar els 208 registres d'`arbres-interes-local` i els 674 marcats `INTERÈS LOCAL` de l'inventari viari (probablement solapats), i revisar també `catalogacio` a `arbrat-zona` i `arbrat-parcs`. Es construirà una única taula mestre amb identificador de font, coordenades i regla de desduplicació espacial; no se sumaran mai les fonts en brut.
- **Duplicitats entre les seccions 7 i 14:** els datasets repetits (`equipaments-i-parcs-refugi` / `xarxa-refugis-climatics`, sèries XEMA, ràsters de soroll, variants de renda) es consolidaran en un registre únic de datasets amb slug canònic i àlies.
- **Append-only i checklists (esmena 9, 11 i 12):** les seccions 9 i 11 es conserven com a registre de disseny congelat. L'estat operatiu de les tasques es gestionarà preferentment amb GitHub Issues; si es marca una casella a la secció 9, es farà com a actualització d'estat permesa i s'anotarà al registre de canvis.

### 15.2 Decisions d'arquitectura adoptades

- **Frontend:** Vite + Svelte + Observable Plot (es confirma la proposta de 8.3; es tanca la decisió oberta 6).
- **Mapa:** **MapLibre GL JS + PMTiles** amb tessel·les vectorials estàtiques generades amb `tippecanoe`/`pmtiles`, en lloc de Leaflet + `markercluster`. Permet servir 222.272 arbres des de GitHub Pages o Cloudflare Pages sense backend i amb bon rendiment en mòbil. Esmena 5.3 i 8.3 i tanca la decisió oberta 4.
- **Estructura de la web:** separar **Explorador** (timeline, rànquing, comparador, mapa, fitxes d'espècie, arbres notables) i **Històries / Dossiers** (peces visuals autocontingudes per a cada creuament: «On fa més calda», «Arbres i renda», «La Rambla com a laboratori», IRIS, ombra útil, etc.). Evita un mega-mapa amb 30 capes i fa més fàcil compartir i acabar cada peça.
- **Artefactes de dades:** JSON compactes i particionats per vista/territori, amb diccionari d'espècies per ID i càrrega sota demanda; res de productes cartesians gigants `trimestre × espècie × barri` en un sol fitxer. El DuckDB/Parquet de treball no es publica.
- **Població:** per a ràtios històrics (arbres per habitant) cal usar el padró de l'any més proper al trimestre, no el padró 2026 aplicat retroactivament a tota la sèrie. Si encara no s'ha integrat el padró històric, la foto per habitant es presentarà etiquetada com a «padró 2026».
- **Llicències:** separar capes i fitxers amb llicència CC BY 4.0 (Open Data BCN) dels materials CC BY-SA (Viquipèdia / Wikimedia Commons) i mantenir atribució per font; no barrejar-los en un fitxer derivat sense complir les condicions.
- **Geoespacial:** DuckDB + extensió espacial per a vectors (punts, polígons, trams) i `rasterio`/`exactextract` per a ràsters (NDVI, soroll) o deixar els ràsters per a una fase posterior; no assumir que DuckDB estàndard processa ràsters.
- **Hostatge:** GitHub Pages sota el compte `papersvells` (es confirma la decisió oberta 5).
- **Arbres emblemàtics:** combinació de Wikimedia Commons amb llicència/atribució, enllaços a Street View i fotos pròpies, amb llicència registrada per imatge (tanca la decisió oberta 9).
- **Classificació autòctona/exòtica:** queda fora de l'abast inicial; s'incorporarà en una fase posterior si es decideix (es manté oberta la decisió 8 amb preferència per no bloquejar el MVP).

### 15.3 Fase 1 aprimada (esmena la Fase 1 de la secció 9)

Per arribar abans a una primera versió pública, la Fase 1 es divideix:

**Fase 1A — Pipeline mínim i agregats del timeline (proper pas):**

- [x] Crear estructura del repositori, `.gitignore` i `requirements.txt`.
- [x] Script de descàrrega reproduïble amb manifest, cache i opció de només alguns trimestres.
- [x] Normalització d'espècies, noms i camps antics/nous.
- [x] Integrar viari, zona i parcs amb columna `ambit`.
- [x] Derivar barri/districte pre-2021 (herència per `codi` + *spatial join*) amb procedència.
- [x] Generar agregats JSON de `scope_timeseries`, `species_timeseries` i `territory_timeseries`.
- [x] Validar totals contra els fitxers originals i generar informe de qualitat.

**Fase 1B — Es mouen a fases posteriors:**

- Detecció de substitucions per ubicació i confiança → Fase 5.
- Extracció de candidats a arbres emblemàtics i fotos → Fase 4.
- Integració de població històrica, cartografia i capes externes → Fase 4 / Fase 6 segons correspongui.

### 15.4 Resum de decisions obertes

- **Tancades:** 1 (model dels tres àmbits, MVP viari), 2 (endavant amb arbres notables), 3 (prioritat segons 14.1), 4 (MapLibre + PMTiles), 5 (GitHub Pages), 6 (Svelte + Observable Plot), 7 (roadmap canònic), 9 (Commons/Street View/fotos pròpies amb llicència).
- **Oberta:** 8 (classificació autòctona/exòtica fora de l'abast inicial).

### 15.5 Proper pas

Començar la **Fase 1A**: crear l'estructura del pipeline, el script de descàrrega amb cache i els primers agregats del timeline, sense tocar encara el frontend.

---

## 16. Pipeline executat i esmenes de dades (2026-12-22)

> Secció afegida a la versió 1.3. Recull els resultats de la primera execució completa de la Fase 1A (descàrrega, normalització, agregats i validació).

### 16.1 Tres variants d'esquema, no dues (esmena 2.2 i 15.1)

Els 92 fitxers CSV trimestrals tenen tres variants d'esquema, no dues:

| Període | Esquema | Fitxers | Camps d'espècie |
|---|---|---:|---|
| 2018_1T–2020_4T (viari i zona; parcs encara no existeix) | antic (majúscules) | 23 | `NOM_CIENTIFIC`, `NOM_CATALA`, `NOM_CASTELLA` |
| 2021_1T–2024_3T | intermedi (minúscules sense prefix) | 45 | `nom_cientific`, `nom_catala`, `nom_castella` |
| 2024_4T–2026_3T | actual (prefix `cat_`) | 24 | `cat_nom_cientific`, `cat_nom_catala`, `cat_nom_castella` |

- La variant intermèdia no constava al roadmap i el primer `build.py` només llegia `cat_nom_*` i `NOM_*`: 3.450.117 registres (2021_1T–2024_3T) quedaven com a espècie «desconeguda». `canonical_fields()` ara llegeix els tres jocs de camps.
- `quality_report.json` incorpora `files_by_schema` i una validació de cobertura (`species_coverage_ok`): si més del 0,5 % de les files no tenen una espècie reconeixible, `build.py` falla amb codi de sortida 2.
- Resultat: 742 claus d'espècie, 0 files amb espècie desconeguda.
- Neteja de noms: valors `None` i variants separades per `;` («Melia; mèlia» → «Melia», «Xiprer blau d'Arizona; -» → «Xiprer blau d'Arizona») normalitzats en generar els agregats.

### 16.2 Territoris normalitzats (esmena 8.2 i 15.1)

- Els noms de barri i districte dels fitxers d'inventari són en majúscules i varien entre trimestres; els agregats prenien el nom com a part de la clau i fragmentaven el catàleg (351 entrades). Ara la clau és només `(àmbit, codi_barri, codi_districte)` i els noms oficials es prenen de `dades/unitats_admin_poligons.json` (73 barris i 10 districtes), amb els noms de l'inventari com a reserva si no hi ha cartografia.
- `territory_timeseries.json` té 212 entrades de territori (viari 78, zona 77, parcs 57; inclou una entrada «Desconegut» a viari i una a zona) i 287.416 files compactes (~4,0 MB).
- Procedència del territori a tots els registres: `inventari` 5.233.085; `heretat_codi` 2.320.246; `spatial_join` 74.549; `desconegut` 43.
- `scope_timeseries.json` ja no porta `total_city` fixat a mà: es calcula a partir de l'últim trimestre disponible (2026_3T: 222.272).

### 16.3 Xifres verificades i esmena de la taula 2.5

- Quarters: viari 35 (2018_1T–2026_3T), zona 34 (2018_2T–2026_3T), parcs 23 (2021_1T–2026_3T).
- Recomptes 2026_3T: viari 145.034; zona 43.902; parcs 33.336; total ciutat 222.272.
- Plàtan viari: 44.190 el 2018_1T (no 44.178: la xifra anterior només comptava la variant «Plàtan» amb majúscula i en faltaven 12 amb «plàtan» en minúscula, ja unificats per nom científic) i 40.067 el 2026_3T (−9,3 %).
- Lledoner 19.478 → 19.387; Acàcia del Japó 8.872 → 8.164; Tipuana 6.619 → 6.635; Mèlia 5.617 → 6.258: confirmats.
- Agregats generats a `public/data/` (ignorat per Git): `scope_timeseries.json` 1,8 KiB; `species_timeseries.json` 387 KiB; `territory_timeseries.json` 4,0 MB; `quality_report.json` 32 KiB. Dades brutes: 92 ZIP, ~2,2 GB a `data-raw/`.
- Validació independent posterior: les sumes per espècie i per territori coincideixen amb `scope_timeseries` en tots els àmbits i trimestres; índexs i files de territori són vàlids i no hi ha claus de territori duplicades.

### 16.4 Robustesa del pipeline

- `fetch.py` i `fetch_reference.py` reintenten les consultes CKAN (el portal havia retornat 503 esporàdicament) i les descàrregues de referència.
- `build.py` permet `--out-dir` fora del repositori i mostra correctament les rutes.
- `README.md` i `AGENTS.md` documenten els tres esquemes i el significat de `quality_report.json`.

### 16.5 Estat de la Fase 1A

Fase 1A completada i validada. El frontend (Fase 2) encara no s'ha iniciat.

---

## 17. Estat real del frontend i proper pas (2026-12-22)

> Secció afegida a la versió 1.4 seguint la convenció append-only. Actualitza l'estat operatiu després del commit `2891e62` i concreta el proper pas de la Fase 2.

### 17.1 Què ja és funcional

- **Stack real del frontend:** Astro 7 en mode estàtic + TypeScript + MapLibre GL JS 6 + PMTiles. No s'ha creat encara cap projecte Vite + Svelte + Observable Plot; l'esquelet inicial del repo ja era Astro i s'hi ha construït el mapa a sobre.
- **Mapa real:** MapLibre GL JS sobre CARTO Positron (sense clau per defecte), amb els arbres de l'últim trimestre comú, **2026_3T**:
  - viari: 145.034
  - zona: 43.902
  - parcs: 33.336
  - **total: 222.272 exemplars** en 189 tessel·les PMTiles (zooms 10–15, 14,07 MB).
- **Capes i interacció:**
  - els arbres queden per sobre de vies i edificis i per sota dels rètols;
  - el mínim de zoom és **z10**, el primer nivell amb arbres; a z9 i per sota no se'n veu cap;
  - selecció determinista d'arbres reals a z10–z13 i tots els arbres a z14–z15;
  - cada arbre visible és clicable i obre la fitxa;
  - zoom limitat a l'àmbit municipal i navegació sense rotació.
- **Fitxa de l'arbre:** mostra dades reals de l'inventari (codi, espècie, nom científic, àmbit, barri i districte, adreça, data de plantació, categoria, catalogació, espai verd, tipus de reg, tipus d'aigua i coordenades). Els camps buits, «No informat» o «Sense informar» no es mostren. No hi ha mesures (alçada, diàmetre, etc.) perquè l'esquema actual de 2026_3T no les porta.
- **Altres funcions:** botó d'ubicació local (la posició no surt del dispositiu) i cercador de carrers via Nominatim, pensat per a escriptori.
- **Neteja:** eliminats el placeholder de mapa i les restes d'arbres d'exemple de la fase anterior.
- **Pendents al frontend:** els gràfics i les sèries de dades encara són un placeholder a `DataSection.astro`. No hi ha desplegament publicat encara.

### 17.2 Esmena a la decisió d'stack de la secció 15.2

La secció 15.2 preveia Vite + Svelte + Observable Plot. L'estat real és Astro + TypeScript + MapLibre, i el mapa ja funciona amb aquesta base. Per al timeline cal decidir entre:

1. **Mantenir Astro + TypeScript + SVG propi** (proposta recomanada): menys dependències, coherent amb `map-app.ts` i suficient per a un gràfic de línies amb selector d'espècies, mètrica, àmbit, tooltip i taula accessible.
2. **Introduir Svelte + Observable Plot** dins d'Astro o migrar a Vite, tal com deia la secció 15.2: més fidel al roadmap original, però afegeix bastiment i una migració que ara no és necessària.

La decisió queda oberta fins que es confirmi; si s'adopta l'opció 1, caldrà afegir una esmena a la secció 15.2 en una propera versió.

### 17.3 Proper pas proposat: nucli del timeline (Fase 2)

Els agregats necessaris ja existeixen i estan validats a `public/data/`: `scope_timeseries.json` i `species_timeseries.json` (742 espècies amb valors per `viari`, `zona`, `parcs` i `total`). El tall del 23/03/2021 correspon al pas de `2020_4T` a `2021_1T`.

Primera versió a implementar dins de la web actual, sense canviar el disseny gris:

- substituir el placeholder de `DataSection.astro` per un gràfic de línies;
- selector de mètrica: **nombres absoluts**, **quota (%)** i **índex 2018 = 100**;
- selector d'àmbit: **Viari** per defecte, amb **Zona**, **Parcs** i **Tota la ciutat**;
- cerca i selecció de fins a 5–6 espècies, amb unes quantes per defecte (Plàtan, Lledoner, Acàcia del Japó, Tipuana, Mèlia);
- marca vertical del tall metodològic del 23/03/2021;
- tooltip amb valor exacte i variació, llegenda clicable i taula accessible alternativa;
- avís de cobertura quan es triï «Tota la ciutat» abans del 2021, perquè no hi ha dades de parcs;
- respectar els valors buits de les sèries (no convertir-los en zero).

Queden per a passes posteriors: filtre per districte/barri amb `territory_timeseries.json` (4 MB, càrrega sota demanda), rànquings, comparador de moments, reproducció temporal i desplegament a GitHub Pages.

### 17.4 Resum d'estat

- **Fase 1A:** completada i validada.
- **Mapa i fitxa:** primera versió funcional amb dades reals.
- **Fase 2 (MVP web):** iniciada; falta el timeline i el desplegament.
- **Decisió oberta nova:** stack del timeline (Astro + TS + SVG vs. Svelte + Observable Plot).

---

## 18. Decisió d'stack i nucli del timeline implementat (2026-12-22)

> Secció afegida a la versió 1.5. Tanca la decisió oberta de la secció 17.2 i registra la primera implementació del nucli de la Fase 2.

### 18.1 Decisió d'stack

S'adopta l'opció 1 de la secció 17.2: **Astro + TypeScript + SVG propi**, sense introduir Svelte ni Observable Plot. Es manté el patró del mapa (`src/scripts/map-app.ts`) i no s'afegeix cap dependència nova.

Aquesta decisió esmena la secció 15.2 (que preveia Vite + Svelte + Observable Plot) perquè el frontend real ja és Astro i el mapa hi funciona.

### 18.2 Nucli del timeline implementat

- Substituït el placeholder de `DataSection.astro` per la secció **«Evolució de l'arbrat»**.
- Nou script `src/scripts/timeline-app.ts` que carrega `public/data/species_timeseries.json` i `public/data/scope_timeseries.json` sota demanda.
- Controls:
  - mètrica: nombre d'exemplars, quota (%) i índex 2018 = 100 (base = primer trimestre disponible de cada sèrie);
  - àmbit: viari (per defecte), zona, parcs i tota la ciutat;
  - cerca i selecció de fins a 6 espècies per nom català, castellà o científic.
- Espècies inicials: Plàtan, Lledoner, Acàcia del Japó, Tipuana i Mèlia.
- Gràfic SVG de línies amb eixos, graella, llegenda/selecció, tooltip en passar el punter, línia vertical del tall metodològic del 23/03/2021, avisos de cobertura per àmbit i taula accessible alternativa dins d'un desplegable.
- Els valors buits (`null`) es mantenen com a buits i no es converteixen en zero.
- El disseny gris existent es manté amb els tokens de `tokens.css`.

### 18.3 Abast i properes passes

Aquest pas inclou només el nucli del timeline. Queden pendents, per a passes posteriors:

- filtre per districte i barri amb `territory_timeseries.json` (4 MB, càrrega sota demanda);
- rànquings i guanyadors/perdedors;
- comparador de moments o territoris;
- reproducció temporal;
- enllaços compartibles (URL) i exportació;
- desplegament a GitHub Pages.

Actualitzat també el text d'estat de `que-es.astro` per reflectir el timeline.

---

## 19. Gràfic resum del total d'exemplars (2026-12-22)

> Secció afegida a la versió 1.6. Registra el primer gràfic de la secció de dades, previ al filtre territorial.

### 19.1 Objectiu i decisió

- Objectiu: respondre la pregunta **«Hi ha més arbres o menys?»** amb una única línia total.
- Es compta **tots els exemplars (arbres i palmeres)**, com fa el pipeline.
- La línia és la **sèrie comparable viari + zona, 2018_2T–2026_3T**, perquè parcs només existeix des del 2021_1T i sumar-lo introduiria un salt de cobertura, no un augment real. Els parcs s'expliquen a la nota metodològica del gràfic.
- Amb les dades actuals: 201.461 exemplars el 2018_2T → 188.936 el 2026_3T (−12.525, −6,2 %); màxim de 204.795 el 2020_1T. El total amb parcs el 2026_3T és de 222.272 exemplars.

### 19.2 Implementació

- Nou bloc `summary-card` a `DataSection.astro`, per sobre del timeline per espècie, amb títol, subtítol, frase resum generada, gràfic, taula accessible i nota metodològica.
- Nou script `src/scripts/totals-app.ts`: llegeix `public/data/scope_timeseries.json` (1,8 KB), suma viari + zona, calcula la frase resum i dibuixa un SVG de línia amb tooltip (total i variació respecte del trimestre anterior), marca del tall del 23/03/2021 i taula alternativa.
- Estils grisos afegits a `base.css` aprofitant els tokens existents; sense dependències noves ni canvis al pipeline.
- Actualitzats `que-es.astro` i `README.md`.

### 19.3 Proper pas

- Es manté com a següent peça funcional el filtre territorial (districte/barri) al timeline per espècie, i després rànquings, reproducció temporal i desplegament.

---

## 20. Esmena del gràfic de total: tots els àmbits i explicació dels salts (2026-12-22)

> Secció afegida a la versió 1.7. Esmena la secció 19: la línia única de viari + zona no responia prou bé «en total n'hi ha més o menys?».

### 20.1 Què es corrigeix

- El gràfic passa a mostrar el **total de tots els inventaris disponibles** a cada trimestre (viari + zona + parcs quan existeixen), no només viari + zona.
- Els canvis de cobertura es dibuixen com a **talls de la línia**, no com a increments: el 2018_2T entra zona i el 2021_1T entren parcs (coincidint amb el tall metodològic del 23/03/2021).
- El tooltip i la taula mostren el desglossament per àmbit, el total i la variació només quan la cobertura és la mateixa.
- La targeta inclou una explicació generada amb les dades: per què el total de 2018 sembla més baix, què passa el 2021_1T i què diu la comparació a cobertura constant.

### 20.2 Resposta amb les dades actuals

- **Amb tots tres inventaris (2021_1T–2026_3T):** es baixa de 229.979 a 222.272 exemplars (−7.707, −3,4 %). El màxim és de 233.972 el 2023_1T. Per tant, **n'hi ha menys**.
- **Cobertura constant viari + zona (2018_2T–2026_3T):** de 201.461 a 188.936 (−12.525, −6,2 %). També **n'hi ha menys**.
- **Per què el total de 2018 és més baix:** el 2018_1T només existia viari (156.254); zona entra el 2018_2T (+45.208) i parcs el 2021_1T (+35.023).
- **Per què salta el 2021_1T:** entren 35.023 exemplars de parcs, però al mateix trimestre el tall metodològic fa caure viari + zona en 8.558 (de 203.514 a 194.956). El salt del total (+26.465) és de cobertura, no de creixement.

### 20.3 Peces tocades

- `src/scripts/totals-app.ts`: suma tots els àmbits, segments per cobertura, tooltip amb desglossament, resum i explicació dinàmics, taula amb columnes per àmbit.
- `src/components/DataSection.astro` i `src/styles/base.css`: llista d'explicacions i nota metodològica actualitzada.
- `que-es.astro` i `README.md`: text actualitzat.

---

## 21. Gràfic resum centrat només en l'arbrat viari (2026-12-22)

> Secció afegida a la versió 1.8. Esmena les seccions 19 i 20: el gràfic resum passa a mostrar només l'inventari viari.

### 21.1 Decisió

- El gràfic de la pregunta «n'hi ha més o menys?» mostra només l'**arbrat viari** (arbres i palmeres), que és l'únic inventari amb dades a tots els 35 trimestres (2018_1T–2026_3T) i permet una sola línia contínua sense talls de cobertura.
- És el 65,3 % dels exemplars actuals (145.034 de 222.272 el 2026_3T). Zona i parcs queden fora del gràfic; la nota indica que també baixen des del seu primer trimestre.

### 21.2 Xifres

- 2018_1T: 156.254 exemplars viaris.
- Màxim: 157.675 el 2020_3T.
- Mínim: 145.034 el 2026_3T.
- Variació: −11.220 (−7,2 %).
- Tall del 2021_1T: de 157.547 a 154.323 (−3.224, −2,1 %).
- Des del 2021_1T fins al 2026_3T: de 154.323 a 145.034 (−9.289, −6,0 %).

### 21.3 Implementació

- `src/scripts/totals-app.ts` simplificat: només viari, línia contínua, tooltip amb total i variació respecte del trimestre anterior, marca del tall del 2021 i taula.
- `src/components/DataSection.astro`: títol «Arbrat viari: n'hi ha més o menys?», subtítol i nota metodològica actualitzats.
- `que-es.astro` i `README.md` actualitzats.

---

## 22. Gràfic de distribució per espècies (2026-12-22)

> Secció afegida a la versió 1.9. Registra el nou gràfic de circumferència (donut) situat entre el resum de total d'exemplars i el timeline per espècie.

### 22.1 Decisió i contingut

- Títol: **«Distribució per espècies»**.
- Dades: darrer trimestre disponible (**2026_3T**), tots els àmbits (viari, zona i parcs), tots els exemplars (arbres i palmeres). Total: 222.272 exemplars.
- Es mostren les espècies amb quota individual **≥ 2 %** (fins a un màxim de 10); la resta s'agrupa a **«Altres»**.
- Amb les dades actuals: 10 espècies destacades (Plàtan 19,8 %, Lledoner 10,2 %, Tipuana 5,6 %, Acàcia del Japó 4,6 %, Pi pinyoner 3,7 %, Melia 3,4 %, Arbre ampolla 2,9 %, Troana 2,5 %, Xicranda 2,5 %, Pi blanc 2,2 %) i «Altres» amb la resta d'espècies.
- Es manté la paleta grisa del disseny: tons alterns per distingir els formatges i gris clar per a «Altres».

### 22.2 Implementació

- Nou script `src/scripts/distribution-app.ts`: llegeix `public/data/species_timeseries.json`, calcula la distribució del darrer trimestre, dibuixa un donut SVG amb tooltip per formatge, llegenda amb valors absoluts i quota, i taula accessible.
- `DataSection.astro`: nova targeta entre el resum total i el timeline; `base.css` amb estils del donut, llegenda i layout responsive.
- Actualitzats `que-es.astro` i `README.md`.

---

## 23. Taula de distribució per espècies ampliada al top 20 (2026-12-22)

> Secció afegida a la versió 1.10. Amplia la taula accessible del gràfic de distribució de la secció 22.

- La taula desglossa ara les **20 espècies més freqüents** (abans 10), amb rank, exemplars i quota; la resta de les 498 espècies (478) s'agrupa a **«Altres»** amb 59.702 exemplars (26,9 %).
- El top 20 suma 162.570 exemplars (73,1 % del total de 222.272).
- El donut i la llegenda es mantenen amb les espècies destacades ≥ 2 % (fins a 10) perquè no es faci il·legible; la nota metodològica explica la diferència entre gràfic i taula.
- Canvis a `src/scripts/distribution-app.ts` i `DataSection.astro`.

---

## 24. Filtre del mapa per espècie (2026-12-23)

> Secció afegida a la versió 1.11. Complementa la secció 6.2 i la Fase 4: concreta la funcionalitat de filtrar el mapa per una espècie i mostrar només els seus punts.

### 24.1 Objectiu

- Al mapa interactiu, poder **triar una espècie** (cercador amb nom català o científic, com el del timeline) i que el mapa **mostri només els punts d'aquella espècie**, amagant la resta de l'arbrat.
- Pregunta que respon: *on són els plàtans que queden? on són els lledoners? on és una espècie concreta a la ciutat?*
- Ha de ser fàcil de desactivar i tornar a la vista general, i ha de mantenir la fitxa de l'arbre en clicar un punt.

### 24.2 Comportament proposat

- Selector d'espècie integrat a la barra de controls del mapa, al costat del cercador d'adreces i d'«Ubica'm».
- En triar una espècie:
  - aplicar un filtre a la capa `trees` de PMTiles (p. ex. `map.setFilter('trees', ['==', ['get', 'cientific'], clau])`);
  - mantenir el zoom i la posició actuals del mapa;
  - mostrar un indicador amb el nom de l'espècie filtrada i el nombre de punts visibles o acumulats;
  - oferir un botó per netejar el filtre i recuperar tots els arbres.
- El tooltip i la fitxa en clicar un arbre continuen funcionant igual, perquè els punts filtrats són els mateixos features de PMTiles.
- Opcionalment, indicar si l'espècie no té cap punt al trimestre carregat (estat buit) en lloc de deixar el mapa buit sense explicació.

### 24.3 Viabilitat i dades

- Els PMTiles generats per `pipeline/build_tiles.py` ja inclouen les propietats `cientific` i `catala` a cada arbre, i `species_timeseries.json` té les mateixes claus científiques normalitzades; el filtre es pot fer directament al client sense regenerar dades.
- El filtre és dins del navegador i no envia res a cap servidor.
- Cal tenir en compte que el mapa només carrega l'últim trimestre (2026_3T) i que la cobertura dels tres àmbits és desigual; la fitxa i la nota metodològica existents ja ho expliquen.

### 24.4 Criteris d'acceptació

- [x] Es pot cercar i triar una espècie des del mapa.
- [x] En triar-la, només es veuen els punts d'aquella espècie.
- [x] Es pot netejar el filtre i recuperar tots els arbres.
- [x] Clicar un punt filtrat obre la fitxa correcta.
- [x] Funciona també en mòbil i amb teclat.

---

## 25. Pàgina d'espècies, edat de plantació i permalink del mapa (2026-12-23)

> Secció afegida a la versió 1.12. Implementa el punt 4 (cercador i fitxa d'espècie) de la Fase 3, amplia el pipeline amb l'any de plantació i tanca el permalink del filtre d'espècie al mapa.

### 25.1 Pipeline

- `pipeline/build.py` recull `data_plantacio` de l'últim trimestre comú (2026_3T) durant la passada habitual, amb suport per a dates ISO i `dd/mm/aaaa`, i genera `public/data/species_planting.json` amb recomptes per any, informats i no informats per espècie.
- `quality_report.json` inclou el bloc `planting_dates` amb el total informat, no informat i la proporció.
- L'edat estimada es calcula com `any del trimestre − any de plantació`.

### 25.2 Pàgina `/especies/`

- Nova pàgina `src/pages/especies.astro` i script `src/scripts/species-app.ts`, enllaçada al menú.
- Cercador combobox per nom català, castellà o científic (amb les espècies més abundants com a suggeriments inicials).
- Fitxa amb exemplars, quota, rànquing, variació a 1 i 3 anys, gràfic d'evolució amb tall del 23/03/2021, desglossament per àmbits, top 5 districtes i barris, any de plantació i edat estimada (mitjana, mediana i barres per dècades) i taula accessible.
- URL compartible `?especie=clau` i botó «Veure aquesta espècie al mapa».

### 25.3 Mapa

- `src/pages/index.astro` afegeix `id="mapa"`.
- `src/scripts/map-app.ts` llegeix `?especie=...` i activa automàticament el filtre d'espècie en arribar des de la fitxa.
- `territory-store.ts` incorpora el rànquing territorial per espècie usat a la fitxa.

---

## 26. Tancament de filtres i cerca sense castellà (2026-12-23)

> Secció afegida a la versió 1.13. Actualitza l'estat de les seccions 24 i 25 i registra la retirada del castellà de la cerca i dels resultats.

- **Secció 24 implementada:** el filtre per espècie al mapa ja és funcional amb combobox a la barra de controls, suggeriments inicials amb les espècies més abundants, cerca per nom català o científic, navegació amb teclat, botó «Neteja» i filtre `map.setFilter` sobre la capa `trees` (amb normalització de noms científics i sinònims). La vista no es mou i la fitxa continua funcionant.
- **Filtre territorial implementat:** barra pròpia a la secció de dades amb desplegables en cascada de districte i barri, càrrega sota demanda de `territory_timeseries.json`, i recàlcul de la distribució, les tendències i el timeline. La quota es calcula dins del territori, «Tota la ciutat» suma els àmbits disponibles amb avís de cobertura i el gràfic de total viari es manté com a dada de ciutat. Les dades territorials pre-2021 s'expliquen com a herència de codi o spatial join.
- **Secció 25 implementada:** pipeline amb `species_planting.json` i bloc `planting_dates` a `quality_report.json`; pàgina `/especies/` amb cercador, fitxa completa, edat estimada, URL `?especie=` i botó cap al mapa filtrat; el mapa llegeix `?especie=` per activar el filtre automàticament.
- **Castellà retirat de cerca i resultats:** la cerca d'espècies (pàgina `/especies/`, filtre del mapa i selector del timeline) ja només accepta nom català o científic, i la fitxa de l'espècie i els gràfics mostren el nom català amb el científic com a alternativa, sense castellà. El camp `castella` continua existint a les dades però no s'usa a la interfície.

---

## 27. Cartografia de barris/districtes i mètriques per habitant i km² (2026-12-23)

> Secció afegida a la versió 1.14. Implementa la part de cartografia i ràtios territorials de la Fase 4.

### 27.1 Pipeline i dades

- `pipeline/fetch_reference.py` descarrega ara el padró 2026 del dataset CKAN `pad_mdbas` (`2026_pad_mdbas.csv`) cap a `dades/pad_mdbas_2026.csv` (1.729.963 habitants, referència 2026-01-01).
- Nou script `pipeline/build_territory_metrics.py` (també invocat des de `build.py` si hi ha el padró) que creua `territory_timeseries.json` amb el padró i la cartografia oficial:
  - `public/data/territory_metrics.json`: població, àrea km², exemplars del darrer trimestre (2026_3T), arbres per 1.000 habitants i arbres per km² per als 73 barris i 10 districtes, més totals de ciutat.
  - `public/data/territoris_barris.geojson` (552 KiB) i `public/data/territoris_districtes.geojson` (256 KiB), amb coordenades arrodonides i només codi i nom.
- Totals de ciutat: 222.272 exemplars (222.263 amb territori conegut; 9 exclosos per barri desconegut), 1.729.963 habitants, 101,7 km², 128,48 arbres per 1.000 habitants i 2.185,5 arbres/km².

### 27.2 Visualització

- Nova targeta `TerritoryMetrics.astro` dins `DataSection.astro` amb mapa coroplètic MapLibre sobre CARTO Positron.
- Controls de nivell (Barris/Districtes) i mètrica (Arbres per 1.000 habitants / Arbres per km²).
- Escala de grisos en 5 classes per quantils, llegenda de rangs, tooltip amb nom, exemplars, població, àrea i les dues ràtios, i taula accessible ordenada per la mètrica activa.
- Nota metodològica: el padró 2026 només s'aplica al darrer trimestre, l'àrea és l'oficial i els territoris sense barri conegut queden exclosos.

---

## 28. Guanyadors i perdedors: rànquing, bump chart i scatter (2026-12-23)

> Secció afegida a la versió 1.15. Implementa la secció 6.3 del roadmap (Fase 3).

### 28.1 Contingut

- Nova targeta `RankingSection.astro` i script `ranking-app.ts` dins `DataSection.astro`.
- Controls de període (darrer trimestre, darrer any, darrers 3 anys o des del 2018), àmbit (tota la ciutat per defecte, viari, zona, parcs) i criteri (variació absoluta o percentual).
- Respecta el filtre territorial compartit (barri/districte).
- Titular dinàmic amb el guanyador i el perdedor principals.
- Taules de guanyadors i perdedors (top 10) amb exemplars inicials, finals, variació absoluta i percentual; en criteri percentual s'exclouen les espècies amb menys de 20 exemplars a l'inici i les que comencen a 0 es mostren com a «nou».
- Bump chart de les 10 espècies més abundants al final del període durant els últims 12 trimestres, amb tooltip i taula accessible.
- Scatter «mida vs canvi» amb escala logarítmica a l'eix X, variació percentual a l'eix Y, punts destacats per als 5 majors guanyadors i perdedors absoluts, tooltip i taula accessible.
- Nota metodològica i avisos de cobertura de l'àmbit i del territori.

---

## 29. Retirat el bump chart de guanyadors i perdedors (2026-12-23)

> Secció afegida a la versió 1.16. Esmena la secció 28: s'elimina el gràfic de canvis de posició perquè no aportava informació útil (pràcticament només canviava una posició).

- Es manté la resta de la targeta de guanyadors i perdedors: controls de període, àmbit i criteri, titular dinàmic, taules top 10 i scatter «mida vs canvi».
- S'eliminen el bump chart, la seva taula associada, els estils i els textos que l'esmentaven a `README.md` i `que-es.astro`.

---

## 30. Publicació a GitHub Pages (2026-12-23)

> Secció afegida a la versió 1.17. Tanca el desplegament pendent de la Fase 2.

- Web publicada a https://papersvells.github.io/arbrat-barcelona/ servida des de la branca `gh-pages`.
- Astro configura `base` amb la variable `BASE_PATH` (per defecte `/`); el desplegament compila amb `BASE_PATH=/arbrat-barcelona/`.
- Nou helper `src/config/paths.ts` (`BASE_URL`, `withBase`, `dataUrl`) perquè enllaços i `fetch` de dades respectin la ruta base; actualitzats tots els scripts i components.
- Nou script `scripts/deploy-pages.mjs` i ordre `npm run deploy`: compila, inclou `.nojekyll` i puja `dist/` (amb `public/data/` generat) a `gh-pages`.
- GitHub Pages ja està actiu amb origen `gh-pages`; comprovat que la pàgina, els GeoJSON i els PMTiles retornen 200.

---

## 31. Optimització de càrrega per a mòbils (Fase 1) (2026-12-23)

> Secció afegida a la versió 1.18. Implementa la primera fase de l'optimització de càrrega i rendiment per a mòbils.

- Nou `src/scripts/data-store.ts` amb caché de promeses perquè `species_timeseries.json` i `scope_timeseries.json` es demanin una sola vegada entre tots els scripts.
- Nou `src/scripts/lazy.ts` (`whenNearViewport`) per inicialitzar distribució, tendències, rànquing, timeline, mapa temàtic i filtre territorial només quan són a 300 px de la vista.
- Nou `public/data/territories.json` (7 KB) generat pel pipeline per omplir els selectors de districte/barri; `territory_timeseries.json` (4 MB) només es carrega en triar un territori.
- La pàgina `/especies/` només demana les dades territorials en obrir una fitxa.
- El mapa temàtic només carrega el GeoJSON del nivell actiu (barris o districtes); l'altre es demana sota demanda i queda en caché.

---

## 32. Pàgina de metodologia (2026-12-23)

> Secció afegida a la versió 1.19. Tanca la pàgina de metodologia pendent de la Fase 2.

- Nova pàgina `/metodologia/` enllaçada al menú principal, a `que-es.astro` i a la pàgina d'espècies.
- Contingut: objectiu i abast, fonts de dades, cobertura dels tres àmbits, tall del 23/03/2021, normalització d'espècies, territori pre-2021, definicions dels càlculs, arbres per habitant/km², any de plantació i edat, mapa i filtres, limitacions, reproducibilitat i enllaç a crèdits.

---

## 33. Arbres notables: llistat, fitxes, fotos i capa al mapa (2026-12-23)

> Secció afegida a la versió 1.20. Implementa la secció 4 i la tasca de la Fase 4 d'arbres notables/emblemàtics.

- **Fonts integrades i desduplicació:** dataset municipal d'arbres d'interès local (208), llista d'arbres monumentals de Catalunya secció Barcelonès via Viquipèdia (4, integrats als municipals corresponents per espècie i proximitat) i inventari viari amb `catalogacio = INTERÈS LOCAL` (682 files, 603 fusionades amb les fitxes existents i 79 afegides com a complement sense descripció ni foto).
- **Pipeline:** `pipeline/fetch_reference.py` descarrega el wikitext de la Viquipèdia i en desa la secció Barcelonès a `dades/barcelones.wiki.json`; nou `pipeline/build_notables.py` genera `public/data/notable_trees.json` (287 registres; 160 amb foto, 208 amb descripció i 141 amb any estimat) i anota els recomptes a `quality_report.json`; `pipeline/build.py` el crida automàticament.
- **Fitxa:** espècie, adreça, barri/districte, coordenades, any estimat amb font, protecció/codi, dimensions, codi d'inventari, descripció, fotos amb autoria/llicència i enllaços a les fonts.
- **Fotos i llicències:** enllaços remots a Open Data BCN (llicència indicada per imatge; les fitxes municipals porten camps buits) i a Wikimedia Commons (CC BY-SA 4.0); cada foto mostra la seva atribució i enllaç a l'origen.
- **Web:** nova pàgina `/arbres-notables/` amb llistat de targetes, cerca, filtres per districte/protecció/font, fitxa amb URL compartible `#id` i enllaç creuat des de la fitxa d'espècie (`/arbres-notables/?especie=`). Nova capa commutable «Arbres notables» al mapa general, clicable, amb fitxa resumida dins del panell i suport a `?notable=id`.
- **Limitacions:** el dataset municipal són llocs/equipaments i de vegades arbredes o grups, no sempre un exemplar individual; la desduplicació de l'inventari és aproximada per proximitat i espècie; les imatges municipals no porten llicència explícita al camp corresponent.

---

## 34. Substitucions per ubicació a l'inventari viari (2026-12-23)

> Secció afegida a la versió 1.21. Implementa la secció 6.7 i tanca la tasca de substitucions de la Fase 5 (només viari, 3 m i 2 trimestres).

- **Criteri:** un `codi` que desapareix definitivament i un codi nou que no havia existit abans i apareix a ≤3 m en un o dos trimestres, dins del mateix barri quan hi és informat. El pas 2020_4T→2021_1T (tall del 23/03/2021) no s'emparella mai. Els canvis d'espècie amb el mateix `codi` no es compten com a substitucions.
- **Pipeline:** `pipeline/build_replacements.py` (també cridat des de `build.py`) llegeix els ZIP reals de `viari`, calcula l'estabilitat de codis, emparellaments un-a-u amb confiança alta/mitjana/baixa (distància, retard, adreça, barri i `data_plantacio`) i genera `replacements.json`, `replacement_cases.json` i `replacement_sample.json`, i anota els resultats a `quality_report.json`.
- **Resultats:** 284 substitucions inferides sobre 24.477 retirades elegibles (1,2 %), 14,4 % replantades amb la mateixa espècie, retard mitjà 1,06 trimestres; confiança alta 85, mitjana 55 i baixa 144. Els grups de canvis simultanis en una mateixa via es marquen com a possibles re-codificacions.
- **Validació:** mostra estratificada de 60 casos revisada documentalment (`pipeline/replacement_validation.json`): 15 substitucions clares, 41 dubtes i 4 errors d'inventari; precisió del 25 %. No és inspecció de camp ni ortofoto.
- **Web:** nova pàgina `/substitucions/` amb resum, filtres, matriu de transicions clicable, fluxos SVG, mapa MapLibre de casos, taula paginada i resultats de la validació; enllaç al menú i secció nova a `/metodologia/`.
- **Limitacions:** el percentatge de retirades amb substitució propera és conservador perquè el denominador inclou qualsevol codi que desapareix i no torna, incloses possibles re-codificacions o errors d'inventari; la causa de la retirada no consta a les dades.

---

## 35. Reconciliació de caselles de les fases (2026-12-23)

> Secció afegida a la versió 1.22. Actualitza les caselles de la secció 9 i de la Fase 1A (secció 15.3) perquè reflecteixin l'estat real documentat a les seccions 16–34, sense eliminar ni reescriure contingut anterior.

- **Fases 0 i 1:** completades (pipeline, normalització, tres àmbits, territoris pre-2021, cartografia, padró 2026, agregats, validació, arbres notables i documentació de qualitat). De la secció 11 només queda oberta la decisió 8 (classificació autòctona/exòtica).
- **Fase 2:** completada excepte la reproducció temporal del timeline. La casella de stack es marca com a esmenada (Astro + TypeScript + SVG, secció 18.1).
- **Fase 3:** fets rànquing/scatter (bump chart retirat, secció 29), cercador i fitxa d'espècie, permalinks i selector d'àmbit. Queden pendents el comparador de dos moments/territoris i l'exportació PNG i descàrrega CSV.
- **Fase 4:** fets cartografia i ràtios, arbres notables i primera fase d'optimització mòbil. Queden pendents els agregats per graella, el selector temporal i el filtre d'àmbit al mapa (el filtre per espècie ja hi és).
- **Fase 5:** feta només la de substitucions. Queden pendents altes/baixes per `codi`, diversitat (Shannon/Simpson), arbres vs palmeres/categories/catalogació, plantacions i edat en els tres nivells complets, i reg i aigua.
- **Fases 6 i 7:** sense canvis; continuen pendents els creuaments amb altres datasets, les narratives, la classificació autòctona/exòtica, el poliment final (accessibilitat, SEO, documentació/llicències, validació) i el llançament i comunicació.

---

## 36. Optimització de càrrega per a mòbils (Fase 2) (2026-12-23)

> Secció afegida a la versió 1.23. Completa la tasca de rendiment mòbil de la Fase 4 amb la segona fase d'optimització.

- **Opcions de MapLibre per mòbil:** nou helper `mapPerformanceOptions()` a `src/config/map.ts` (pixel ratio limitat a 2, memòria de tessel·les reduïda a 40 en mòbil, `fadeDuration: 0`, sense antialias i sense refrescar tessel·les caducades) aplicat al mapa principal, al mapa temàtic i al mapa de substitucions. També s'ha afegit `preconnect` a CARTO a `Base.astro`.
- **Mapa principal:** `notable_trees.json` (424 KB) i la capa d'arbres notables ja no es carreguen a l'inici; es difereixen fins que el mapa és a punt (`requestIdleCallback` amb timeout de 2,5 s) o fins que l'usuari activa la capa. Si la URL porta `?notable=`, es carrega immediatament.
- **Pàgina `/substitucions/`:** MapLibre ara és un `import()` dinàmic i el mapa s'inicialitza només quan és a prop de la vista (`whenNearViewport`). El bundle inicial de la pàgina baixa de ~1 MB a ~12 KB de JS propis i deixa de carregar el motor del mapa si l'usuari no hi arriba. El mapa també usa les opcions de rendiment mòbil.
- **Pàgina `/especies/`:** `species_planting.json` (64 KB) ja no es demana a l'inici; es carrega sota demanda en obrir una fitxa d'espècie.
- **Pàgina `/arbres-notables/`:** les targetes usen `content-visibility: auto` amb mida intrínseca per reduir el cost de pintat del llistat llarg en mòbil (les imatges ja eren `loading="lazy"`).
- **Verificació:** `npm run build` correcte; el JS inicial de `/substitucions/` ja no inclou maplibre-gl.

---

## 37. Abast tancat de les fases 2, 3 i 4 (2026-12-23)

> Secció afegida a la versió 1.24. Marca com a fora d'objectiu els elements pendents de les fases 2, 3 i 4. Convenció de caselles: `[x]` fet, `[-]` fora d'objectiu, `[ ]` pendent.

- **Fase 2:** es descarta la **reproducció temporal** del timeline. La resta de la fase ja estava feta.
- **Fase 3:** es descarten el **comparador de dos moments/territoris** i l'**exportació PNG i descàrrega CSV**. Els permalinks, el cercador, la fitxa d'espècie i el selector d'àmbit ja estan fets.
- **Fase 4:** es descarten els **agregats per graella**, el **selector temporal al mapa** i el **filtre d'àmbit al mapa**. Els agregats per barri/districte, els punts per espècie, el filtre per espècie, la cartografia, les mètriques, els arbres notables i l'optimització mòbil ja estan fets.
- Aquests elements no formen part de l'objectiu del projecte i no es tornaran a proposar com a pendents.

---

## 38. Classificació per origen de les espècies (2026-12-23)

> Secció afegida a la versió 1.25. Tanca la decisió oberta 8 i implementa la classificació autòctona/exòtica com a pàgina separada.

- **Criteri:** autòctona = àrea natural dins de la conca mediterrània (sense Macaronèsia); exòtica = fora; híbrida = híbrid o cultivar d'origen no assignable a un sol àmbit. La condició d'invasora és un camp independent segons el Catàleg espanyol d'espècies exòtiques invasores (RD 630/2013).
- **Curadoria:** `pipeline/species_origin.json` amb 133 entrades base que cobreixen 231 espècies de 742 (98,4 % dels exemplars de 2026_3T); les no revisades queden com a desconegudes. Fonts: Euro+Med PlantBase, POWO i RD 630/2013.
- **Pipeline:** nou `pipeline/build_origin.py` que genera `public/data/species_origin.json` (classificació per clau d'espècie) i un bloc `species_origin` a `quality_report.json`; `build.py` el crida automàticament.
- **Web:** nova pàgina `/origen/` amb resum per origen, gràfic d'evolució apilat amb tall del 2021, taula filtrable d'espècies (cerca, origen i només invasores), enllaç a la fitxa d'espècie i nota metodològica. Enllaçada al menú principal i a `/metodologia/`.
- **Resultats 2026_3T:** 30,9 % autòctones (68.649), 44,6 % exòtiques (99.169), 22,9 % híbrides o cultivars (50.896) i 1,6 % desconegudes (3.558); 21 espècies invasores amb 8.530 exemplars (3,8 %).

---

## 39. Retocs de la pàgina d'origen i normalització de duplicats (2026-12-24)

> Secció afegida a la versió 1.26. Completa la secció 38 amb la revisió de duplicats i el redisseny wireframe/mòbil de `/origen/`.

- **Només darrer trimestre:** la llista d'espècies de `/origen/` només mostra les que tenen exemplars a 2026_3T; les variants desaparegudes (com les quatre invasores amb 0) ja no surten.
- **Duplicats de format i errata unificats:** afegides 18 equivalències a `pipeline/species_synonyms.json` (com `robinia pseudoacacia 'besoniana'` → `'bessoniana'`, `citrus aurantium` → `citrus x aurantium`, variants de cometes/`®`/ordre de cultivar com `ombrella`, `vallis clausa platanor`, `royal burgundy`, `resista 'new horizon'`, `green vase 'flekova'`, i errates com `masjoani`, `galissonnière`, `evereste`). El pipeline passa de 742 a 724 espècies. Els casos dubtosos (subespècies, formes, colors de flor) es mantenen separats.
- **Wireframe:** pàgina sense colors; insígnies amb vora i text, gràfic en tons de gris i llegenda monocroma.
- **Mòbil:** la taula passa a llista de targetes apilades sense scroll horitzontal, filtres a amplada completa, `min-width: 0` als fills i tooltip limitat a l'amplada del gràfic.
- **Cobertura després de la normalització:** 224 espècies classificades de 724 (98,4 % dels exemplars de 2026_3T); 20 espècies invasores amb 8.530 exemplars.

---

## 40. Espècies rares visibles al mapa a tots els zooms (2026-12-24)

> Secció afegida a la versió 1.27. Corregeix que les espècies amb molt pocs exemplars poguessin desaparèixer en filtrar-les al mapa.

- **Causa:** `pipeline/encode_trees.mjs` alleugereix les tessel·les z10–z13 amb un mostreig determinista per hash del `codi` (1/16 a z10, 1/8 a z11, 1/4 a z12, 1/2 a z13). Amb un sol exemplar, com `Tamarix ramosissima 'Pink Cascade'` (zona), el punt podia no caure a la mostra fins a z14.
- **Solució:** les espècies amb ≤100 exemplars al trimestre (377 espècies, 6.129 arbres) es mantenen senceres a tots els zooms; la resta continua amb el mostreig per hash. PMTiles regenerat (14,47 MB, 189 tessel·les) i validat contra `scope_timeseries.json`.
- **Resultat:** en filtrar una espècie rara al mapa, el punt apareix des del zoom inicial sense haver d'ampliar fins a z14.

---

## 41. Arbres notables fora del mapa principal (2026-12-24)

> Secció afegida a la versió 1.28. Mou la capa d'arbres notables del mapa general a la seva pròpia pàgina.

- **Mapa principal:** eliminats la capa, la font, el botó de capa i la fitxa emergent d'arbres notables; el mapa només mostra l'arbrat de l'inventari.
- **Pàgina `/arbres-notables/`:** nou mapa MapLibre amb els punts notables (import dinàmic i càrrega quan és a prop de la vista), clic per obrir la fitxa, punt seleccionat destacat i botó «Veure al mapa» que hi navega. El contenidor té alçada pròpia i `min-width: 0`.

---

## 42. Revisió completa del repositori i primera tongada de correccions (2026-12-24)

> Secció afegida a la versió 1.29. Recull la revisió dels 66 fitxers versionats i les correccions aplicades (issues #1–#11, #28 parcial i #29, més les noves #39 i #40).

- **Pipeline:**
  - `species_key()` neteja el nom científic amb `clean_taxon_name()` i `normalize_scientific()` compara els marcadors buits sense distingir majúscules (#5).
  - `build.py` salta els 23 fitxers pre-2021 a la Pass 1 (no tenen columnes de barri ni districte), detecta l'esquema per la capçalera (`zip_columns`) i passa `--raw-dir`/`--out-dir` a `build_notables` i `--data-dir`/`--ref-dir` a `build_territory_metrics` (#3; atall de la #26).
  - `territory_timeseries.json` passa a quatre columnes paral·leles (`rows_t`, `rows_q`, `rows_s`, `rows_n`): 3,6 MB en disc i 0,17 MB gzip en lloc d'1,01 MB (#39).
  - `build_territory_metrics.py` acumula àrees en m² i recull noms i àrees dels districtes abans dels barris (`nom_districte` ja no surt buit a `territoris_barris.geojson`) (#6).
  - `build_notables.py` filtra `catalogacio`/`CATALOGACIO` amb un `pick()` comú, alinea la nota de deduplicació amb el llindar real (≤50 m) i deixa d'escriure un `thumb` idèntic a `url` (#4, #7).
  - Codi mort: noms de reserva redundants a la Pass 1, pre-check de ZIP a `build_tiles.py`, `import sys`, i `duckdb` fora de `requirements.txt` perquè cap script l'importa (#28).
- **Frontend:**
  - Classes d'estadística corregides a Origen i Substitucions (`species-stat*`) i regla `.timeline__axis-label` per als eixos del gràfic d'origen (#1).
  - La matriu de substitucions ja es renderitza (`buildMatrix()` dins `applyFilters`), amb estat propi i guàrdies de validació; els filtres conserven el hash i tanquen el popup obert (#10, #29).
  - Els contenidors es netegen quan falla la càrrega territorial a distribució, tendències, rànquing i timeline (#8), i la condició de cursa en canviar de nivell al mapa de territoris queda resolta amb una promesa compartida per nivell (#9).
  - `?especie=__proto__` ja no trenca la fitxa d'espècie (#11). S'han corregit els errors de tipus que quedaven (el projecte passa un `tsc --strict --noUnusedLocals` puntual sense errors).
  - Mapa de substitucions amb `minZoom`, taules amb `.timeline-table-wrap` (#40), `attributionControl: true` redundant tret, `setMinZoom` redundant tret, CSS mort eliminat i `whenNearViewport` reutilitzat al filtre territorial (#28).
  - `deploy-pages.mjs` neteja el directori temporal amb `finally` i no falla si no hi ha canvis per commitar (#2).
- **Dades regenerades:** `build.py` complet validat (`all_valid: true`, 724 espècies, 222.272 exemplars a 2026_3T, 284 substitucions). `build_tiles.py` no s'ha regenerat perquè les tiles no canvien.
- **Issues:** obertes #39 (format columnar) i #40 (taules sense scroll); comentades #1, #6, #20, #22, #26, #27, #28, #29, #32, #35 i #36 amb la resta de troballes.


## 43. Tancament de les issues #12–#41 i estat del backlog (2026-12-24)

> Secció afegida a la versió 1.30. Actualitza el roadmap després de tancar totes les issues obertes de GitHub (#1–#41); no queden issues obertes.

- **Corregit i tancat (issues #12–#41):**
  - Substitucions: matriu renderitzada, hash i popup, contrast AA, retard 2 a la sèrie, graella segons tolerància, tall 2021 per trimestre i dates antigues; streaming amb finestra lliscant; finals de trimestre i percentils correctes.
  - Arbres notables: hash robust, enllaços només http/https, navegació Enrere, alzina SVG quan falta foto, mapa propi amb `role` correcte i coordenades finites.
  - Espècies i origen: marcadors/proves exclosos del catàleg (714 espècies reals), validació d’orígens i divisions per zero, variacions per índex relatiu, nom `-` filtrat al timeline, filtres amb debounce i cerques precomputades.
  - Frontend i accessibilitat: jerarquia ARIA dels listbox, tooltips memòria cau, CSS per pàgines, preconnect només amb mapa, `prefers-reduced-motion`, favicon, pàgina 404, contenidors de taules amb scroll i helpers compartits a `format.ts`.
  - Pipeline i dades: `build.py` amb TSV temporal de Pass 1, validació contra files crues del ZIP i gate abans d’escriure; `encode_trees.mjs` en streaming i indexació mandrosa; `build_tiles` amb clau canònica d’espècie i validació estricta; `fetch.py`/`fetch_reference.py` amb integritat de caché, reintents i escriptura atòmica; `build.py` i sub-scripts amb codi de sortida comprovat.
  - Qualitat i publicació: `npm run check` amb `tsconfig` estricte, CI de GitHub Actions, `engines.node >=22.23.4`, `deploy-pages.mjs` valida `public/data` i `quality_report.all_valid`, i `territory_timeseries.json` en columnes.
- **Fases completades:** Fase 0, Fase 1, Fase 2, Fase 3 i Fase 4 (amb els elements marcats `[-]` fora d’objectiu de la secció 37).
- **Pendents reals:** Fase 5 (altes/baixes per codi, diversitat/concentració, arbres vs palmeres/categories/catalogació, tres nivells complets d’edat i distribució global, reg i aigua); Fase 6 (creuaments amb altres datasets, narratives i recerca continuada; l’origen ja està fet); Fase 7 (SEO i auditoria final, textos/documentació/llicències, validació final d’enllaços i llançament/comunicació).
- **Deute documental:** les xifres i trimestres escrits a mà en pàgines i `totals-app.ts` caldrà derivar-los de les dades o actualitzar-los en el proper trimestre.

---

## 44. Pàgina de diversitat (Shannon/Simpson) i concentració per ciutat i districte (2026-12-24)

> Secció afegida a la versió 1.31. Implementa la secció 6.8 i la tasca de diversitat de la Fase 5 amb una pàgina pròpia `/diversitat/` centrada en la ciutat i els 10 districtes (sense barris, decisió acordada amb el Sr. Víctor).

### 44.1 Decisió i abast

- **Pàgina separada `/diversitat/`**, enllaçada al menú principal, amb l'explicació dels índexs inclosa a dalt i al final.
- **Ciutat i districtes, sense barris:** els 10 districtes tenen mostres grans (8.835–42.429 exemplars el 2026_3T) i un mapa de 10 polígons és més llegible que un de 73 barris; el desglossament per barri queda fora d'aquesta primera versió.
- **Arbres i palmeres junts:** es compten tots els exemplars de les espècies reals, com al total i a la distribució per espècies. S'exclouen els 10 marcadors de l'inventari i els exemplars sense districte conegut; els districtes inclouen els registres amb districte conegut encara que el barri no ho sigui.

### 44.2 Pipeline

- Nou `pipeline/build_diversity.py`, cridat des de `build.py` després d'escriure els agregats i `quality_report.json`, i executable sol (`--data-dir`, `--out-dir`).
- Llegeix `territory_timeseries.json` i `species_timeseries.json`, agrupa per districte i calcula els àmbits `viari`, `zona`, `parcs` i `total` (suma dels àmbits disponibles a cada trimestre).
- Mètriques per trimestre i àmbit: `total`, `richness` (S), `shannon` (H amb ln natural), `shannon_effective` (e^H), `simpson` (1 − Σp²), `simpson_effective` (1 / Σp²), `pielou` (H / ln S) i `top5_share`. Buids com a `null`, mai zero.
- Genera `public/data/diversity.json` (82,9 KiB) amb les sèries de la ciutat, les dels 10 districtes i les 5 espècies principals del darrer trimestre de cada territori; afegeix un bloc `diversity` a `quality_report.json` amb el resum i les xifres excloses.
- Validació interna abans d'escriure (retorna codi 2 si falla): 10 districtes, igualtat de totals ciutat = suma de districtes per trimestre i àmbit, i rangs vàlids de riquesa, Shannon, Simpson, Pielou i top 5.

### 44.3 Web

- Nova pàgina `src/pages/diversitat.astro`, script `src/scripts/diversity-app.ts` i estils `src/styles/pages/diversitat.css`; enllaç al menú (`SiteHeader.astro`), a `/metodologia/` i al `README.md`.
- **Contingut:**
  - Explicació amb fórmules i interpretació: riquesa, Shannon i `e^H`, Simpson i `1/Σp²`, Pielou i top 5, amb l'avís que depenen de la mida de la mostra.
  - Resum de ciutat 2026_3T amb titular dinàmic, targetes de mètriques i top 5 d'espècies enllaçades a `/especies/`.
  - Comparació a cobertura constant amb l'arbrat viari 2018_1T–2026_3T.
  - Gràfic de línies de la ciutat per àmbit i mètrica (Shannon per defecte), amb tall del 23/03/2021, tooltip amb totes les mètriques, avisos de cobertura, eix vertical ajustat (indicat) i taula accessible.
  - Mapa coroplètic de districtes del darrer trimestre amb selector de mètrica, llegenda per quantils, tooltip amb índexs i les 3 espècies principals, titular dinàmic, taula accessible ordenada per la mètrica activa i nota metodològica. MapLibre i el GeoJSON es carreguen sota demanda en apropar-se a la vista.
- **Resultats 2026_3T:** 222.270 exemplars considerats (de 222.272; exclosos 1 marcador i 1 sense districte), 497 espècies, H = 3,7128 (e^H ≈ 41,0), Simpson = 0,9365, Pielou = 0,598, top 5 = 43,9 %. Per districtes, Nou Barris té el Shannon més alt (3,8636) i l'Eixample el més baix (2,4429, amb el top 5 al 72,2 %); Sants-Montjuïc té la riquesa més alta (326 espècies) i l'Eixample la més baixa (159).
- Al viari (cobertura constant) el 2018_1T–2026_3T la diversitat es manté pràcticament igual: Shannon 3,217 → 3,225, riquesa 235 → 288 espècies i top 5 del 54,3 % al 55,5 %. La sèrie «Tota la ciutat» té salts de cobertura (entra zona el 2018_2T, parcs el 2021_1T) que no s'han de confondre amb canvis reals.

### 44.4 Límits i properes passes

- No s'ha aplicat rarefacció: la riquesa i els índexs depenen del nombre d'exemplars, especialment en comparar districtes de mides molt diferents.
- El territori pre-2021 prové de l'herència de codi o del *spatial join* ja existent; els buits es mantenen buits i la cobertura desigual dels àmbits es marca al gràfic.
- Les xifres de mostra del text explicatiu s'actualitzen amb les dades en carregar la pàgina; la resta de xifres del text fix (714 espècies) i les del roadmap corresponen a 2026_3T.

---

## 45. Fase 5 fora d'objectiu (2026-12-24)

> Secció afegida a la versió 1.32. Marca com a fora d'objectiu les tasques pendents de la Fase 5, seguint la mateixa convenció de la secció 37.

- Es descarten **altes i baixes per `codi`**, **arbres vs palmeres/categories/catalogació**, els **tres nivells complets d'edat i la distribució global de plantacions**, i **reg i aigua**.
- Les tasques ja completades de la Fase 5 (substitucions per ubicació i diversitat/concentració) es mantenen com a fetes.
- Aquests elements no es tornaran a proposar com a pendents.

---

## 46. SEO tècnic i rutes estàtiques d'espècie (2026-12-24)

> Secció afegida a la versió 1.33. Implementa el bloc de SEO tècnic del punt «SEO i auditoria final de poliment» de la Fase 7.

- **Rutes estàtiques d'espècie:** generades les 714 pàgines `/especies/<slug>/` (una per espècie real de `species_origin.json`, excloent els 10 marcadors), amb títol i descripció únics, `h1` propi, resum SSR (recompte, quota, rànquing, variacions i origen) i `species-app.ts` hidratant la resta. Slugs compartits a `src/lib/species-slug.ts`, únics i sense accents (`platanus-x-acerifolia`). Si falten `public/data/species_timeseries.json` o `species_origin.json` el build continua amb només les pàgines fixes.
- **Navegació:** en triar espècie al cercador es navega a la ruta estàtica; `/especies/?especie=<key>` antic redirigeix a la fitxa. Enllaços d'/origen/ i /diversitat/ apunten a la nova ruta; els `?especie=` del mapa i d'arbres notables es mantenen com a filtres. El cercador filtra els marcadors d'inventari mitjançant `species_origin.json`.
- **Metadades:** `canonical` amb la ruta base correcta (`BASE_PATH`), Open Graph i Twitter, JSON-LD `WebSite` i `WebPage`/`Taxon` a les fitxes, `noindex` a la 404.
- **Indexabilitat:** `sitemap.xml` amb les pàgines fixes i les 714 fitxes, i `robots.txt` generats al build apuntant al sitemap amb la base correcta.
- **Verificació:** `npm run check` sense errors, `npm run build` amb i sense `public/data` (724 pàgines amb dades, 10 sense), canonical/sitemap/robots amb `BASE_PATH=/arbrat-barcelona/`.
- **Fora de l'abast:** sense `og:image`; queda pendent l'auditoria Lighthouse i de poliment final del punt de Fase 7.

---

## 47. Revisió de duplicats d'espècie i fusions del grup B (2026-12-24)

> Secció afegida a la versió 1.34. Elabora la llista de revisió `pipeline/species_duplicates_review.md` i aplica les decisions aprovades del grup B (casos dubtosos); el grup A (34 fusions clares) encara queda pendent d'aplicar.

- **Revisió:** `pipeline/species_duplicates_review.md` recull 59 grups candidats detectats a partir de noms catalans coincidents, gèneres antics, cultivars i variants ortogràfiques, amb recompte 2026_3T, origen i classificació A/B/C proposada. Cap duplicat exacte de clau/slug entre les 714 espècies inicials.
- **Grup B aplicat a `pipeline/species_synonyms.json` (32 entrades):**
  - `pinus austriaca` → `pinus nigra subsp. nigra` (la resta del grup del pinassa es manté).
  - `dracaena concinna 'kunth'` → `dracaena concinna`.
  - `ficus binnendijkii`, `ficus binnendijkii 'alii'` i `ficus binnendykii 'alii'` → `ficus maclellandii 'alii'`.
  - `yucca gloriosa var. tristis` → `yucca gloriosa`; `var. recurvifolia` es manté.
  - `salix matsudana 'tortuosa'` → `salix babylonica 'tortuosa'`.
  - `osteospermum 'cannington roy'` → `dimorphotheca 'cannington roy'`.
- **Manteniments explícits:** `gleditsia triacanthos f. inermis`, `butia capitata`/`odorata`, `bauhinia forficata`/subsp. `pruinosa` i `hesperocyparis glabra`/`arizonica` continuen separats.
- **Dades regenerades:** `pipeline/build.py` complet (`all_valid: true`, **707 espècies**, 717 claus amb 10 marcadors, 222.272 exemplars a 2026_3T, `unknown_species_total: 0`); `pipeline/build_tiles.py` regenerat (14,74 MB, 189 tessel·les); diversitat de la ciutat 2026_3T passa a 496 espècies de riquesa (abans 497) per la unió dels dos noms de Ficus.
- **Web:** `npm run check` sense errors i `npm run build` amb 717 pàgines (707 fitxes d'espècie); `sitemap.xml` amb 716 URL.
- **Pendent:** aplicar el grup A de la llista de revisió (34 fusions clares) quan es confirmi, i actualitzar aquest mateix document i les dades.

---

## 48. Aplicació del grup A de duplicats d'espècie (2026-12-24)

> Secció afegida a la versió 1.35. Aplica les 34 fusions clares del grup A de `pipeline/species_duplicates_review.md` i tanca la revisió de duplicats.

- **`pipeline/species_synonyms.json`** passa de 32 a **69 entrades**, amb les fusions del grup A: `prunus amygdalus`→`prunus dulcis`, `schefflera`→`heptapleurum`/`plerandra`, `acacia caven`→`vachellia caven`, `tecomaria`→`tecoma`, `feijoa`→`acca`, `sorbus domestica`→`cormus domestica`, `stranvaesia`→`photinia`, `poncirus`→`citrus trifoliata`, variants de `citrus`, `olea europaea var. europaea`→`olea europaea`, `washingtonia filifera var. robusta`→`washingtonia robusta`, `ulmus pumila var. arborea`→`ulmus pumila`, `ulmus 'dodoens'`→`ulmus x dodoens`, `acer x freemanii autumn blaze® 'jeffersred'`→`acer x freemanii 'autumn blaze'`, variants de `schinus` (incloent `var. rhoifolia`), `morus bombycis`→`morus kagayamae`, `cassia surattensis`→`senna surattensis`, `cedrela sinensis`→`toona sinensis`, `opuntia subulata`→`austrocylindropuntia subulata`, `cupressus`→`hesperocyparis`/`x hesperotropsis`, `cupressus funebris`→`cupressus pendula` i `cupressus sempervirens f. horizontalis`→`'horizontalis'`.
- **Curadoria d'origen:** `pipeline/species_origin.json` actualitza `prunus amygdalus`→`prunus dulcis` i afegeix `washingtonia robusta` i `schinus areira` com a exòtiques, amb la nota de sinonímia.
- **Dades regenerades:** `pipeline/build.py` complet (`all_valid: true`, **670 espècies**, 680 claus amb 10 marcadors, 222.272 exemplars a 2026_3T, `unknown_species_total: 0`); `pipeline/build_tiles.py` regenerat (14,74 MB, 189 tessel·les).
- **Resum d'origen actualitzat:** 221 espècies classificades de 670 (98,7 % dels exemplars): 67 autòctones, 142 exòtiques, 12 híbrides i 449 desconegudes; 19 invasores. Diversitat de la ciutat 2026_3T: 495 espècies de riquesa (abans 496).
- **Web:** textos de `/diversitat/` i `/metodologia/` actualitzats a 670 espècies (221 classificades, 98,7 %); `npm run check` sense errors i `npm run build` amb **680 pàgines** (670 fitxes d'espècie); `sitemap.xml` amb 679 URL.
- **Revisió tancada:** grups A i B aplicats; grup C i manteniments de B es conserven separats.

---

## 49. «L’ombra que et pertoca»: verd públic de més de 0,5 ha per habitant (2026-12-25)

> Secció afegida a la versió 1.36. Implementa el primer creuament de la Fase 6 (narrativa 1 de la secció 7.2) amb el dataset `espais-verds-publics` i el padró 2026.

- **Dataset:** `espais-verds-publics` d’Open Data BCN (2019, CC BY 4.0), un GeoPackage amb 190 espais verds públics de més de 0,5 ha. 182 són dins de Barcelona i 8 queden exclosos (4 a l’Hospitalet, 2 a Sant Adrià de Besòs, 1 a El Prat i 1 a Santa Coloma). Incorporat a `pipeline/fetch_reference.py` com a `dades/pev_parcs_od.gpkg`.
- **Pipeline:** nou `pipeline/build_green.py`, cridat des de `build.py` després de `build_territory_metrics.py`. Llegeix el GPKG i la cartografia oficial amb DuckDB spatial, transforma els barris a EPSG:25831, retalla els parcs per barri amb `ST_Intersection` i calcula l’àrea real; agrega per barri, districte i ciutat i creua amb la població del padró 2026.
- **Sortida:** `public/data/green_metrics.json` (73 barris, 10 districtes) amb superfície de verd, nombre d’espais, m² per habitant i m² per km²; afegeix un bloc `green_metrics` a `quality_report.json`.
- **Validació:** 73 barris i 10 districtes, codis coincidents amb `territory_metrics.json`, suma de districtes = suma de barris, àrea d’intersecció dins de l’àrea bruta dels parcs de Barcelona (4.493.771 m² de 4.503.120 m², diferència del 0,2 %), cap àrea negativa ni superior a l’àrea del barri i població positiva. `validation_ok: true`.
- **Resultats 2026_3T/padró 2026:** 182 espais dins de Barcelona, 4.493.771 m² (449,4 ha), **2,60 m² per habitant** i 44.185 m²/km². Per barris, el màxim és Diagonal Mar i el Front Marítim del Poblenou (17,46 m²/hab), seguit d’el Poble-sec (16,85) i Pedralbes (15,70); 12 barris no tenen cap espai de més de 0,5 ha inventariat. Per districtes, Sants-Montjuïc lidera (4,63 m²/hab) i l’Eixample té el mínim (0,74).
- **Web:** nova pàgina `/ombra/` («L’ombra que et pertoca», enllaçada al menú i al sitemap) amb resum de ciutat, mapa coroplètic de barris i districtes (selector de nivell i de quatre mètriques), tooltip, llegenda per quantils, taula accessible amb arbres per 1.000 habitants de context, i nota metodològica. Script `src/scripts/green-app.ts`, estils `src/styles/pages/ombra.css`.
- **Documentació:** secció de verd públic a `/metodologia/`, atribució a `/credits/` i actualització del `README.md`.
- **Caveats i proper pas:** només inclou espais públics de més de 0,5 ha del dataset de 2019; no és tota la superfície verda ni l’ombra dels arbres. El padró 2026 s’aplica com a denominador i no és una dada de 2019. Un zero indica que el dataset no hi registra cap espai de més de 0,5 ha, no que no hi hagi verd. Queda pendent el segon indicador de la narrativa, la proximitat/risc de `deficit-proximitat-espai-verd` (sis GPKG de 2018 per grups d’edat amb classificació `nRisc`, pendent d’interpretar i documentar).

## 50. Revisió temporal de duplicats, noms mostrats i discontinuïtats documentades (2026-12-25)

> Secció afegida a la versió 1.37. Completa la revisió de duplicats amb la sèrie temporal i documenta les reclassificacions de l'inventari.

- **Duplicats temporals:** la revisió anterior només mirava els totals del 2026_3T i no veia canvis de nom. S'han afegit 10 equivalències a `pipeline/species_synonyms.json` (70 → 80 entrades): `acer campestre 'fastigiata'`→`'pyramidale'`, `ulmus 'sapporo autumn gold'`→`ulmus resista® 'sapporo autumn gold'`, `ulmus pumila 'umbraculifera'`→`ulmus minor 'umbraculifera'`, `acer acer japonicus`→`acer japonicus`, `fraxinus berlanderiana`→`fraxinus berlandieriana`, `fraxinus ornus 'obelisk'`→`obelisk® 'paus johannes-paulus ii'`, `malus everest`→`malus perpetu® 'evereste'` (i `malus 'evereste'` apunta al nou destí), `butia capitata`→`butia odorata`, `crataegus x ruscinonensis`→`crataegus x sinaica`, `ligustrum japonicum 'excelsum superbum'`→`ligustrum lucidum 'excelsum superbum'` i `morus australis 'fruitless'`→`morus alba 'fruitless'`. Resultat: **660 espècies reals** (abans 670).
- **Noms mostrats:** `pipeline/build.py` tria el nom científic de manera determinista (prefereix la fila que coincideix amb la clau canònica i, si no n'hi ha, deriva el nom de la clau). Això corregeix `acca sellowiana`, que mostrava «Feijoa sellowiana», i els altres 12 desajustos clau/nom; queden 0 desajustos.
- **Notes de discontinuïtat:** nou `pipeline/species_notes.json` amb avisos i trimestres de trencament; `build.py` els incorpora a `species_timeseries.json` (`note` i `breaks`). Les fitxes mostren l'avís i les variacions que creuen un trencament surten com a «No comparable (canvi d'inventari)» (especialment `ulmus minor`/`ulmus pumila` al 2023_4T, on la caiguda de 583 a 3 era una reclassificació cap a `ulmus pumila`, no una pèrdua real).
- **Salts no fusionats documentats:** `ulmus minor`/`ulmus pumila` (2023_4T), `bauhinia forficata`/subsp. `pruinosa` (2023_1T), `robinia pseudoacacia 'casque rouge'`/`robinia x margaretta 'pink cascade'` (2023_1T), `washingtonia sp`/`washingtonia x filibusta` (2023_1T–2024_2T), `hesperocyparis glabra 'glauca'`/`hesperocyparis arizonica` (2025_2T) i `pinus nigra`/subsp. `salzmannii` (2020_1T). `callistemon citrinus 'splendens'` i `melaleuca citrina` es mantenen separats perquè són cultivar i espècie.
- **Detecció automàtica:** `quality_report.json` inclou `species_temporal_swaps` amb els parells del mateix gènere o nom català que intercanvien recomptes entre trimestres consecutius (6 candidats actuals, tots ja documentats).
- **Web i documentació:** `src/components/SpeciesProfile.astro`, `src/lib/species-build.ts` i `src/scripts/species-app.ts` mostren les notes i anul·len les variacions no comparables; `/metodologia/` té la secció «Reclassificacions i discontinuïtats conegudes»; actualitzats `pipeline/species_duplicates_review.md` i el recompte de 660 espècies a `/metodologia/` i `/diversitat/`.
- **Validació:** `pipeline/build.py` amb `all_valid: true`, 660 espècies (217 classificades per origen, 443 desconegudes; 98,7 % dels exemplars), 0 desajustos clau/nom; `npm run check` sense errors; `pipeline/build_tiles.py` regenerat (14,74 MB, 189 tessel·les) i `npm run build` amb **671 pàgines** (660 fitxes d'espècie).


## 51. «Proximitat a l'espai verd»: dèficit de proximitat per grups d'edat (2026-12-25)

> Secció afegida a la versió 1.38. Completa el segon indicador de la narrativa «L'ombra que et pertoca» amb el dataset `deficit-proximitat-espai-verd` i el padró 2018 per edat.

- **Datasets:** `deficit-proximitat-espai-verd` (Open Data BCN, 2018, CC BY 4.0), sis GeoPackages per grups d'edat (`0-4`, `5-14`, `15-19`, `20-34`, `35-74` i `75`) amb fragments d'illes censals i el camp `nRisc` (`1A`/`1AE` 5–10 min, `2A`/`2AE` 10–15 min, `3A`/`3AE` més de 15 min; `A` concentració de població i `AE` també d'equipaments), i `pad_mdbas_edat-1` (padró municipal 2018 per edat, barri i secció censal, referència 2018-01-01, 1.606.881 habitants, CC BY 4.0).
- **Ingesta:** `pipeline/fetch_reference.py` descarrega els sis GPKG a `dades/pev_risc_*_od.gpkg` i el padró 2018 a `dades/pad_mdbas_edat_2018.csv`, i ho registra al manifest amb font, llicència i any.
- **Pipeline:** nou `pipeline/build_proximity.py`, cridat des de `build.py` després de `build_green.py`. Amb DuckDB spatial (EPSG:25831) intersecta cada fragment amb els polígons oficials de barris, reparteix la població de la illa per grup d'edat segons l'àrea del fragment respecte d'`areaFinal` i l'àrea d'intersecció amb cada barri, agrupa `A` i `AE` en tres franges de temps i creua el resultat amb el padró 2018 per edat. Els districtes i la ciutat es calculen sumant barris.
- **Validació:** 73 barris i 10 districtes, codis coincidents amb `territory_metrics.json`, suma de barris = districtes = ciutat, població total 2018 = 1.606.881, cap percentatge fora de 0–100 i cap recompte superior a la població. Dues combinacions de 75+ (la Barceloneta i Navas) tenen població de blocs del dataset superior a la del padró 2018; el recompte s'ha escalat a la població oficial (factor 0,9592 i 0,9809) i l'ajust es documenta a `population_adjustments` i a `quality_report.json`. `validation_ok: true`.
- **Sortida:** `public/data/proximity_metrics.json` (73 barris, 10 districtes i ciutat; 6 grups d'edat i «totes les edats»; recomptes i percentatges de 5–10, 10–15, >15 min i total >5 min) i bloc `proximity_metrics` a `quality_report.json`.
- **Resultats 2018:** 28.897 persones de 75 anys o més (17,5 %) i 11.277 infants de 0 a 4 anys (16,7 %) viuen a més de 15 minuts a peu d'un espai verd públic; per a totes les edats són 50.121 persones (3,1 %) en >15 min i 559.788 (34,8 %) a més de 5 min. El Camp de l'Arpa del Clot lidera el dèficit alt de 75+ (88,1 %, 3.576 persones); 23 barris no hi tenen població 75+ en >15 min segons el model.
- **Web:** nova pàgina `/proximitat/` enllaçada al menú, al sitemap i des de `/ombra/`: resum de ciutat, mapa coroplètic de barris i districtes amb selector de grup d'edat i quatre mètriques, tooltip, llegenda per quantils, taula accessible i nota metodològica. Script `src/scripts/proximity-app.ts` i estils `src/styles/pages/proximitat.css`.
- **Documentació:** fonts, metodologia i limitacions a `/metodologia/`, atribució a `/credits/`, actualització del `README.md` i de `quality_report.json`.
- **Caveats:** és una foto de 2018; no es pot barrejar amb el verd públic de 2019 ni amb el padró 2026 de `/ombra/`. El temps és una modelització a peu (2 km/h per a 0–4 i 75+, 4 km/h per a la resta, amb pendents i mobilitat vertical), no l'ombra dels arbres ni la qualitat del verd. Un zero indica que el model no hi assigna població en aquell nivell de dèficit, no que l'accés sigui òptim.


## 52. Fase 0 de la idea 1 i «Sequera i arbrat» (idea 4) (2026-12-25)

> Secció afegida a la versió 1.39. Documenta el veredicte de la idea 1 del banc d'idees i implementa la idea 4 amb les sèries climàtiques de Barcelona i l'inventari d'arbrat.

### 52.1 Idea 1 (escocells buits): descartada a la Fase 0

- **Veredicte:** no viable amb les dades públiques actuals; no s'implementa cap mapa d'escocells buits.
- **Evidència local:** `eliminar posició` només apareix al viari i a zona fins al 2020_4T (viari 158 → 361 files; zona 43 → 60) i desapareix del tot el 2021_1T. La metadada oficial d'Open Data BCN ho confirma: des del 23/03/2021 «no es publiquen els arbres en estats que no aportaven cap valor». `sense planta` només existeix en un codi viari (`0303894AR`) durant 5 trimestres (2019_4T–2020_4T). `indeterminat arbre` és un arbre sense espècie identificada, no una posició buida.
- **Els codis no són posicions buides estables:** dels 731 codis viari amb alguna marca, 600 apareixen com a arbre real en algun trimestre (19 després del 2020_4T). `eliminar posició` és una marca transitòria de neteja de l'inventari.
- **Cerca de font alternativa:** la consulta al CKAN d'Open Data BCN (`escocell`, `alcorque`) només retorna el dataset `arbrat-viari`; no hi ha cap dataset de posicions buides d'escocells.
- La idea 1 queda tancada al banc d'idees i no es tornarà a proposar com a pendent.

### 52.2 Idea 4 (sequera i substitucions): implementada

- **Fonts:** `precipitacio-hist-bcn` (CSV long de 2.880 mesos, 1786–2025) i `temperatures-hist-bcn` (2.952 mesos, 1780–2025), del Servei Meteorològic de Catalunya (Meteo.cat) publicades a Open Data BCN amb llicència CC BY 4.0. `pipeline/fetch_reference.py` les descarrega a `dades/precipitacio_hist_bcn.csv` i `dades/temperatures_hist_bcn.csv` i les registra al manifest.
- **Pipeline:** nou `pipeline/build_drought.py` (cridat des de `build.py`), que agrega les sèries per trimestre i any, calcula normals 1991–2020 i anomalies de precipitació (mm i %) i temperatura (°C), i les creua amb `species_timeseries.json`.
- **Finestra:** base 2021_4T → final 2024_4T (cobreix els 12 trimestres de sequera 2022_1T–2024_4T i evita el salt de reclassificacions de palmàcies del 2025_1T). S'exclouen dels rànquings les 8 espècies amb trencament documentat dins de la finestra i les 28 entrades de possibles reclassificacions detectades automàticament (moviment oposat simultani d'una espècie del mateix gènere o nom català).
- **Resultats:** 2022–2024 a Barcelona: 1.291,4 mm de pluja (−30,7 % respecte de la normal 1991–2020), temperatura mitjana 17,76 °C (+1,85 °C) i 7 trimestres amb més de 20 % de dèficit de pluja. A l'inventari (2021_4T–2024_4T, tots els àmbits), el plàtan és l'espècie que més baixa (46.622 → 44.738, −1.884 exemplars, −4,0 %) i l'olivera la que més puja (1.826 → 2.598, +772, +42,3 %); els pollancres i les palmeres datileres també cauen molt, i la grevillea i el lledoner pugen.
- **Sortida:** `public/data/drought_metrics.json` (sèries anual i trimestral, normals, catàleg d'espècies i canvis per àmbit) i bloc `drought_metrics` a `quality_report.json` amb validació (sèries mensuals completes, normals 1991–2020, totals d'espècies reals + marcadors = totals d'àmbit).
- **Web:** nova pàgina `/sequera/` amb resum de ciutat, gràfics anuals 1780/1786–2025, gràfic trimestral d'anomalies 2018–2025, rànquing de perdedores i guanyadores per àmbit i criteri, llista de canvis no comparables, taules accessibles i nota metodològica. Enllaçada al menú i al sitemap; documentació a `/metodologia/`, `/credits/` i `README.md`.

---

## Encreuaments amb altres datasets (propostes, no compromeses)

> Secció afegida com a banc d'idees. **Cap d'aquests encreuaments no està compromès ni té data**; les dades que ja existeixen al web (per exemple `/ombra/` i `/proximitat/`) es tracten com a antecedent, no com a compromís d'executar la resta. Les verificacions d'aquesta secció s'han fet amb metadades oficials i consultes petites, sense descarregar datasets grossos.

### Principis

1. Cada encreuament ha de respondre una pregunta clara. Res d'afegir una capa perquè el dataset existeix.
2. Abans de comprometre cap idea, s'ha de verificar a la font oficial: existència, URL, llicència i atribució, format, data i freqüència d'actualització, unitat espacial (coordenada, carrer, secció censal, barri, districte) i clau d'encreuament amb les nostres dades.
3. Correlació no és causalitat. On només puguem mostrar exposició o coincidència territorial, el text de la web ho ha de dir així, sense vendre efectes que les dades no demostren.
4. Tot el que sigui estimació o inferència (copa estimada, substitucions, serveis ecosistèmics) va etiquetat com a tal a la interfície i explicat a `/metodologia/`, igual que fem amb les substitucions.
5. La web és estàtica i sense backend: cada encreuament ha de poder reduir-se a JSON/PMTiles petits generats pel pipeline. Si una font exigeix processar gigues a cada actualització trimestral, es marca com a cost alt.
6. El disseny continua sent l'últim i el farà el meu amic dissenyador: les idees es descriuen en wireframe, sense estils ni tipografia.

### Fase 0: verificació (abans de cap implementació)

| Idea | Pregunta que respon | Font i URL oficial | Llicència | Unitat espacial | Clau d'encreuament | Cobertura temporal | Mida/cost de processament | Risc metodològic principal | Veredicte |
|---|---|---|---|---|---|---|---|---|---|
| 1. Escocells buits | On falten arbres i des de quan? | Inventari propi (`arbrat-viari`, `arbrat-zona`, `arbrat-parcs`) i `pipeline/species_markers.json`; camps `codi`, `x_etrs89`, `y_etrs89`, `latitud`, `longitud` | CC BY 4.0 (Open Data BCN) | Coordenada (punt) i posició (`codi`); barri (2021+ o *spatial join*) | `codi` de posició i coordenada; `codi_barri` (2021+) o *spatial join* | Viari 2018_1T–2026_3T; zona 2018_2T–2026_3T; parcs 2021_1T–2026_3T | Baix: dades pròpies ja descarregades | «sense planta» i «eliminar posició» poden no ser escocells buits; cal confirmar-ne el significat i si el `codi` és estable | **Factible** amb reserva: pilot de recompte i mapa només després de validar significat i estabilitat del codi |
| 2. Copa i ombra real | Quanta ombra fa l'arbrat de cada barri/carrer i com canvia? | Inventari: alçada i dades d'escocell només fins a 2020_4T; sense amplada de copa ni diàmetre. ICGC LiDAR territorial 2021–2023 i històric 2008–2017: https://www.icgc.cat/ca/Geoinformacio-i-mapes/Dades-i-productes/Elevacions/Elevacions-territorial/Lidar-territorial ; ortofotos anuals 1945–2025: https://www.icgc.cat/ca/Geoinformacio-i-mapes/Dades-i-productes/Imatge/Ortofoto-territorial ; Sentinel-2 NDVI 10 m: https://dataspace.copernicus.eu/ | ICGC CC BY 4.0; Copernicus obert amb atribució | Píxel de 10 m (Sentinel-2); ràster o ortofoto (ICGC); núvol de punts LiDAR | Geometria: *spatial join* d'arbre/corona/parcel·la amb ràster o polígons de barri/carrer; sense clau tabular directa | Inventari 2018–2026; LiDAR 2021–2023 (històric 2008–2011 i 2016–2017); ortofotos 1945–2025; Sentinel-2 des de 2015 | Inventari baix; LiDAR/ortofoto alt (GB per Barcelona); Sentinel-2 mitjà | No hi ha camp de copa; el NDVI barreja gespa, arbustos i terrats verds; el LiDAR demana calibrar i validar; no és ombra mesurada | **Factible** amb cost alt: pilot en un districte abans de fer tota la ciutat, etiquetat com a estimació |
| 3. Calor i vulnerabilitat | Els barris amb menys copa/ombra són els que tenen més risc de calor, més gent gran o menys renda? | Open Data BCN `poblacio-vulnerable` (2018, 14 GPKG): https://opendata-ajuntament.barcelona.cat/data/ca/dataset/poblacio-vulnerable ; `factor-de-vulnerabilitat` (2015/2017): https://opendata-ajuntament.barcelona.cat/data/ca/dataset/factor-de-vulnerabilitat ; `deficit-proximitat-espai-verd` (2018, ja integrat); `pad_mdbas_edat-1` (2018, ja integrat); INE ADRH: https://www.ine.es/experimental/atlas/experimental_atlas.htm | Open Data BCN CC BY 4.0; INE segons avís legal (datos.gob.es indica CC BY 4.0) | Fragments d'illes/àrees (Open Data BCN); secció censal (INE) | Barri (codi oficial) per *spatial join* o agregació; secció censal només amb crosswalk validat | Factor 2015 i 2017; població vulnerable 2018; padró/proximitat 2018; INE 2015–2024 | GPKG d'1–10 MB; taules INE per secció de descàrrega mitjana; cost mitjà | Fal·làcia ecològica: parlem de barris, no de persones; calor, copa i renda són indicadors diferents i poden tenir anys de referència diferents | **Factible**: coroplètic/taula de barris amb caveats; agregació a barri de l'INE pendent de validar el crosswalk |
| 4. Sequera i substitucions | Quines espècies i àmbits van perdre més exemplars durant la sequera 2022–2024? | `replacements.json`, `replacement_cases.json` i sèries per espècie ja generades; Open Data BCN `precipitacio-hist-bcn` (des de 1786): https://opendata-ajuntament.barcelona.cat/data/ca/dataset/precipitacio-hist-bcn ; `temperatures-hist-bcn` (des de 1780): https://opendata-ajuntament.barcelona.cat/data/ca/dataset/temperatures-hist-bcn ; XEMA `mesures-estacions-meteorologiques` (2020–2026): https://opendata-ajuntament.barcelona.cat/data/ca/dataset/mesures-estacions-meteorologiques ; calendari oficial de restriccions per sequera (declaracions de l'ACA): https://aca.gencat.cat/ca/laigua/portal-sequera/estat-actual/declaracions-sequera/ | Open Data BCN CC BY 4.0; Meteocat/ACA: consultar condicions d'ús i citar la resolució | Municipi (sèries històriques); estació XEMA; unitat d'explotació ACA | Any/trimestre i barri/estació (`CODI_ESTACIO`); resolució ACA per unitat | Pluja/temperatura municipal des de 1786/1780; XEMA 2020–2026; resolucions ACA mensuals | CSV petits (20–600 KB); 15 recursos anuals XEMA; cost baix | L'inventari registra estat per trimestre, no mort ni causa: no es pot dir «la sequera va matar X arbres»; només coincidència temporal per espècie i àmbit | **Factible** amb cautela: gràfic de coincidència temporal, sense causalitat |
| 5. Aire, soroll i trànsit | Quines espècies viuen als carrers més contaminats i sorollosos, i quanta població viu exposada amb poc verd a prop? | Open Data BCN `mapes-immissio-qualitat-aire` (2024 i sèrie; 63 recursos GPKG/CSV; `TRAM`, NO2/PM10/PM2,5): https://opendata-ajuntament.barcelona.cat/data/ca/dataset/mapes-immissio-qualitat-aire ; `contaminacio-atmosferica` (2017): https://opendata-ajuntament.barcelona.cat/data/ca/dataset/contaminacio-atmosferica ; `risc-contaminacio-acustica` (2017): https://opendata-ajuntament.barcelona.cat/data/ca/dataset/risc-contaminacio-acustica ; `poblacio-exposada-mapa-estrategic-soroll` (barri, 2017/2022): https://opendata-ajuntament.barcelona.cat/data/ca/dataset/poblacio-exposada-mapa-estrategic-soroll ; `aforaments-descriptiu` i `aforaments-detall` (2017–2025, `Valor_IMD`): https://opendata-ajuntament.barcelona.cat/data/ca/dataset/aforaments-descriptiu i https://opendata-ajuntament.barcelona.cat/data/ca/dataset/aforaments-detall ; `xarxasoroll-equipsmonitor-instal`: https://opendata-ajuntament.barcelona.cat/data/ca/dataset/xarxasoroll-equipsmonitor-instal ; `xarxasoroll-equipsmonitor-dades` (ZIP mensuals 50–350 MB): https://opendata-ajuntament.barcelona.cat/data/ca/dataset/xarxasoroll-equipsmonitor-dades | Open Data BCN CC BY 4.0 | Tram de carrer (aire); fragment/àrea (contaminació i acústica); barri (població exposada); equip d'aforament | `TRAM` o *spatial join*; codi de barri; `Id_aforament`; coordenada | Aire 2023–2024 (sèrie anterior per verificar); estudis 2017; població soroll 2017 i 2022; aforaments 2017–2025; xarxa soroll 2025–2026 | Aire 2,5–3,2 MB per capa; població soroll 12 KB–1,7 MB; aforaments detall 1,4–1,9 MB/any; xarxa soroll 50–350 MB/mes (cost alt, no ingesta completa) | No demostra que els arbres redueixin contaminació: exposició vs efecte; dates i geometries de tram diferents; l'aforament és IMD mitjà, no trànsit en temps real | **Factible** (exposició) amb barri/tram; descartar la ingesta minut a minut de la xarxa de soroll; prohibit redactar-ho com a efecte |
| 6. Ombres on importa | Quanta verd i quina copa hi ha a 300 m d'escoles, CAP, residències de gent gran i refugis climàtics? | Open Data BCN `equipament-educacio`, `serveissocials-residenciesgentgran`, `serveissocials-centresdiagentgran`, `equipament-serveis-socials`, `xarxa-refugis-climatics` i `fonts` (CSV/JSON Nasia; coordenades i noms de barri/districte): https://opendata-ajuntament.barcelona.cat/data/ca/dataset/equipament-educacio ; https://opendata-ajuntament.barcelona.cat/data/ca/dataset/serveissocials-residenciesgentgran ; https://opendata-ajuntament.barcelona.cat/data/ca/dataset/xarxa-refugis-climatics ; https://opendata-ajuntament.barcelona.cat/data/ca/dataset/fonts | Open Data BCN CC BY 4.0; centres de la Generalitat pendents de verificar | Punt (equipament o font) amb coordenades; barri/districte | Coordenada (lat/lon o EPSG:25831); camp de barri Nasia o *spatial join*; buffer de radi | Equipaments Nasia creats el 2021 i modificats el 2023; refugis 2025; fonts 2019–2026 | CSV 0,2–2,5 MB; JSON grans (fins 68 MB) evitables; cost baix/mitjà | La distància en línia recta no és caminant: cal dir «radi»; possibles errors de geocodificació o canvis d'ubicació | **Factible**: capa de punts i buffer amb llenguatge de radi, no de distància a peu |
| 7. Biodiversitat | Els parcs amb arbrat més divers i autòcton tenen més observacions d'ocells o altra fauna? | GBIF API https://api.gbif.org/v1/occurrence/search ; iNaturalist API https://api.inaturalist.org/v1/observations ; ICO/SOCC https://socc.cat/socc (informes, sense microdades obertes verificades) | GBIF: CC0/CC BY/CC BY-NC segons el registre; iNaturalist: CC0/CC BY/CC BY-NC (per defecte CC BY-NC); ICO pendent | Coordenada d'observació | Spatial join a barri, parc o radi; taxonomia a harmonitzar | GBIF/iNaturalist contínues; SOCC censos anuals en itineraris de 3 km | Consultes GBIF/iNaturalist per àrea i pàgines; Barcelona és abastable però cal filtrar; ICO no verificat | Biaix d'observador (més naturalistes on més registres); esforç desigual; llicències NC poden limitar la reutilització; no demostra causalitat | **Dubtós**: pilot amb GBIF/iNaturalist i avís de biaix; ICO pendent de contacte i llicència |
| 8. Història urbana | Cada època d'urbanització va plantar les seves espècies? | ICGC ortofotos històriques 1945–2025: https://www.icgc.cat/ca/Geoinformacio-i-mapes/Dades-i-productes/Imatge/Ortofoto-territorial ; Cadastre INSPIRE d'edificis (`dateOfConstruction`, ATOM/WFS, actualització ~6 mesos): https://www.catastro.hacienda.gob.es/webinspire/ ; `data_plantacio` de l'inventari (cobertura baixa: 13,8 % el 2018 i 21,8 % el 2026) | ICGC CC BY 4.0; Cadastre: condicions SEC/llicència INSPIRE (datos.gob.es indica CC BY 4.0; cal confirmar transformació i atribució); inventari CC BY 4.0 | Ràster/ortofoto; parcel·la o edifici cadastral; arbre amb data de plantació | Referència cadastral/coordenada i *spatial join*; `codi` d'arbre i `data_plantacio` | Ortofotos 1945–2025; Cadastre ~6 mesos; plantació 2018–2026 amb molts buits | Ortofotos molt alt (fitxers per any); Cadastre mitjà/alt per Barcelona; inventari baix | La data de plantació és molt incompleta i no equival a la data de construcció; l'ortofoto no diu l'espècie; és una peça divulgativa, no una sèrie estadística | **Factible** com a peça divulgativa amb cost alt; no vendre com a anàlisi estadística |
| 9. Comparar amb altres ciutats | Quanta verd i quanta copa té Barcelona comparada amb ciutats semblants mesurada exactament igual? | Copernicus Tree Cover Density 10 m anual 2018–present: https://land.copernicus.eu/en/products/high-resolution-layer-forests-and-tree-cover/tree-cover-density-2018-present-raster-10-m-europe-yearly ; Urban Atlas 2018 FUA: https://land.copernicus.eu/en/products/urban-atlas ; Eurostat regions-and-cities: https://ec.europa.eu/eurostat/web/regions-and-cities | Copernicus obert amb atribució (informar font i modificacions); Eurostat CC BY 4.0 (verificar avís) | Ràster de 10 m; polígons FUA; municipi o àrea urbana funcional | Agregació per límit municipal, sòl urbà o FUA; població del mateix any | TCD 2018–present anual; Urban Atlas 2018 (canvi 2012–2018); població a alinear amb el mateix any | Tiles TCD de 100×100 km i Urban Atlas per 8–12 ciutats: cost alt d'ingesta una vegada, després JSON petits | Definicions de verd total/públic/copa; límits municipals amb Collserola/Montjuïc vs altres; anys de referència; 10 m perd arbres de carrer; verd privat inaccessible | **Factible** amb cost alt i fase 0 específica: 8–12 ciutats, dos àmbits i quatre mètriques; res de rànquing amb medalles |

### 1. Escocells buits (gairebé gratis, dades pròpies)

- **Pregunta:** on falten arbres i des de quan?
- **Font:** els marcadors que ja tenim a l'inventari («sense planta», «eliminar posició» i similars) a `species_timeseries.json` i als inventaris originals. Verificació local: tots els esquemes tenen `codi` i coordenades; el viari 2018_1T conté 158 files «eliminar posició» i 10 «indeterminat arbre», mentre que el 2026_3T del viari no en té cap i el de zona en té 1 «indeterminat arbre»; els noms catalans/científics dels camps varien segons l'esquema.
- **Feina prèvia:** comprovar primer què signifiquen exactament aquests marcadors a la documentació de l'Ajuntament i si tenen coordenades i codi de posició estables entre trimestres. Si el codi de posició és estable, es pot calcular quant de temps porta buida cada posició.
- **Sortida possible:** mapa de posicions sense arbre per carrer/barri i recompte per barri.
- **Risc:** que «sense planta» no sigui un escocell buit sinó una altra cosa. No ho publiquis com a escocell buit fins a confirmar-ho a la font.

### 2. Copa i ombra real, no només recompte

- **Pregunta:** quanta ombra fa l'arbrat de cada barri/carrer, i com canvia? Un plàtan i una palmera no són equivalents.
- **Verificació local:** l'inventari antic (2018_1T–2020_4T) porta `ALCADA` (alçada), `AMPLADA_VORERA`, `COBERTURA_ESCOCELL`, `MIDA_ESCOCELL` i `VORA_ESCOCELL`; a partir de 2021_1T aquests camps desapareixen i no hi ha cap camp d'amplada de copa, diàmetre o superfície de copa a cap dels tres esquemes. Per tant, la primera estimació barata no surt de l'inventari actual.
- **Fonts externes verificades:** ICGC LiDAR territorial 2021–2023 (mínim 8 punts/m², fulls d'1×1 km en LAZ; cobertures històriques 2008–2011 i 2016–2017 amb 0,5 punts/m²; CC BY 4.0) i ortofotos territorials anuals 1945–2025 (GeoPackage/ECW/WMS; CC BY 4.0); Sentinel-2 NDVI a 10 m (Copernicus Data Space, obert amb atribució).
- **Sortida possible:** cobertura de copa estimada per barri/districte, al costat dels arbres per 1.000 habitants que ja tenim.
- **Risc:** NDVI mesura verdor, no només arbres (gespa, arbustos, terrats verds). Etiqueta-ho com a estimació i no ho presentis com a ombra mesurada. Proposa un pilot en un districte abans de fer tota la ciutat; el processament de LiDAR/ortofoto per a tota Barcelona és cost alt.

### 3. Calor i vulnerabilitat

- **Pregunta:** els barris amb menys copa/ombra són els que tenen més risc de calor, més gent gran o menys renda?
- **Fonts verificades a Open Data BCN:** `poblacio-vulnerable` (2018, 14 GPKG d'1–5 MB, camps `d_00a04`…`d_75plus`, `d_vul75`; CC BY 4.0; metadades verificades, unitat/camps exactes pendents de mostra), `factor-de-vulnerabilitat` (2015 i 2017, GPKG, camps `rec_cp1`, `vulntot_on`, `pob75on`; CC BY 4.0), `deficit-proximitat-espai-verd` (2018, ja integrat a `/proximitat/`) i `pad_mdbas_edat-1` (2018, ja integrat). De fora: Atles de Distribució de Renda de les Llars de l'INE (sèrie 2015–2024, secció censal; https://www.ine.es/experimental/atlas/experimental_atlas.htm; llicència a confirmar entre l'avís legal INE i CC BY 4.0).
- **Clau d'encreuament:** barri (i secció censal només si l'agregació a barri és neta i el crosswalk entre seccions INE i barris BCN està validat).
- **Sortida possible:** coroplètic combinat o taula de barris ordenable per copa per habitant, vulnerabilitat a la calor i renda.
- **Risc:** fal·làcia ecològica. Parlem de barris, no de persones. El text ho ha de deixar clar.

### 4. Sequera i substitucions

- **Pregunta:** quines espècies i àmbits van perdre més exemplars durant la sequera 2022–2024?
- **Fonts verificades:** les nostres substitucions inferides i sèries per espècie (`replacements.json`, `replacement_cases.json`); Open Data BCN `precipitacio-hist-bcn` (acumulat mensual des de 1786, CSV de 17–58 KB) i `temperatures-hist-bcn` (mitjana mensual des de 1780, CSV de 15–59 KB), tots dos CC BY 4.0; `mesures-estacions-meteorologiques` i `metadades-estacions-meteorologiques` (XEMA, recursos anuals 2020–2026, codi d'estació, barri, coordenades, acrònim i valor; CC BY 4.0); el calendari oficial de restriccions per sequera (declaracions de l'ACA, resolucions mensuals per unitat d'explotació, pàgina oficial verificada; sense dataset obert ni llicència explícita verificada, cal citar la resolució).
- **Risc:** l'inventari registra estat en un trimestre, no mort ni causa. Cap afirmació del tipus «la sequera va matar X arbres»; com a molt, coincidència temporal per espècie i àmbit, amb la nota metodològica corresponent.

### 5. Aire, soroll i trànsit (exposició, no efecte)

- **Pregunta:** quines espècies viuen als carrers més contaminats i sorollosos, i quanta població viu exposada amb poc verd a prop?
- **Fonts verificades a Open Data BCN (CC BY 4.0):** `mapes-immissio-qualitat-aire` (63 recursos; 2024 i anys anteriors; GPKG/CSV; camps `TRAM`, `Rang`, `GEOM_WKT`; NO2, PM10 i PM2,5; 2,5–3,2 MB per capa; tram de carrer), `contaminacio-atmosferica` (2017, 6 GPKG per grups d'edat, `nrisc`), `risc-contaminacio-acustica` (2017, dia i nit, GPKG), `poblacio-exposada-mapa-estrategic-soroll` (2017 i 2022, CSV per ciutat/districte/barri amb codi de barri, rang, font de soroll i període horari), `facanes-mapa-estrategic-soroll` (2017, GPKG de 174 MB per façana, referència cadastral), `xarxasoroll-equipsmonitor-instal` (CSV de 112 KB amb `Id_Instal`, codi de barri i coordenades), `xarxasoroll-equipsmonitor-dades` (49 ZIP mensuals de 50–350 MB amb dades minut a minut: cost alt, no ingesta completa), `aforaments-descriptiu` (2017–2025, CSV de 65–117 KB, `Id_aforament`, tipus bici/trànsit, barri i coordenades) i `aforaments-detall` (2017–2025, CSV de 1,0–1,9 MB, `Id_aforament`, mes, tipus de dia i `Valor_IMD`).
- **Fonts addicionals a verificar:** cap altra font de qualitat de l'aire o trànsit municipal estable no ha aparegut a les cerques; la xarxa de monitoratge del soroll té dades minut a minut, però el resum per barri de població exposada ja és prou net per començar.
- **Risc:** no podem demostrar que els arbres redueixin la contaminació d'un carrer amb aquestes dades. Prohibit redactar-ho com si ho demostressin. L'exposició és territorial i les dates de cada capa poden no coincidir.

### 6. Ombres on importa: equipaments sensibles

- **Pregunta:** quant verd i quina copa hi ha a 300 m d'escoles, CAP, residències de gent gran i refugis climàtics?
- **Fonts verificades a Open Data BCN (CC BY 4.0):** `equipament-educacio`, `serveissocials-residenciesgentgran`, `serveissocials-centresdiagentgran`, `equipament-serveis-socials`, `xarxa-refugis-climatics` i `fonts`. Els CSV Nasia tenen coordenades EPSG:25831 i WGS84, adreça, barri i districte; les fonts (2026, 281 KB) porten `CODI`, `CARRER`, `CODI_BARRI`, `X_ETRS89`, `Y_ETRS89`, `LATITUD` i `LONGITUD`. Els JSON Nasia són molt més grans (fins a 68 MB) i es poden evitar.
- **Pendent de verificar:** centres sanitaris o educatius de la Generalitat si es volen afegir als municipals; caldria confirmar font, llicència i coordenades.
- **Risc:** distància en línia recta no és distància caminant. Si es fa amb radi, es diu que és radi.

### 7. Biodiversitat (fora de l'Ajuntament)

- **Pregunta:** els parcs amb arbrat més divers i autòcton tenen més observacions d'ocells o altra fauna?
- **Fonts verificades:** GBIF (API d'ocurrències operativa; llicències per registre CC0, CC BY o CC BY-NC segons el publicador; cal atribuir el publicador i complir la llicència de cada registre), iNaturalist (API operativa; llicències CC0, CC BY o CC BY-NC, amb CC BY-NC per defecte en molts registres), ICO/SOCC (web i informes anuals verificats; censos en itineraris de 3 km, però no s'ha verificat cap microdata oberta ni llicència de reutilització: cal contacte).
- **Risc:** biaix d'observador (on hi ha més naturalistes, hi ha més registres). Si entra, entra amb aquest avís visible, amb esforç de mostreig explícit i sense causalitat.

### 8. Història urbana

- **Pregunta:** cada època d'urbanització va plantar les seves espècies?
- **Fonts verificades:** ortofotos històriques de l'ICGC (1945–2025, GeoPackage/ECW/WMS, CC BY 4.0), any de construcció dels edificis del Cadastre (conjunt INSPIRE d'edificis amb `dateOfConstruction`, ATOM/WFS, actualització estimada de 6 mesos; condicions SEC/llicència INSPIRE a confirmar) i `data_plantacio` de l'inventari (cobertura baixa: 13,8 % el 2018 i 21,8 % el 2026).
- **Risc:** amb aquella cobertura de data de plantació, això és una peça divulgativa, no una sèrie estadística. L'ortofoto no identifica espècies i el Cadastre dona any de construcció, no d'urbanització del verd.

### 9. Comparar el verd de Barcelona amb altres ciutats

- **Pregunta:** quant verd i quanta copa té Barcelona comparada amb ciutats semblants, mesurat exactament igual per a totes?
- **Regla d'or:** **mateixa font i mateix mètode per a totes les ciutats**. Prohibit comparar inventaris municipals entre ciutats com si fossin equivalents: cada ajuntament compta coses diferents (només viari, parcs, jardins privats, boscos dins del terme) i el rànquing resultant compararia definicions, no verd.
- **Fonts verificades:** Copernicus Tree Cover Density 2018–present (ràster de 10 m, anual, 100×100 km, percentatge de projecció vertical de copes per píxel; obert amb atribució); Urban Atlas 2018 de l'EEA/Copernicus (788 FUA, canvi 2012–2018, Street Tree Layer; obert amb atribució); població Eurostat regions-and-cities (cal alinear any i confirmar llicència/avís). **Pendent de verificar:** disponibilitat de TCD i Urban Atlas del mateix any per a cada ciutat candidata, i població comparable a Eurostat/Urban Audit o instituts nacionals. Ciutats candidates a confirmar: València, Madrid, Sevilla, Palma, Lisboa, Marsella, Gènova, Nàpols, Atenes, Milà i Lió; millor 8–12 que 40. Res de comparar amb Oslo o ciutats nòrdiques com si el clima no comptés; si hi surten, com a context separat.
- **Àmbits:** cal definir i publicar com a mínim dos àmbits: terme municipal i sòl urbà/construït excloent grans masses forestals i aigua (o àrea urbana funcional si Urban Atlas la dona neta per a totes). Cada xifra ha de dir sobre quin àmbit està calculada; Barcelona té Collserola i Montjuïc dins del terme i Madrid té la Casa de Campo, mentre altres ciutats no tenen bosc municipal.
- **Mètriques (màxim quatre):** % de copa sobre sòl urbà; m² de copa per habitant; % de verd públic (i/o m² de verd públic per habitant); canvi de copa 2018–últim any disponible amb la mateixa sèrie Copernicus. Si es pot calcular net, població a menys de 300 m d'un espai verd públic com a cinquena mètrica d'accés.
- **Presentació:** gràfic de dispersió contra densitat de població (i, si és net, precipitació mitjana com a context climàtic), no una lliga amb medalles. La densitat explica part del resultat i s'ha de veure.
- **Fase 2 opcional, només si surt neta:** comparar espècies entre ciutats que publiquin inventari arbre a arbre (diversitat, espècie dominant, % d'autòctones). Harmonitzar taxonomia entre ajuntaments és car; ja tenim duplicats de noms dins del nostre propi inventari. No comprometre-ho a la fase 0.
- **Riscos:** definicions de verd total vs públic vs copa; límits municipals no equivalents; anys de referència diferents entre font de copa i població; resolució de 10 m que pot perdre arbres de carrer estrets o copes petites; verd privat comptat al verd total però no accessible.
- **Verificació fase 0 específica:** confirmar per a cada ciutat candidata que hi ha dades Urban Atlas i TCD del mateix any, com es descarreguen (tiles, mida), llicència Copernicus/EEA i atribució exacta, i si el pipeline pot processar 8–12 ciutats una vegada i deixar JSON petits, sense convertir l'actualització trimestral de Barcelona en un processament europeu.

### Idees desaconsellades com a titular

- **CO2 absorbit / serveis ecosistèmics amb factors tipus i-Tree (descartat com a titular):** és un model amb incertesa enorme. Només si va etiquetat com a estimació grollera amb rang, mai com a xifra mesurada.
- **Verd contra preu del lloguer (descartat sense disseny d'anàlisi):** correlacions precioses i conclusions falses si no es controlen renda i centralitat. No fer-ho sense un disseny d'anàlisi seriós, que ara no toca.

### Fonts no verificades o verificació parcial

- `poblacio-vulnerable`: metadades, llicència i noms/any dels 14 GPKG verificats; unitat espacial i camps exactes pendents d'inspecció d'una mostra (no descarregada).
- `factor-de-vulnerabilitat`: només 2015 i 2017, no 2018; camps verificats a les metadades.
- INE ADRH: pàgina i sèrie verificades; llicència i crosswalk secció censal–barri pendents de confirmar.
- Cadastre INSPIRE: servei i camp `dateOfConstruction` verificats; condicions de transformació i atribució de la llicència SEC pendents de confirmar.
- ICO/SOCC: web i metodologia verificades; no s'ha verificat cap conjunt de microdades obert ni llicència.
- Comparació de ciutats: TCD, Urban Atlas i Eurostat verificats com a fonts; disponibilitat ciutat per ciutat i any comú pendents de verificar.
- Equipaments de la Generalitat (salut/educació): no verificats; els municipals Nasia sí.
- Meteocat fora d'Open Data BCN: no verificat; les sèries XEMA municipals de Open Data BCN sí.
- Xarxa de soroll minut a minut: metadades verificades, però no s'ha descarregat cap ZIP mensual (50–350 MB).

---

## 53. Publicació de «Sequera i arbrat» (2026-12-25)

> Secció afegida a la versió 1.40. Registra el commit i el desplegament de la idea 4.

- **Commit:** `3f983bc` — «Afegeix la pàgina de sequera i arbrat (Fase 6)», pujat a la branca `main` de `papersvells/arbrat-barcelona`.
- **Publicació:** `npm run deploy` ha regenerat el lloc amb `BASE_PATH=/arbrat-barcelona/` i l’ha pujat a la branca `gh-pages`.
- **Comprovació en línia:** `https://papersvells.github.io/arbrat-barcelona/sequera/` i `https://papersvells.github.io/arbrat-barcelona/data/drought_metrics.json` retornen HTTP 200.
- **Estat:** pàgina `/sequera/` publicada i operativa; validacions de pipeline i build correctes (`all_valid: true`, `drought_metrics.validation_ok: true`).

---

## 54. Retallada de dades no usades al frontend (2026-12-25)

> Secció afegida a la versió 1.41. Optimitza el pes dels JSON i dels PMTiles retirant camps que la interfície ja no mostra i carregant les fitxes d’arbres notables sota demanda.

- **`castella` fora del web:** `pipeline/build.py` deixa d’exportar el camp `castella` a `species_timeseries.json` (el castellà es va retirar de la interfície a la secció 26) i `pipeline/build_tiles.py` deixa de posar-lo a les propietats de les tessel·les. El camp continua existint als CSV d’origen i al tractament intern del pipeline. `species_timeseries.json` passa de 366.378 a 348.909 bytes (−17,5 KB; −4,3 KB gzip); PMTiles baixa de 14,74 a 14,45 MB.
- **Arbres notables en dos nivells:** `pipeline/build_notables.py` continua escrivint `notable_trees.json` complet com a fitxer mestre i ara genera també `notable_trees_index.json` (116,9 KB; 287 registres amb les dades de targeta, cerca, filtres i mapa) i `notable_trees/<id>.json` (287 fitxes individuals, ~1,1 KB de mitjana). `/arbres-notables/` carrega l’índex en entrar i demana la fitxa completa només en obrir-ne una de concreta, amb cache en memòria i suport per a enllaços `#id` i clics al mapa.
- **Documentació i validació:** `README.md` descriu les noves sortides; `quality_report.json` continua vàlid (`all_valid: true`, 660 espècies) i `build_tiles.py` valida els 222.272 arbres contra `scope_timeseries.json`.

---

## 55. Publicació de la retallada de dades (2026-12-25)

> Secció afegida a la versió 1.42. Registra el commit, el desplegament i la comprovació en línia dels canvis de la secció 54.

- **Commit:** `56ff363` — «Retalla dades no usades i carga les fitxes notables sota demanda», pujat a `main`.
- **Publicació:** `npm run deploy` ha actualitzat la branca `gh-pages` (`f7bee79`).
- **Comprovació en línia:** `/arbres-notables/` (200), `data/notable_trees_index.json` (200, 116.924 bytes), `data/notable_trees/muni-99400455084.json` (200) i `data/species_timeseries.json` (200, 348.909 bytes, sense cap `castella`); el PMTiles publicat ja és el nou de 14,45 MB.
- **Estat:** les dades publicades incorporen la retallada de `castella` i la càrrega sota demanda de les fitxes d’arbres notables. Les optimitzacions següents proposades (Lighthouse/`og:image`, PMTiles amb `maxzoom` 14, JS inicial de la portada) continuen pendents i no compromeses.

---

## 56. «Aire, soroll i trànsit» (idea 5) (2026-12-25)

> Secció afegida a la versió 1.43. Implementa la idea 5 del banc d'idees (exposició, no efecte) amb els mapes d'immissió de l'aire de 2024, la població exposada al soroll de 2022 i els aforaments de trànsit de 2025.

### 56.1 Fonts i ingesta

- **Aire:** `mapes-immissio-qualitat-aire` (Open Data BCN, CC BY 4.0), tres GeoPackages de 2024 per tram de carrer (`NO2`, `PM10` i `PM2-5`), amb el camp `Rang` d'interval de concentració. Incorporats a `pipeline/fetch_reference.py` com a `aire_tramer_no2_2024.gpkg`, `aire_tramer_pm10_2024.gpkg` i `aire_tramer_pm25_2024.gpkg`.
- **Soroll:** `poblacio-exposada-mapa-estrategic-soroll` (2022, CC BY 4.0), CSV oficials de barris, districtes i ciutat (percentatge de població per font, període horari i interval de dB(A)). Incorporats com a `soroll_poblacio_*_2022.csv`.
- **Trànsit:** `aforaments-descriptiu` i `aforaments-detall` (2025, CC BY 4.0), captures `aforaments_descripcio_2025.csv` i `aforaments_detall_2025.csv`; s'hi inclouen els aparells de trànsit i rondes (407 + 62) i s'exclouen els de bicicletes.
- **Població:** `pad_mdbas` 2022 (`pad_mdbas_2022.csv`, referència 2022-01-01, 1.639.981 habitants) com a denominador de la població exposada al soroll de 2022.

### 56.2 Pipeline

- Nou `pipeline/build_air_noise.py`, cridat des de `build.py` després de `build_drought.py`. Genera `public/data/air_noise_metrics.json` (93,9 KiB) i un bloc `air_noise_metrics` a `quality_report.json`.
- **Aire:** els trams es retallen amb els polígons oficials de barris (EPSG:25831) i es pondera per longitud. El valor representatiu de cada interval és el punt mitjà, o el límit inferior si l'interval és obert per dalt. Es calculen mitjana estimada i percentatge de longitud de tram per sobre de 40 µg/m³ (NO₂ i PM10) o 25 µg/m³ (PM2,5), per barri, districte i ciutat. Cobertura dels trams dins dels barris: 99,6 %.
- **Soroll:** percentatge oficial de població exposada a intervals amb límit inferior igual o superior a 65 dB(A) de dia/Lden i 55 dB(A) de nit, per a trànsit viari i per al conjunt de fonts. Es comparen els valors oficials de districte i ciutat amb l'agregació ponderada per població dels barris (diferència ≤ 0,5 punts percentuals) i es calcula la població exposada amb el padró 2022.
- **Trànsit:** IMD laborable mitjà dels dotze mesos de 2025 per aparell i mitjana/màxim per barri, districte i ciutat. Els barris sense aforament queden buits (`null`), no com a zero; els 62 aforaments de rondes sense barri o districte assignat només compten al total de ciutat.
- **Espècies:** 123 espècies amb 100 exemplars o més a 2026_3T; cada espècie es pondera pels exemplars de cada barri (tots els àmbits) i la mètrica del barri. És una exposició territorial aproximada, no una assignació de cada arbre al tram de carrer.
- **Validació:** `validation_ok: true`; 73 barris, 10 districtes, codis coincidents amb `territory_metrics.json`, sumes de població 2022 i 2026, cobertura d'aire, rangs de percentatges i comparació d'agregats de soroll.

### 56.3 Resultats (2024/2022/2025)

- **Aire 2024 (mitjana estimada per longitud de tram):** NO₂ 24,03 µg/m³ (2,8 % de la longitud de tram per sobre de 40 µg/m³), PM10 21,89 µg/m³ (0,09 % > 40) i PM2,5 13,50 µg/m³ (0,08 % > 25). El barri amb el NO₂ més alt és la Trinitat Vella (38,63 µg/m³); el més baix, Vallvidrera, el Tibidabo i les Planes (15,03).
- **Soroll 2022 (trànsit viari):** el 16,33 % de la població (267.809 persones) vivia exposada a ≥ 65 dB(A) de dia i el 23,28 % (381.788) a ≥ 55 dB(A) de nit; amb totes les fonts, 17,21 % de dia i 26,67 % de nit. El barri amb més exposició de dia i de nit és l'Antiga Esquerra de l'Eixample (41,72 % i 48,39 %).
- **Trànsit 2025:** 469 aparells amb dada (407 de trànsit i 62 de rondes); 54 barris tenen algun aforament. IMD laborable mitjà de ciutat: 19.371 vehicles/dia; màxim de 87.588. El barri amb IMD mitjà més alt és la Bordeta (36.823 vehicles/dia).
- **Espècies amb ≥ 100 exemplars:** la mitjana ponderada de NO₂ més alta correspon a `Cupressus sempervirens 'Stricta'` (32,24 µg/m³, 759 exemplars), seguida del Magraner (27,86), el Til·ler d'Armènia (27,40), el Braquiquíton blanc (27,10) i el Tamariu (26,73). Són diferències territorials de barri, no efectes dels arbres.

### 56.4 Web i documentació

- Nova pàgina `src/pages/aire.astro`, script `src/scripts/air-noise-app.ts` i estils `src/styles/pages/aire.css`, enllaçada al menú (`SiteHeader.astro`) i al `sitemap.xml`.
- **Contingut:** resum de ciutat, mapa coroplètic MapLibre per barris o districtes amb sis mètriques (NO₂, PM10, PM2,5, soroll de trànsit de dia i de nit, IMD), llegenda per quantils amb blanc per a «sense dada», tooltip, taula accessible ordenada per la mètrica activa, rànquing i taula de les 123 espècies per exposició territorial i nota metodològica.
- **Documentació:** secció «Aire, soroll i trànsit» a `/metodologia/`, fonts a `/credits/` i `LLICENCIES-DADES.md`, actualització del `README.md` i de `/que-es/`.
- **Validació:** `pipeline/build.py` complet (`all_valid: true`, `air_noise_metrics.validation_ok: true`), `npm run check` sense errors i `npm run build` amb 674 pàgines.
- **Caveats:** els anys de referència són diferents (aire 2024, soroll 2022, trànsit 2025, arbrat 2026_3T); no es presenten com a sèrie temporal comuna ni com a efecte de l'arbrat. Es descarten l'ús de `contaminacio-atmosferica` i `risc-contaminacio-acustica` (2017) perquè són capes d'àrea sense recompte directe de població i el dataset de soroll de 2022 ja dona percentatges oficials; no s'ingereix la xarxa de soroll minut a minut. Les espècies es ponderen per barri, no per tram de carrer.

---

## 57. Publicació de «Aire, soroll i trànsit» (2026-12-25)

> Secció afegida a la versió 1.44. Registra el commit, el desplegament i la comprovació en línia de la idea 5.

- **Commit:** `147a737` — «Afegeix la pàgina d'aire, soroll i trànsit (Fase 6)», pujat a la branca `main` de `papersvells/arbrat-barcelona`.
- **Publicació:** `npm run deploy` ha regenerat el lloc amb `BASE_PATH=/arbrat-barcelona/` i l'ha pujat a la branca `gh-pages` (`4cdd9b7`).
- **Comprovació en línia:** `https://papersvells.github.io/arbrat-barcelona/aire/` i `https://papersvells.github.io/arbrat-barcelona/data/air_noise_metrics.json` retornen HTTP 200; el `sitemap.xml` inclou `aire/` i la capçalera mostra l'enllaç «Aire i soroll». La CDN de GitHub Pages pot mantenir temporalment en cachè la resposta 404 anterior fins que caduqui el `max-age=600`.
- **Estat:** pàgina `/aire/` publicada i operativa; pipeline validat (`all_valid: true`, `air_noise_metrics.validation_ok: true`) i build amb 674 pàgines.

---

## Registre de canvis

- **2026-12-17 21:06h:** Creació d'`arbrat-roadmap.md` fusionant `pla.md` (abast, arquitectura, funcionalitats, fases, riscos) i `ARXIU-PROJECTE.md` (inventaris, edat, arbres notables, cartografia, padró, datasets creuables i narratives). S'hi afegeix el conveni append-only i una nota per verificar els camps de l'inventari esmentats a l'arxiu.
- **2026-12-17 22:53h:** Versió 1.1. Actualitzat el frontmatter (`version: "1.1"` i `updated: 2026-12-17T22:53:00`). Afegida la secció 14 amb la investigació de nous datasets creuables (IRIS, Atles de la Biodiversitat, confort tèrmic i refugis climàtics, ESM, bancs/fonts/patis, carrers pacificats, soroll per trams, desigualtat i turisme, i altres exploratoris) amb creuaments, històries, caveats i priorització.
- **2026-12-17 23:04h:** Versió 1.2. Actualitzat el frontmatter (`version: "1.2"` i `updated: 2026-12-17T23:04:00`). Afegida la secció 15 amb esmenes (barris pre-2021, fitxers no presents, desduplicació d'arbres notables, duplicitats, append-only i checklists), decisions d'arquitectura (MapLibre + PMTiles, Explorador + Històries, artefactes compactes, població per any, llicències, geoespacial) i Fase 1 aprimada.
- **2026-12-22 13:15h:** Versió 1.3. Actualitzat el frontmatter (`version: "1.3"` i `updated: 2026-12-22T13:15:00`). Afegida la secció 16 amb els resultats de la primera execució completa del pipeline: tres variants d'esquema (antic/intermedi/actual), correcció dels 3,45 M de registres sense espècie, normalització de noms de territori, esmena de la xifra del plàtan de 2018_1T (44.190) i estat de la Fase 1A.
- **2026-12-22 21:44h:** Versió 1.4. Actualitzat el frontmatter (`version: "1.4"` i `updated: 2026-12-22T21:44:00`). Afegida la secció 17 amb l'estat real del frontend després del commit `2891e62` (Astro + MapLibre + PMTiles, mapa i fitxa funcionals), l'esmena a la decisió d'stack de la secció 15.2 i el proper pas proposat per al nucli del timeline de la Fase 2.
- **2026-12-22 21:55h:** Versió 1.5. Actualitzat el frontmatter (`version: "1.5"` i `updated: 2026-12-22T21:55:00`). Afegida la secció 18 amb la decisió d'stack Astro + TypeScript + SVG i la implementació del nucli del timeline de la Fase 2 (mètriques, àmbits, selector d'espècies, tall del 2021, tooltip i taula accessible).
- **2026-12-22 22:36h:** Versió 1.6. Actualitzat el frontmatter (`version: "1.6"` i `updated: 2026-12-22T22:36:00`). Afegida la secció 19 amb el gràfic resum de total d'exemplars viari + zona 2018_2T–2026_3T (201.461 → 188.936, −6,2 %), la decisió d'excloure parcs de la línia per cobertura i la seva implementació a `DataSection.astro` i `totals-app.ts`.
- **2026-12-22 22:41h:** Versió 1.7. Actualitzat el frontmatter (`version: "1.7"` i `updated: 2026-12-22T22:41:00`). Afegida la secció 20 que esmena el gràfic de total de la secció 19: suma tots els àmbits disponibles, talla la línia als canvis de cobertura i explica per què el total de 2018 sembla més baix i per què salta el 2021_1T; la resposta a cobertura constant és que n'hi ha menys (−3,4 % amb tots tres inventaris des del 2021_1T; −6,2 % viari + zona des del 2018_2T).
- **2026-12-22 22:45h:** Versió 1.8. Actualitzat el frontmatter (`version: "1.8"` i `updated: 2026-12-22T22:45:00`). Afegida la secció 21 que esmena les seccions 19 i 20: el gràfic resum passa a mostrar només l'arbrat viari (2018_1T–2026_3T, cobertura constant): 156.254 → 145.034 (−11.220, −7,2 %), amb el tall del 2021_1T marcat.
- **2026-12-22 22:50h:** Versió 1.9. Actualitzat el frontmatter (`version: "1.9"` i `updated: 2026-12-22T22:50:00`). Afegida la secció 22 amb el gràfic de distribució per espècies del darrer trimestre (donut, espècies ≥ 2 % i «Altres») i la seva implementació a `distribution-app.ts`, `DataSection.astro` i `base.css`.
- **2026-12-22 23:11h:** Versió 1.10. Actualitzat el frontmatter (`version: "1.10"` i `updated: 2026-12-22T23:11:00`). Afegida la secció 23: la taula de distribució desglossa el top 20 d'espècies i agrupa la resta a «Altres»; el gràfic manté les espècies ≥ 2 %.
- **2026-12-23 11:27h:** Versió 1.11. Actualitzat el frontmatter (`version: "1.11"` i `updated: 2026-12-23T11:27:00`). Afegida la secció 24: filtre del mapa per espècie, perquè en triar-ne una només es mostrin els punts d'aquella espècie, amb viabilitat (PMTiles ja porta `cientific`/`catala`) i criteris d'acceptació.
- **2026-12-23 12:55h:** Versió 1.12. Actualitzat el frontmatter (`version: "1.12"` i `updated: 2026-12-23T12:55:00`). Afegida la secció 25: pàgina `/especies/` amb cercador i fitxa (evolució, quota, rànquing, àmbits, districtes/barris, plantació i edat), nou agregat `species_planting.json` al pipeline, permalink `?especie=` i connexió amb el filtre del mapa.
- **2026-12-23 13:05h:** Versió 1.13. Actualitzat el frontmatter (`version: "1.13"` i `updated: 2026-12-23T13:05:00`). Afegida la secció 26: tanca les seccions 24 i 25 (filtre per espècie, filtre territorial, pàgina d'espècies i pipeline de plantació) i registra la retirada del castellà de la cerca i dels resultats a tota la interfície.
- **2026-12-23 13:46h:** Versió 1.14. Actualitzat el frontmatter (`version: "1.14"` i `updated: 2026-12-23T13:46:00`). Afegida la secció 27: descàrrega del padró 2026, generació de `territory_metrics.json` i GeoJSON de barris/districtes, i nova targeta amb mapa coroplètic d'arbres per 1.000 habitants i per km².
- **2026-12-23 14:39h:** Versió 1.15. Actualitzat el frontmatter (`version: "1.15"` i `updated: 2026-12-23T14:39:00`). Afegida la secció 28: targeta de guanyadors i perdedors amb rànquing per període i criteri, bump chart de top 10 i scatter mida vs canvi, respectant el filtre territorial.
- **2026-12-23 14:45h:** Versió 1.16. Actualitzat el frontmatter (`version: "1.16"` i `updated: 2026-12-23T14:45:00`). Afegida la secció 29: retirat el bump chart de guanyadors i perdedors; es mantenen rànquing, titular dinàmic i scatter mida vs canvi.
- **2026-12-23 14:49h:** Versió 1.17. Actualitzat el frontmatter (`version: "1.17"` i `updated: 2026-12-23T14:49:00`). Afegida la secció 30: publicació a GitHub Pages a https://papersvells.github.io/arbrat-barcelona/ amb ruta base configurable, helper de paths i `npm run deploy` cap a la branca `gh-pages`.
- **2026-12-23 15:06h:** Versió 1.18. Actualitzat el frontmatter (`version: "1.18"` i `updated: 2026-12-23T15:06:00`). Afegida la secció 31: caché de dades compartida, inicialització diferida per visibilitat, catàleg `territories.json`, dades territorials sota demanda a `/especies/` i càrrega del GeoJSON actiu al mapa temàtic.
- **2026-12-23 15:10h:** Versió 1.19. Actualitzat el frontmatter (`version: "1.19"` i `updated: 2026-12-23T15:10:00`). Afegida la secció 32: pàgina `/metodologia/` amb fonts, normalització, tall del 2021, definicions dels càlculs, limitacions i reproducibilitat.
- **2026-12-23 15:27h:** Versió 1.20. Actualitzat el frontmatter (`version: "1.20"` i `updated: 2026-12-23T15:27:00`). Afegida la secció 33: arbres notables amb pipeline de quatre fonts desduplicades, pàgina `/arbres-notables/`, fitxes amb fotos i atribució i capa commutable al mapa.
- **2026-12-23 16:30h:** Versió 1.21. Actualitzat el frontmatter (`version: "1.21"` i `updated: 2026-12-23T16:30:00`). Afegida la secció 34: substitucions per ubicació a l'inventari viari (3 m, 2 trimestres, tall 2021 exclòs), pipeline `build_replacements.py`, pàgina `/substitucions/`, validació d'una mostra de 60 casos i tancament de la tasca a la Fase 5.
- **2026-12-23 23:14h:** Versió 1.22. Actualitzat el frontmatter (`version: "1.22"` i `updated: 2026-12-23T23:14:00`). Afegida la secció 35: reconciliació de les caselles de la secció 9 i de la Fase 1A amb l'estat real documentat a les seccions 16–34, amb notes als punts parcials.
- **2026-12-23 23:18h:** Versió 1.23. Actualitzat el frontmatter (`version: "1.23"` i `updated: 2026-12-23T23:18:00`). Afegida la secció 36: segona fase d'optimització mòbil (opcions de rendiment de MapLibre, càrrega diferida d'arbres notables al mapa, import dinàmic de MapLibre i mapa sota demanda a `/substitucions/`, plantació sota demanda a `/especies/`, `content-visibility` a les targetes notables); Fase 4 marcada com a completada.
- **2026-12-23 23:44h:** Versió 1.24. Actualitzat el frontmatter (`version: "1.24"` i `updated: 2026-12-23T23:44:00`). Afegida la secció 37: elements pendents de les fases 2, 3 i 4 marcats com a fora d'objectiu (`[-]`): reproducció temporal, comparador de moments/territoris, exportació PNG/CSV, agregats per graella, selector temporal i filtre d'àmbit al mapa.
- **2026-12-23 23:54h:** Versió 1.25. Actualitzat el frontmatter (`version: "1.25"` i `updated: 2026-12-23T23:54:00`). Afegida la secció 38: classificació per origen (autòctona mediterrània, exòtica, híbrida, invasora) amb curadoria `pipeline/species_origin.json`, `pipeline/build_origin.py`, agregat `species_origin.json` i pàgina `/origen/`; tancada la decisió oberta 8.
- **2026-12-24 00:17h:** Versió 1.26. Actualitzat el frontmatter (`version: "1.26"` i `updated: 2026-12-24T00:17:00`). Afegida la secció 39: `/origen/` només amb espècies presents a 2026_3T, 18 duplicats de format/errata unificats a `species_synonyms.json`, pàgina en wireframe sense colors i llista responsive sense scroll horitzontal.
- **2026-12-24 00:27h:** Versió 1.27. Actualitzat el frontmatter (`version: "1.27"` i `updated: 2026-12-24T00:27:00`). Afegida la secció 40: les espècies amb ≤100 exemplars es conserven a tots els zooms de les tessel·les PMTiles; regenerades i validades.
- **2026-12-24 00:29h:** Versió 1.28. Actualitzat el frontmatter (`version: "1.28"` i `updated: 2026-12-24T00:29:00`). Afegida la secció 41: arbres notables retirats del mapa principal i mapa propi a `/arbres-notables/`.
- **2026-12-24 09:10h:** Versió 1.29. Actualitzat el frontmatter (`version: "1.29"` i `updated: 2026-12-24T09:10:00`). Afegida la secció 42: revisió completa del repositori, format columnar de `territory_timeseries.json` (#39), taules amb scroll (#40) i correccions #1–#11, #28 parcial i #29.
- **2026-12-24 15:09h:** Versió 1.30. Marquen fets els criteris d’acceptació de la secció 24.4 i l’apartat d’accessibilitat/responsive/rendiment de la Fase 7; afegida la secció 43 amb el tancament de les issues #1–#41 i el llistat de pendents reals (Fases 5–7).
- **2026-12-24 15:28h:** Versió 1.31. Actualitzat el frontmatter (`version: "1.31"` i `updated: 2026-12-24T15:28:00`). Afegida la secció 44 i marcada feta la tasca de diversitat de la Fase 5: nou `pipeline/build_diversity.py` (`diversity.json` i bloc `diversity` a `quality_report.json`), pàgina `/diversitat/` amb explicació, resum, evolució, mapa de districtes i taules, enllaçada al menú i a metodologia. Xifres 2026_3T: 222.270 exemplars considerats, 497 espècies, H = 3,7128, Simpson = 0,9365, top 5 = 43,9 %.
- **2026-12-24 15:38h:** Versió 1.32. Actualitzat el frontmatter (`version: "1.32"` i `updated: 2026-12-24T15:38:00`). Afegida la secció 45: les tasques pendents de la Fase 5 (altes/baixes per `codi`, arbres vs palmeres/categories/catalogació, tres nivells d'edat i distribució global, reg i aigua) queden marcades com a fora d'objectiu (`[-]`).
- **2026-12-24 15:50h:** Versió 1.33. Actualitzat el frontmatter (`version: "1.33"` i `updated: 2026-12-24T15:50:00`). Afegida la secció 46: rutes estàtiques `/especies/<slug>/` per a les 714 espècies reals, canonical amb base, Open Graph/Twitter, JSON-LD, `sitemap.xml`, `robots.txt`, `noindex` a la 404 i redirecció dels antics `?especie=`.
- **2026-12-24 16:23h:** Versió 1.34. Actualitzat el frontmatter (`version: "1.34"` i `updated: 2026-12-24T16:23:00`). Afegida la secció 47: llista de revisió de duplicats (`pipeline/species_duplicates_review.md`), fusions aprovades del grup B a `species_synonyms.json`, dades i PMTiles regenerats (707 espècies), check i build validats (717 pàgines).
- **2026-12-24 16:38h:** Versió 1.35. Actualitzat el frontmatter (`version: "1.35"` i `updated: 2026-12-24T16:38:00`). Afegida la secció 48: aplicació del grup A (34 fusions, 69 entrades a `species_synonyms.json`), ajustos de curadoria d'origen, dades i PMTiles regenerats (670 espècies), check i build validats (680 pàgines).
- **2026-12-25 00:21h:** Versió 1.36. Actualitzat el frontmatter (`version: "1.36"` i `updated: 2026-12-25T00:21:00`). Afegida la secció 49: primera narrativa de la Fase 6 («L’ombra que et pertoca»), descàrrega d’`espais-verds-publics` a `fetch_reference.py`, `build_green.py` amb intersecció espacial i padró 2026, `green_metrics.json`, pàgina `/ombra/` amb mapa i taula, i documentació a metodologia, crèdits i README.
- **2026-12-25 10:03h:** Versió 1.37. Actualitzat el frontmatter (`version: "1.37"` i `updated: 2026-12-25T10:03:39`). Afegida la secció 50: revisió temporal de duplicats (10 fusions noves, 670 → 660 espècies), noms científics deterministes, `species_notes.json` amb avisos i trencaments a les fitxes, detecció `species_temporal_swaps` a `quality_report.json`, i actualització de metodologia (217 de 660 classificades), `/diversitat/` i la revisió de duplicats.
- **2026-12-25 11:07h:** Versió 1.38. Actualitzat el frontmatter (`version: "1.38"` i `updated: 2026-12-25T11:07:00`). Afegida la secció 51: segon indicador de «L’ombra que et pertoca» amb `deficit-proximitat-espai-verd` (2018) i el padró 2018 per edat, `build_proximity.py` amb repartiment per àrea i validació, `proximity_metrics.json`, pàgina `/proximitat/` amb mapa, selector d’edat i taula, i documentació a metodologia, crèdits, README i `quality_report.json`.
- **2026-12-25 12:43h:** Versió 1.39. Actualitzat el frontmatter (`version: "1.39"` i `updated: 2026-12-25T12:43:00`). Afegida la secció 52: la idea 1 (escocells buits) es descarta a la Fase 0 perquè no hi ha dades públiques de posicions buides; s'implementa la idea 4 amb `precipitacio-hist-bcn` i `temperatures-hist-bcn`, `build_drought.py`, `drought_metrics.json`, pàgina `/sequera/`, i documentació a metodologia, crèdits i README.
- **2026-12-25 13:46h:** Versió 1.40. Actualitzat el frontmatter (`version: "1.40"` i `updated: 2026-12-25T13:46:00`). Afegida la secció 53 amb el commit `3f983bc`, la publicació a GitHub Pages i la comprovació HTTP 200 de `/sequera/` i `drought_metrics.json`.
- **2026-12-25 23:15h:** Versió 1.41. Actualitzat el frontmatter (`version: "1.41"` i `updated: 2026-12-25T23:15:00`). Afegida la secció 54: retirada de `castella` de `species_timeseries.json` i dels PMTiles, divisió de `notable_trees.json` en índex lleuger i fitxes per arbre sota demanda, i actualització del README.
- **2026-12-25 23:19h:** Versió 1.42. Actualitzat el frontmatter (`version: "1.42"` i `updated: 2026-12-25T23:19:00`). Afegida la secció 55 amb el commit `56ff363`, la publicació a `gh-pages` (`f7bee79`) i la comprovació HTTP 200 dels nous fitxers d’arbres notables i de `species_timeseries.json` sense `castella`; s’hi anoten les optimitzacions següents encara pendents.
- **2026-12-25 23:43h:** Versió 1.43. Actualitzat el frontmatter (`version: "1.43"` i `updated: 2026-12-25T23:43:00`). Afegida la secció 56: idea 5 («Aire, soroll i trànsit») amb mapes d'immissió de l'aire 2024, població exposada al soroll 2022, aforaments 2025 i padró 2022; `build_air_noise.py`, `air_noise_metrics.json`, pàgina `/aire/` i documentació a metodologia, crèdits, llicències i README.
- **2026-12-25 23:46h:** Versió 1.44. Actualitzat el frontmatter (`version: "1.44"` i `updated: 2026-12-25T23:46:00`). Afegida la secció 57 amb el commit `147a737`, la publicació a `gh-pages` (`4cdd9b7`) i la comprovació HTTP 200 de `/aire/` i `air_noise_metrics.json`.
