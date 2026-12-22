# Arbrat Barcelona

Web estàtica interactiva sobre l'evolució de l'arbrat de Barcelona (2018–2026) a partir de dades obertes de l'Ajuntament de Barcelona.

- Pla i backlog: [`arbrat-roadmap.md`](arbrat-roadmap.md)
- Instruccions breus per a agents: [`AGENTS.md`](AGENTS.md)

## Estat actual

Fase 1A completada: el pipeline descarrega els tres inventaris, normalitza les dades i genera els agregats a `public/data/` amb validació automàtica.

Esquelet inicial del frontend en Astro (estàtic, en català i en gris): pàgines `Mapa`, `Què és?` i `Crèdits`, amb el mapa, el cercador, el botó d'ubicació i la fitxa d'arbre com a estructura encara no funcional.

## Frontend

Requereix Node.js i npm.

```bash
npm install
npm run dev      # servidor de desenvolupament
npm run build    # genera dist/ estàtic
npm run preview  # serveix la build
```

## Pipeline

Requereix Python 3 i les dependències de `requirements.txt`.

```bash
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt

# Dades de referència (cartografia oficial i arbres d'interès local) -> dades/
.venv/bin/python pipeline/fetch_reference.py

# Inventari d'arbrat: llista de trimestres disponibles
.venv/bin/python pipeline/fetch.py --list

# Descarrega només alguns trimestres (prova ràpida)
.venv/bin/python pipeline/fetch.py --datasets viari --quarters 2018_1T,2026_3T

# Descarrega tots els trimestres dels tres àmbits (diversos GB)
.venv/bin/python pipeline/fetch.py

# Genera els agregats JSON a public/data/ i valida totals i cobertura d'espècies
.venv/bin/python pipeline/build.py
```

Els fitxers descarregats es guarden a `data-raw/` (amb `manifest.json`) i les dades de referència a `dades/`; tots dos directoris són ignorats per Git. Els agregats es generen a `public/data/`, també ignorat per Git.

### Sortides de `build.py`

- `scope_timeseries.json`: recompte de registres per àmbit i trimestre.
- `species_timeseries.json`: evolució per espècie (`viari`, `zona`, `parcs` i `total`).
- `territory_timeseries.json`: files compactes per àmbit, barri/districte, trimestre i espècie.
- `quality_report.json`: validació, esquemes detectats, cobertura d'espècies i procedència del territori.

Opcions útils: `--datasets viari,zona,parcs`, `--quarters 2018_1T,2026_3T`, `--raw-dir`, `--out-dir`, `--no-spatial-join`.

### Esquemes dels fitxers d'origen

Els CSV trimestrals han canviat de format al llarg del temps i el pipeline els unifica:

| Període | Esquema | Camps d'espècie |
|---|---|---|
| 2018_1T–2020_4T | antic (majúscules) | `NOM_CIENTIFIC`, `NOM_CATALA`, `NOM_CASTELLA` |
| 2021_1T–2024_3T | intermedi (minúscules) | `nom_cientific`, `nom_catala`, `nom_castella` |
| 2024_4T–2026_3T | actual | `cat_nom_cientific`, `cat_nom_catala`, `cat_nom_castella` |

Els fitxers anteriors al 2021 no porten codi de barri ni districte; es deriva per herència del `codi` o per *spatial join* amb la cartografia oficial, i se'n desa la procedència a `quality_report.json`. Els noms de barris i districtes es normalitzen amb la cartografia oficial (`dades/unitats_admin_poligons.json`).
