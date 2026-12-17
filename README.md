# Arbrat Barcelona

Web estàtica interactiva sobre l'evolució de l'arbrat de Barcelona (2018–2026) a partir de dades obertes de l'Ajuntament de Barcelona.

- Pla i backlog: [`arbrat-roadmap.md`](arbrat-roadmap.md)
- Instruccions breus per a agents: [`AGENTS.md`](AGENTS.md)

## Estat actual

Fase 1A en marxa: pipeline de descàrrega, normalització i generació d'agregats. Encara no hi ha frontend.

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

# Descarrega tots els trimestres dels tres àmbits (pot ocupar diversos GB)
.venv/bin/python pipeline/fetch.py

# Genera els agregats JSON a public/data/
.venv/bin/python pipeline/build.py
```

Els fitxers descarregats es guarden a `data-raw/` i les dades de referència a `dades/`; tots dos directoris són ignorats per Git. Els agregats es generen a `public/data/`, també ignorat fins que es faci la primera execució completa.
