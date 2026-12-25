# Arbrat Barcelona

Web estàtica interactiva sobre l'evolució de l'arbrat de Barcelona (2018–2026) a partir de dades obertes de l'Ajuntament de Barcelona.

- Pla i backlog: [`arbrat-roadmap.md`](arbrat-roadmap.md)
- Instruccions breus per a agents: [`AGENTS.md`](AGENTS.md)

## Estat actual

Web publicada a **https://papersvells.github.io/arbrat-barcelona/** (branca `gh-pages`).

Fases 0–5 completades (amb els elements marcats fora d'objectiu a la secció 37 del roadmap) i primers creuaments de la Fase 6 en marxa. El pipeline descarrega els tres inventaris, normalitza les dades i genera els agregats a `public/data/` amb validació automàtica. El frontend és Astro + TypeScript + SVG propi amb MapLibre GL JS i PMTiles.

### Pàgines

- `/` — mapa interactiu de l'últim trimestre comú (2026_3T: 222.272 exemplars) en PMTiles, amb fitxa de l'arbre, ubicació local (la posició no surt del dispositiu), cerca d'adreces i filtre per espècie; secció de dades amb filtre territorial per districte i barri, gràfic resum del total viari, distribució per espècies, tendències, guanyadors i perdedors (rànquing i scatter), mapa coroplètic d'arbres per 1.000 habitants i per km² i timeline per espècie i àmbit (nombre d'exemplars, quota i índex 2018 = 100), amb el tall metodològic del 23/03/2021 marcat.
- `/especies/` i `/especies/<slug>/` — cercador i fitxa d'espècie amb evolució, quota, rànquing, àmbits, districtes i barris, any de plantació declarat, edat estimada i enllaç al mapa filtrat. Cada espècie real té una URL estàtica pròpia generada al build a partir de `public/data/`; si falten les dades, el build genera només les pàgines fixes. Inclou `sitemap.xml`, `robots.txt` i canonical.
- `/origen/` — classificació per origen (autòctones de la conca mediterrània, exòtiques, híbrides o cultivars) i espècies exòtiques invasores segons el catàleg estatal, amb gràfic d'evolució i taula filtrable.
- `/diversitat/` — diversitat per ciutat i districte amb Shannon, Simpson, riquesa, Pielou i quota top 5, sèrie temporal, mapa coroplètic i explicació dels càlculs.
- `/ombra/` — «L'ombra que et pertoca»: m² de verd públic de més de 0,5 ha per habitant i per km² a cada barri i districte (dataset 2019 + padró 2026), amb mapa, rànquing i comparació amb els arbres per 1.000 habitants.
- `/proximitat/` — temps a peu fins a l'espai verd públic més proper per grups d'edat (2018), amb mapa per barri i districte, selector d'edat i mètrica, tooltip, taula i nota metodològica.
- `/sequera/` — precipitació des de 1786 i temperatura des de 1780 (Meteo.cat, Open Data BCN) creuades amb la variació de l'arbrat entre 2021_4T i 2024_4T, amb les possibles reclassificacions excloses dels rànquings i l'avís que és una coincidència temporal, no causal.
- `/aire/` — «Aire, soroll i trànsit»: exposició territorial a la contaminació de l'aire (2024), població exposada al soroll del trànsit (2022) i aforaments de trànsit (2025) per barri i districte, amb mapa, taula i mitjanes ponderades per espècie, i comparació amb el verd públic i l'arbrat.
- `/substitucions/` — substitucions inferides per ubicació a l'inventari viari (3 m, 2 trimestres, tall 2021 exclòs), amb matriu de transicions, fluxos, mapa, taula i validació d'una mostra.
- `/arbres-notables/` — llistat, fitxes i mapa propi dels arbres notables, emblemàtics i monumentals (dataset municipal, llista de la Viquipèdia i inventari viari), amb fotos remotes i atribució per imatge.
- `/que-es/` — explicació del projecte i de les dades.
- `/metodologia/` — fonts, normalització, tall del 2021, definicions dels càlculs, limitacions i reproducibilitat del pipeline.
- `/credits/` — atribucions de dades, cartografia, programari i llicències.
- `404` — pàgina d'error personalitzada.

### Llicències

- Codi: llicència MIT (`LICENSE`).
- Dades obertes de l'Ajuntament de Barcelona i agregats derivats: CC BY 4.0.
- Viquipèdia / Wikimedia Commons: CC BY-SA 4.0 amb atribució per fitxa i per imatge.

El detall és a `LLICENCIES-DADES.md` i a `/credits/`.

## Frontend

Requereix Node.js >= 22.23.4 i npm.

```bash
npm install
npm run dev      # servidor de desenvolupament
npm run build    # genera dist/ estàtic
npm run check    # typecheck amb astro check
npm run preview  # serveix la build
```

## Pipeline

Requereix Python 3 i les dependències de `requirements.txt`.

```bash
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt

# Dades de referència (cartografia oficial, arbres d'interès local, espais verds, padrons, proximitat, clima, aire, soroll i aforaments) -> dades/
.venv/bin/python pipeline/fetch_reference.py

# Inventari d'arbrat: llista de trimestres disponibles
.venv/bin/python pipeline/fetch.py --list

# Descarrega només alguns trimestres (prova ràpida)
.venv/bin/python pipeline/fetch.py --datasets viari --quarters 2018_1T,2026_3T

# Descarrega tots els trimestres dels tres àmbits (diversos GB)
.venv/bin/python pipeline/fetch.py

# Genera els agregats JSON a public/data/ i valida totals i cobertura d'espècies
.venv/bin/python pipeline/build.py

# Genera les tessel·les PMTiles dels arbres per al mapa (requereix Node.js al PATH i `npm install`)
.venv/bin/python pipeline/build_tiles.py
# Si `node` no és al PATH:
# NODE_BIN=/ruta/al/node .venv/bin/python pipeline/build_tiles.py
```

`build_tiles.py` llegeix els ZIP reals de `data-raw/` (per defecte l'últim trimestre comú), valida el recompte contra `scope_timeseries.json` i escriu `public/data/trees.pmtiles` (zooms 10–15). També es pot executar `--quarter 2026_3T`. Les tessel·les de zoom baix fan una selecció determinista de punts reals per mantenir-les lleugeres; a partir del zoom 14 hi són tots els arbres.

Els fitxers descarregats es guarden a `data-raw/` (amb `manifest.json`) i les dades de referència a `dades/`; tots dos directoris són ignorats per Git. Els agregats es generen a `public/data/`, també ignorat per Git.

### Configuració del mapa i clau de CARTO

L'única URL de l'estil del mapa base és `basemapStyleUrl` a `src/config/map.ts`. Per defecte usa l'estil públic de CARTO Positron (`https://basemaps.cartocdn.com/gl/positron-gl-style/style.json`), que funciona sense clau. Si CARTO et demana una clau, no l'escriguis en cap fitxer versionat: copia `.env.example` a `.env` (ignorat per Git) i posa la URL completa amb la clau a `PUBLIC_MAP_STYLE_URL`; en publicar, configura-la com a variable d'entorn del servei i restringeix la clau al domini des de CARTO.

### Sortides de `build.py`

- `scope_timeseries.json`: recompte de registres per àmbit i trimestre.
- `species_timeseries.json`: evolució per espècie (`viari`, `zona`, `parcs` i `total`) amb nom científic i català; el castellà no s'exporta al web.
- `species_planting.json`: recompte per espècie i any de plantació declarat a l'últim trimestre, amb informats i no informats.
- `territory_timeseries.json`: files compactes per àmbit, barri/districte, trimestre i espècie, en quatre columnes paral·leles (`rows_t`, `rows_q`, `rows_s`, `rows_n`).
- `territories.json`: catàleg lleuger de barris i districtes per als selectors territorials.
- `territory_metrics.json`: població, àrea, exemplars i ràtios per barri i districte (padró 2026).
- `green_metrics.json`: verd públic de més de 0,5 ha per barri i districte (intersecció amb la cartografia, m² totals, per habitant i per km²), generat per `pipeline/build_green.py`.
- `proximity_metrics.json`: població exposada a dèficit de proximitat a l’espai verd per grups d’edat i franges de temps (5–10, 10–15 i >15 min), per barri i districte amb el padró 2018, generat per `pipeline/build_proximity.py`.
- `drought_metrics.json`: sèries anuals i trimestrals de precipitació i temperatura de Barcelona amb anomalies respecte de 1991–2020, i variació de l’arbrat per espècie i àmbit entre 2021_4T i 2024_4T amb les espècies no comparables marcades, generat per `pipeline/build_drought.py`.
- `air_noise_metrics.json`: NO₂, PM10 i PM2,5 de 2024 per longitud de tram, població exposada al soroll de 2022, IMD de trànsit de 2025 per barri i districte, i mitjanes ponderades per espècie (2026_3T), generat per `pipeline/build_air_noise.py`.
- `diversity.json`: riquesa, Shannon, Simpson, Pielou, espècies efectives i quota top 5 per ciutat i districte (sèrie per trimestre i àmbit, i espècies principals del darrer trimestre), generat per `pipeline/build_diversity.py`.
- `territoris_barris.geojson` i `territoris_districtes.geojson`: cartografia web dels dos nivells.
- `quality_report.json`: validació, esquemes detectats, cobertura d’espècies, dates de plantació, procedència del territori, resum de diversitat, verd públic, proximitat, sequera i aire/soroll/trànsit.
- `replacements.json`: resum, sèrie per trimestre, matriu de transicions, fluxos, estabilitat de codis i validació de les substitucions inferides a l’inventari viari (3 m, 2 trimestres, tall 2021 exclòs).
- `replacement_cases.json` i `replacement_sample.json`: casos individuals i mostra estratificada de 60 casos per validar.
- `notable_trees.json`: arbres notables/emblemàtics/monumentals complets amb fotos i atribució (fitxer mestre; es genera amb `pipeline/build_notables.py`, que crida `build.py`).
- `notable_trees_index.json`: llistat lleuger dels arbres notables per a la cerca, els filtres, les targetes i el mapa de `/arbres-notables/` (sense descripcions, fonts ni galeries).
- `notable_trees/<id>.json`: fitxa completa de cada arbre notable, carregada sota demanda en obrir-ne el detall.

Les substitucions també es poden generar soles amb `.venv/bin/python pipeline/build_replacements.py` (opcions `--window`, `--tolerance`, `--sample-size`, `--seed`). Els veredictes de la mostra són a `pipeline/replacement_validation.json` i la pàgina és `/substitucions/`.

Opcions útils: `--datasets viari,zona,parcs`, `--quarters 2018_1T,2026_3T`, `--raw-dir`, `--out-dir`, `--no-spatial-join`.

## Publicació a GitHub Pages

La web publicada és a https://papersvells.github.io/arbrat-barcelona/ i es serveix des de la branca `gh-pages`.

Per actualitzar-la cal tenir els agregats generats a `public/data/` i executar:

```bash
export PATH="$HOME/.local/bin:$PATH"
npm run deploy
```

`npm run deploy` compila amb `BASE_PATH=/arbrat-barcelona/` (perquè tots els enllaços i `fetch` respectin la ruta del projecte), inclou `.nojekyll` i puja el contingut de `dist/` a `gh-pages` mitjançant `scripts/deploy-pages.mjs`.

### Esquemes dels fitxers d'origen

Els CSV trimestrals han canviat de format al llarg del temps i el pipeline els unifica:

| Període | Esquema | Camps d'espècie |
|---|---|---|
| 2018_1T–2020_4T | antic (majúscules) | `NOM_CIENTIFIC`, `NOM_CATALA`, `NOM_CASTELLA` |
| 2021_1T–2024_3T | intermedi (minúscules) | `nom_cientific`, `nom_catala`, `nom_castella` |
| 2024_4T–2026_3T | actual | `cat_nom_cientific`, `cat_nom_catala`, `cat_nom_castella` |

Els fitxers anteriors al 2021 no porten codi de barri ni districte; es deriva per herència del `codi` o per *spatial join* amb la cartografia oficial, i se'n desa la procedència a `quality_report.json`. Els noms de barris i districtes es normalitzen amb la cartografia oficial (`dades/unitats_admin_poligons.json`).
