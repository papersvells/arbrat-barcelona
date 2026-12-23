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

## Entorn i preview

- `node` i `npm` són a `~/.local/bin`, que pot no estar al `PATH` de la shell:
  `export PATH="$HOME/.local/bin:$PATH"`.
- Build: `export PATH="$HOME/.local/bin:$PATH"; npm run build`.
- Preview accessible per LAN i Tailscale (cal `--host 0.0.0.0`):
  `export PATH="$HOME/.local/bin:$PATH"; npm run preview -- --host 0.0.0.0 --port 4321`.
  L'ordre imprimeix les URL `Network:` (LAN i Tailscale) i deixa el servidor en segon pla;
  per aturar-lo: `astro preview stop` (o `npm run preview -- stop`).
- Sempre que es compili o es reiniciï el preview, donar a l'usuari les URL de
  `http://localhost:4321/`, la de xarxa local i la de Tailscale que apareguin a la sortida.
- Publicació a GitHub Pages: `export PATH="$HOME/.local/bin:$PATH"; npm run deploy`
  (compila amb `BASE_PATH=/arbrat-barcelona/` i puja `dist/` a la branca `gh-pages`).
  URL pública: https://papersvells.github.io/arbrat-barcelona/

## Datasets

- Arbrat de Barcelona: https://opendata-ajuntament.barcelona.cat/data/ca/dataset/arbrat-viari
