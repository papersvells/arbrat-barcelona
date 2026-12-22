# AGENTS.md

Projecte: web estàtica interactiva sobre l'evolució de l'arbrat de Barcelona
(2018–2026) amb dades obertes de l'Ajuntament. 

- No versionar dades raw grans ni inventar dades.
- Respecta el tall metodològic del 23/03/2021 i la cobertura desigual viari/zona/parcs.
- Els CSV tenen tres esquemes: antic (2018–2020, majúscules), intermedi
  (2021_1T–2024_3T, `nom_cientific`/`nom_catala`/`nom_castella`) i actual
  (2024_4T+, `cat_nom_*`). `pipeline/build.py` els unifica; no assumeixis
  només els camps `cat_nom_*`.
- `data-raw/`, `dades/` i `public/data/` són ignorats per Git. Els agregats es
  regeneren amb `pipeline/build.py`, que valida totals i cobertura d'espècies
  a `public/data/quality_report.json`.

## Datasets

- Arbrat de Barcelona: https://opendata-ajuntament.barcelona.cat/data/ca/dataset/arbrat-viari
