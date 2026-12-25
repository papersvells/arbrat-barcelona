#!/usr/bin/env python3
"""Normalize cached quarterly tree inventories and build web aggregates.

Reads ZIP files from data-raw/<scope>/<YYYY_QT>.zip and writes compact JSON
aggregates to public/data/. See arbrat-roadmap.md (Fase 1A).
"""

from __future__ import annotations

import argparse
import csv
import io
import json
import math
import re
import sys
import tempfile
import unicodedata
import zipfile
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path

from coords import valid_lat_lon

ROOT = Path(__file__).resolve().parent.parent
SCOPES = ("viari", "zona", "parcs")
SCOPE_LABELS = {"viari": "Viari", "zona": "Zona", "parcs": "Parcs"}
MINIMAL_FIELDS = (
    "codi",
    "codi_barri",
    "codi_districte",
    "nom_barri",
    "nom_districte",
    "scientific",
    "catalan",
    "castella",
    "data_plantacio",
    "lat",
    "lon",
)
DEFAULT_SYNONYMS_PATH = ROOT / "pipeline" / "species_synonyms.json"
DEFAULT_MARKERS_PATH = ROOT / "pipeline" / "species_markers.json"
DEFAULT_NOTES_PATH = ROOT / "pipeline" / "species_notes.json"
DEFAULT_POLYGONS_PATH = ROOT / "dades" / "unitats_admin_poligons.json"


def load_synonyms(path: Path) -> dict[str, str]:
    if not path.exists():
        return {}
    data = json.loads(path.read_text(encoding="utf-8"))
    return {normalize_whitespace(k).lower(): normalize_whitespace(v).lower() for k, v in data.items()}


def load_species_notes(path: Path) -> dict[str, dict]:
    if not path.exists():
        return {}
    data = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(data, dict):
        raise ValueError(f"{path}: top-level value must be an object")
    notes: dict[str, dict] = {}
    for key, value in data.items():
        normalized = normalize_scientific(clean_taxon_name(str(key)))
        if not normalized:
            continue
        if isinstance(value, str):
            entry = {"note": value, "breaks": []}
        elif isinstance(value, dict):
            note = normalize_whitespace(str(value.get("note") or ""))
            if not note:
                raise ValueError(f"{path}: note for {key!r} cannot be empty")
            breaks = value.get("breaks") or []
            if not isinstance(breaks, list) or not all(isinstance(q, str) for q in breaks):
                raise ValueError(f"{path}: breaks for {key!r} must be a list of quarters")
            entry = {"note": note, "breaks": [q.strip() for q in breaks if q.strip()]}
        else:
            raise ValueError(f"{path}: note for {key!r} must be an object or string")
        notes[normalized] = entry
    return notes


def scientific_display_from_key(key: str) -> str:
    if not key or key == "desconeguda" or key.startswith("cat:"):
        return ""
    words = key.split()
    if not words:
        return ""
    genus_index = 1 if words[0] == "x" and len(words) > 1 else 0
    genus = words[genus_index]
    words[genus_index] = genus[:1].upper() + genus[1:]
    display = " ".join(words)
    return re.sub(r"'([a-z])", lambda match: "'" + match.group(1).upper(), display)


def detect_temporal_swaps(species_payload: dict[str, dict], quarters: list[str]) -> list[dict]:
    """Detecta parells d'espècies que intercanvien recomptes entre trimestres.

    Busca una espècie que cau gairebé a zero i una altra del mateix gènere (o
    amb el mateix nom català) que puja des de zero al mateix trimestre amb un
    saldo semblant. No modifica dades: és una llista per a revisió manual.
    """
    def genus(key: str) -> str:
        parts = key.split()
        if not parts:
            return ""
        return parts[1] if parts[0] == "x" and len(parts) > 1 else parts[0]

    swaps: list[dict] = []
    for q_idx in range(1, len(quarters)):
        drops = []
        rises = []
        for key, entry in species_payload.items():
            if "marker" in entry:
                continue
            values = entry["values"]["total"]
            previous, current = values[q_idx - 1], values[q_idx]
            if previous >= 15 and current <= previous * 0.2:
                drops.append((key, previous, current))
            if previous == 0 and current >= 15:
                rises.append((key, current))
        for drop_key, drop_prev, drop_cur in drops:
            for rise_key, rise_cur in rises:
                if drop_key == rise_key:
                    continue
                drop_entry = species_payload[drop_key]
                rise_entry = species_payload[rise_key]
                same_genus = genus(drop_key) == genus(rise_key)
                catalan_a = normalize_whitespace(drop_entry.get("catalan") or "").lower()
                catalan_b = normalize_whitespace(rise_entry.get("catalan") or "").lower()
                same_catalan = bool(catalan_a) and catalan_a == catalan_b
                if not (same_genus or same_catalan):
                    continue
                drop_delta = drop_prev - drop_cur
                rise_delta = rise_cur
                tolerance = max(5, 0.35 * max(drop_delta, rise_delta))
                if abs(drop_delta - rise_delta) > tolerance:
                    continue
                swaps.append(
                    {
                        "quarter": quarters[q_idx],
                        "from": drop_key,
                        "from_previous": drop_prev,
                        "from_current": drop_cur,
                        "to": rise_key,
                        "to_previous": 0,
                        "to_current": rise_cur,
                        "same_genus": same_genus,
                        "same_catalan": same_catalan,
                    }
                )
    return swaps


def load_species_markers(path: Path) -> dict[str, dict]:
    if not path.exists():
        return {}
    data = json.loads(path.read_text(encoding="utf-8"))
    raw = data.get("markers", {})
    if not isinstance(raw, dict):
        raise ValueError(f"{path}: 'markers' must be an object")
    markers: dict[str, dict] = {}
    for key, value in raw.items():
        normalized = normalize_scientific(clean_taxon_name(str(key)))
        if not normalized:
            continue
        if isinstance(value, str):
            entry = {"tipus": value}
        elif isinstance(value, dict):
            entry = value
        else:
            raise ValueError(f"{path}: marker {key!r} must be an object or string")
        markers[normalized] = entry
    return markers


def normalize_whitespace(value: str) -> str:
    return re.sub(r"\s+", " ", (value or "").strip())


EMPTY_NAME_MARKERS = {"", "-", "—", "n/a", "na", "none", "null", "nan"}


def clean_taxon_name(raw: str) -> str:
    """Neteja noms d'espècie: valors buits o 'None' i variants separades per ';'.

    Exemples dels fitxers originals: "None", "-", "Melia; mèlia",
    "Xiprer blau d'Arizona; -".
    """
    text = normalize_whitespace(raw)
    if not text:
        return ""
    for part in text.split(";"):
        candidate = normalize_whitespace(part)
        if candidate.lower() not in EMPTY_NAME_MARKERS:
            return candidate
    return ""


def normalize_scientific(raw: str) -> str:
    value = unicodedata.normalize("NFC", raw or "").strip()
    value = value.replace("×", "x")
    value = normalize_whitespace(value)
    if not value or value.lower() in EMPTY_NAME_MARKERS:
        return ""
    return value.lower()


def pick(row: dict, *keys: str) -> str:
    for key in keys:
        if key in row and row[key] is not None:
            value = row[key]
            if isinstance(value, str):
                value = value.strip()
            if value != "":
                return str(value)
    return ""


def parse_planting_year(raw: str, max_year: int) -> int | None:
    value = normalize_whitespace(raw)
    if not value:
        return None
    year: int | None = None
    iso = re.match(r"^(\d{4})[-/]", value)
    slash = re.match(r"^\d{1,2}[-/]\d{1,2}[-/](\d{4})", value)
    if iso:
        year = int(iso.group(1))
    elif slash:
        year = int(slash.group(1))
    else:
        found = re.search(r"(\d{4})", value)
        if found:
            year = int(found.group(1))
    if year is None or year < 1800 or year > max_year:
        return None
    return year


def parse_quarter(quarter: str) -> tuple[int, int]:
    match = re.match(r"^(\d{4})_([1-4])T$", quarter)
    if not match:
        return (9999, 9)
    return (int(match.group(1)), int(match.group(2)))


def iter_zip_rows(path: Path):
    with zipfile.ZipFile(path) as archive:
        csv_names = [name for name in archive.namelist() if name.lower().endswith(".csv")]
        if not csv_names:
            raise RuntimeError(f"No CSV found in {path}")
        with archive.open(csv_names[0]) as raw_handle:
            text_handle = io.TextIOWrapper(raw_handle, encoding="utf-8-sig", newline="")
            reader = csv.DictReader(text_handle)
            for row in reader:
                yield row


def zip_columns(path: Path) -> list[str]:
    """Capçalera del CSV del ZIP (serveix per detectar l'esquema sense llegir files)."""
    with zipfile.ZipFile(path) as archive:
        csv_names = [name for name in archive.namelist() if name.lower().endswith(".csv")]
        if not csv_names:
            raise RuntimeError(f"No CSV found in {path}")
        with archive.open(csv_names[0]) as raw_handle:
            header = io.TextIOWrapper(raw_handle, encoding="utf-8-sig", newline="").readline()
    return next(csv.reader([header]), [])


def detect_schema(header_keys) -> str:
    """Detecta la variant d'esquema a partir de les capçaleres del CSV.

    - "antic": 2018–2020, camps en majúscules (CODI, NOM_CIENTIFIC...).
    - "intermedi": 2021_1T–2024_3T, camps en minúscules sense prefix `cat_`
      (codi, nom_cientific, nom_catala...).
    - "actual": 2024_4T endavant, camps amb prefix `cat_`
      (codi, cat_nom_cientific, cat_nom_catala...).
    """
    keys = set(header_keys)
    if "codi" not in keys:
        return "antic"
    if "cat_nom_cientific" in keys:
        return "actual"
    if "nom_cientific" in keys:
        return "intermedi"
    return "antic"


def canonical_fields(row: dict) -> dict:
    return {
        "codi": pick(row, "codi", "CODI"),
        "tipus": pick(row, "tipus_element", "TIPUS_ELEMENT"),
        "codi_barri": pick(row, "codi_barri", "CODI_BARRI").strip(),
        "nom_barri": pick(row, "nom_barri", "NOM_BARRI"),
        "codi_districte": pick(row, "codi_districte", "CODI_DISTRICTE").strip(),
        "nom_districte": pick(row, "nom_districte", "NOM_DISTRICTE"),
        "scientific": pick(
            row, "cat_nom_cientific", "nom_cientific", "NOM_CIENTIFIC"
        ),
        "catalan": pick(row, "cat_nom_catala", "nom_catala", "NOM_CATALA"),
        "castella": pick(row, "cat_nom_castella", "nom_castella", "NOM_CASTELLA"),
        "categoria": pick(row, "categoria_arbrat", "CATEGORIA_ARBRAT"),
        "data_plantacio": pick(row, "data_plantacio", "DATA_PLANTACIO"),
        "catalogacio": pick(row, "catalogacio", "CATALOGACIO"),
        "tipus_reg": pick(row, "tipus_reg", "TIPUS_REG"),
        "tipus_aigua": pick(row, "tipus_aigua", "TIPUS_AIGUA"),
        "x": pick(row, "x_etrs89", "X_ETRS89"),
        "y": pick(row, "y_etrs89", "Y_ETRS89"),
        "lat": pick(row, "latitud", "LATITUD_WGS84"),
        "lon": pick(row, "longitud", "LONGITUD_WGS84"),
    }


def iter_minimal_rows(path: Path):
    with path.open(encoding="utf-8", newline="") as handle:
        for values in csv.reader(handle, delimiter="\t"):
            yield dict(zip(MINIMAL_FIELDS, values))


def species_key(fields: dict, synonyms: dict[str, str]) -> tuple[str, str]:
    scientific = normalize_scientific(clean_taxon_name(fields["scientific"]))
    catalan = clean_taxon_name(fields["catalan"])
    if scientific:
        return synonyms.get(scientific, scientific), scientific
    fallback = normalize_scientific(catalan)
    if fallback:
        return f"cat:{fallback}", fallback
    return "desconeguda", "desconeguda"


def read_territory_from_geojson(path: Path):
    data = json.loads(path.read_text(encoding="utf-8"))
    district_names: dict[str, str] = {}
    barri_names: dict[str, str] = {}
    barris = []
    for feature in data.get("features", []):
        props = feature.get("properties") or {}
        geometry = feature.get("geometry") or {}
        if props.get("ID_CONJUNT") == "010412" or props.get("TIPUS_UA") == "DISTRICTE":
            code = str(props.get("DISTRICTE") or props.get("CODI_UA") or "").strip()
            if code:
                district_names[code] = normalize_whitespace(props.get("NOM") or "")
            continue
        if props.get("ID_CONJUNT") != "010413" and props.get("TIPUS_UA") != "BARRI":
            continue
        code_barri = str(props.get("BARRI") or props.get("CODI_UA") or "").strip()
        code_districte = str(props.get("DISTRICTE") or "").strip()
        name_barri = normalize_whitespace(props.get("NOM") or "")
        if code_barri and name_barri:
            barri_names[code_barri] = name_barri
        polygons = []
        geom_type = geometry.get("type")
        coordinates = geometry.get("coordinates") or []
        if geom_type == "Polygon":
            polygons = [coordinates]
        elif geom_type == "MultiPolygon":
            polygons = coordinates
        else:
            continue
        prepared = []
        for polygon in polygons:
            if not polygon or not polygon[0]:
                continue
            outer = polygon[0]
            holes = polygon[1:]
            xs = [point[0] for point in outer]
            ys = [point[1] for point in outer]
            prepared.append(
                {
                    "outer": outer,
                    "holes": holes,
                    "bbox": (min(xs), min(ys), max(xs), max(ys)),
                }
            )
        if prepared:
            barris.append(
                {
                    "codi_barri": code_barri,
                    "nom_barri": name_barri,
                    "codi_districte": code_districte,
                    "polygons": prepared,
                }
            )
    for barri in barris:
        barri["nom_barri"] = barri_names.get(barri["codi_barri"], barri["nom_barri"])
        barri["nom_districte"] = district_names.get(barri["codi_districte"], "")
    return {
        "barris": barris,
        "barri_names": barri_names,
        "district_names": district_names,
    }


def point_in_ring(x: float, y: float, ring: list) -> bool:
    inside = False
    count = len(ring)
    j = count - 1
    for i in range(count):
        xi, yi = ring[i][0], ring[i][1]
        xj, yj = ring[j][0], ring[j][1]
        if ((yi > y) != (yj > y)) and (
            x < (xj - xi) * (y - yi) / (yj - yi) + xi
        ):
            inside = not inside
        j = i
    return inside


def point_in_barri(lon: float, lat: float, barris: list) -> dict | None:
    for barri in barris:
        for polygon in barri["polygons"]:
            min_x, min_y, max_x, max_y = polygon["bbox"]
            if not (min_x <= lon <= max_x and min_y <= lat <= max_y):
                continue
            if point_in_ring(lon, lat, polygon["outer"]):
                if any(point_in_ring(lon, lat, hole) for hole in polygon["holes"]):
                    continue
                return barri
    return None


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--raw-dir", default=str(ROOT / "data-raw"))
    parser.add_argument("--out-dir", default=str(ROOT / "public" / "data"))
    parser.add_argument("--datasets", default=",".join(SCOPES))
    parser.add_argument(
        "--quarters", default="", help="Optional comma-separated filter e.g. 2018_1T,2026_3T"
    )
    parser.add_argument("--polygons", default=str(DEFAULT_POLYGONS_PATH))
    parser.add_argument("--no-spatial-join", action="store_true")
    parser.add_argument("--synonyms", default=str(DEFAULT_SYNONYMS_PATH))
    parser.add_argument("--markers", default=str(DEFAULT_MARKERS_PATH))
    parser.add_argument("--notes", default=str(DEFAULT_NOTES_PATH))
    args = parser.parse_args()

    raw_dir = Path(args.raw_dir)
    out_dir = Path(args.out_dir)
    synonyms = load_synonyms(Path(args.synonyms))
    species_markers = load_species_markers(Path(args.markers))
    species_notes = load_species_notes(Path(args.notes))
    selected_scopes = [scope.strip() for scope in args.datasets.split(",") if scope.strip()]
    quarter_filter = {
        quarter.strip() for quarter in args.quarters.split(",") if quarter.strip()
    }

    files: list[tuple[str, str, Path]] = []
    for scope in selected_scopes:
        scope_dir = raw_dir / scope
        if not scope_dir.exists():
            continue
        for path in sorted(scope_dir.glob("*.zip")):
            quarter = path.stem
            if not re.match(r"^\d{4}_[1-4]T$", quarter):
                continue
            if quarter_filter and quarter not in quarter_filter:
                continue
            files.append((scope, quarter, path))
    files.sort(key=lambda item: (parse_quarter(item[1]), SCOPES.index(item[0])))
    if not files:
        print(f"No cached inventory files found in {raw_dir}", file=sys.stderr)
        return 1

    polygons_path = Path(args.polygons)
    barris = []
    canonical_barri_names: dict[str, str] = {}
    canonical_district_names: dict[str, str] = {}
    if not args.no_spatial_join and polygons_path.exists():
        territory_reference = read_territory_from_geojson(polygons_path)
        barris = territory_reference["barris"]
        canonical_barri_names = territory_reference["barri_names"]
        canonical_district_names = territory_reference["district_names"]
        print(f"Loaded {len(barris)} barris from {polygons_path}")
    else:
        print("Spatial join disabled or polygon file not found", file=sys.stderr)

    # Noms de reserva si no hi ha cartografia oficial (els fitxers d'inventari
    # els porten en majúscules i amb variants entre trimestres).
    fallback_barri_names: dict[str, Counter] = defaultdict(Counter)
    fallback_district_names: dict[str, Counter] = defaultdict(Counter)

    all_quarters = sorted({quarter for _, quarter, _ in files}, key=parse_quarter)
    quarter_index = {quarter: idx for idx, quarter in enumerate(all_quarters)}
    scope_available = {scope: set() for scope in SCOPES}

    # Pass 1: territory mapping by codi from snapshots that carry barri/districte.
    # Els fitxers anteriors al 2021 no tenen aquestes columnes i es poden saltar.
    # De la resta es desa una fila mínima en TSV temporal perquè la Pass 2 no
    # hagi de tornar a descomprimir i parsejar els mateixos CSV.
    temp_dir_handle = tempfile.TemporaryDirectory(prefix="arbrat-build-")
    temp_dir = Path(temp_dir_handle.name)
    temp_files: dict[tuple[str, str], Path] = {}
    raw_rows_by_file: dict[tuple[str, str], int] = {}
    codi_territory: dict[str, tuple[str, str]] = {}
    print("Pass 1: mapping codi -> territory")
    for scope, quarter, path in files:
        columns = set(zip_columns(path))
        if not (columns & {"codi_barri", "CODI_BARRI", "codi_districte", "CODI_DISTRICTE"}):
            raw_rows_by_file[(scope, quarter)] = sum(1 for _ in iter_zip_rows(path))
            continue
        temp_path = temp_dir / f"{scope}_{quarter}.tsv"
        temp_files[(scope, quarter)] = temp_path
        raw_rows = 0
        with temp_path.open("w", encoding="utf-8", newline="") as temp_handle:
            writer = csv.writer(temp_handle, delimiter="\t", lineterminator="\n")
            for row in iter_zip_rows(path):
                raw_rows += 1
                fields = canonical_fields(row)
                writer.writerow([fields[name] for name in MINIMAL_FIELDS])
                codi = fields["codi"]
                cb, cd = fields["codi_barri"], fields["codi_districte"]
                if not codi or not (cb or cd):
                    continue
                existing = codi_territory.get(codi)
                if existing is None:
                    codi_territory[codi] = (cb, cd)
                elif (cb and cd) and not (existing[0] and existing[1]):
                    codi_territory[codi] = (cb, cd)
                elif cb and not existing[0]:
                    codi_territory[codi] = (cb, existing[1])
                elif cd and not existing[1]:
                    codi_territory[codi] = (existing[0], cd)
        raw_rows_by_file[(scope, quarter)] = raw_rows
    print(f"  {len(codi_territory)} codis with territory")

    scope_counts: dict[tuple[str, str], int] = Counter()
    species_counts: dict[tuple[str, str], Counter] = defaultdict(Counter)
    territory_counts: dict[tuple[str, str], dict[tuple[str, str], Counter]] = defaultdict(
        lambda: defaultdict(Counter)
    )
    provenance: dict[tuple[str, str], Counter] = defaultdict(Counter)
    species_meta: dict[str, dict] = {}
    quality_files = []
    planting_quarter = all_quarters[-1]
    planting_year_limit = int(planting_quarter[:4])
    planting_years: dict[str, Counter] = defaultdict(Counter)
    planting_missing: Counter = Counter()

    print("Pass 2: aggregating")
    for scope, quarter, path in files:
        scope_available[scope].add(quarter)
        rows_read = 0
        missing_species = 0
        schema_counts: Counter = Counter()
        file_schema = detect_schema(zip_columns(path))
        spatial_checks = 0
        spatial_cache: dict[tuple[str, str], tuple[str, str] | None] = {}
        temp_path = temp_files.get((scope, quarter))
        row_source = (
            iter_minimal_rows(temp_path)
            if temp_path is not None
            else (canonical_fields(row) for row in iter_zip_rows(path))
        )
        for fields in row_source:
            rows_read += 1
            schema_counts[file_schema] += 1
            key, _ = species_key(fields, synonyms)
            if key == "desconeguda":
                missing_species += 1
            meta = species_meta.setdefault(
                key,
                {"scientific": "", "catalan": "", "scientific_exact": False},
            )
            marker = species_markers.get(key)
            if marker and "marker" not in meta:
                meta["marker"] = marker
            scientific = clean_taxon_name(fields["scientific"])
            catalan = clean_taxon_name(fields["catalan"])
            if scientific:
                exact = normalize_scientific(scientific) == key
                if exact:
                    if not meta["scientific_exact"]:
                        meta["scientific"] = scientific
                        meta["scientific_exact"] = True
                elif not meta["scientific_exact"] and not meta["scientific"]:
                    meta["scientific"] = scientific
            if catalan:
                meta["catalan"] = catalan

            species_counts[(scope, quarter)][key] += 1
            scope_counts[(scope, quarter)] += 1
            if quarter == planting_quarter:
                planting_year = parse_planting_year(
                    fields["data_plantacio"], planting_year_limit
                )
                if planting_year is None:
                    planting_missing[key] += 1
                else:
                    planting_years[key][planting_year] += 1

            cb = fields["codi_barri"]
            cd = fields["codi_districte"]
            territory_provenance = "inventari"
            if not cb or not cd:
                from_codi = codi_territory.get(fields["codi"])
                if from_codi and (from_codi[0] or from_codi[1]):
                    cb = cb or from_codi[0]
                    cd = cd or from_codi[1]
                    territory_provenance = "heretat_codi"
                elif barris and fields["lat"] and fields["lon"]:
                    try:
                        lat = float(fields["lat"])
                        lon = float(fields["lon"])
                    except (TypeError, ValueError):
                        lat = lon = None
                    if valid_lat_lon(lat, lon):
                        cache_key = (f"{lat:.6f}", f"{lon:.6f}")
                        if cache_key not in spatial_cache:
                            found = point_in_barri(lon, lat, barris)
                            spatial_cache[cache_key] = (
                                (found["codi_barri"], found["codi_districte"])
                                if found
                                else None
                            )
                            spatial_checks += 1
                        found_territory = spatial_cache[cache_key]
                        if found_territory:
                            cb, cd = found_territory
                            territory_provenance = "spatial_join"
                if territory_provenance == "inventari":
                    territory_provenance = "desconegut"

            if cb and fields["nom_barri"]:
                normalized = normalize_whitespace(fields["nom_barri"])
                fallback_barri_names[cb][normalized] += 1
            if cd and fields["nom_districte"]:
                normalized = normalize_whitespace(fields["nom_districte"])
                fallback_district_names[cd][normalized] += 1

            provenance[(scope, quarter)][territory_provenance] += 1
            territory_counts[(scope, quarter)][(cb, cd)][key] += 1

        quality_files.append(
            {
                "scope": scope,
                "quarter": quarter,
                "file": str(path.relative_to(ROOT)) if path.is_relative_to(ROOT) else str(path),
                "schema": file_schema,
                "rows_read": rows_read,
                "schema_rows": dict(schema_counts),
                "missing_species": missing_species,
                "spatial_lookups": spatial_checks,
                "provenance": dict(provenance[(scope, quarter)]),
            }
        )
        print(f"  {scope:5s} {quarter}: {rows_read:,} rows (schema {file_schema})")

    temp_dir_handle.cleanup()

    out_dir.mkdir(parents=True, exist_ok=True)

    latest_quarter = all_quarters[-1]
    latest_total_city = sum(
        scope_counts[(scope, latest_quarter)]
        for scope in SCOPES
        if latest_quarter in scope_available[scope]
    )

    # scope_timeseries.json
    scope_timeseries = {
        "meta": {
            "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "quarters": all_quarters,
            "scopes": {scope: SCOPE_LABELS[scope] for scope in SCOPES},
            "latest_quarter": latest_quarter,
            "total_city": latest_total_city,
            "note": "Recompte de registres per àmbit i trimestre; null = trimestre no disponible per a aquell àmbit. total_city = suma dels àmbits disponibles a latest_quarter.",
        },
        "quarters": all_quarters,
        "scopes": {
            scope: {
                "label": SCOPE_LABELS[scope],
                "values": [
                    scope_counts[(scope, quarter)]
                    if quarter in scope_available[scope]
                    else None
                    for quarter in all_quarters
                ],
            }
            for scope in SCOPES
        },
    }

    # species_timeseries.json
    species_keys = sorted(species_meta)
    species_index = {key: idx for idx, key in enumerate(species_keys)}
    species_series = {
        key: [[0] * len(all_quarters) for _ in SCOPES] for key in species_keys
    }
    scope_pos = {scope: idx for idx, scope in enumerate(SCOPES)}
    for (scope, quarter), counts in species_counts.items():
        q_idx = quarter_index[quarter]
        s_idx = scope_pos[scope]
        for key, count in counts.items():
            species_series[key][s_idx][q_idx] = count
    species_payload = {}
    for key in species_keys:
        meta = species_meta[key]
        arrays = {}
        total = [0] * len(all_quarters)
        for scope_pos_idx, scope in enumerate(SCOPES):
            values = []
            for q_idx, quarter in enumerate(all_quarters):
                if quarter in scope_available[scope]:
                    value = species_series[key][scope_pos_idx][q_idx]
                    values.append(value)
                    total[q_idx] += value
                else:
                    values.append(None)
            arrays[scope] = values
        arrays["total"] = total
        scientific = meta["scientific"]
        if not meta.get("scientific_exact"):
            scientific = scientific_display_from_key(key) or scientific
        entry = {
            "scientific": scientific,
            "catalan": meta["catalan"],
            "values": arrays,
        }
        if meta.get("marker"):
            entry["marker"] = meta["marker"]
        note = species_notes.get(key)
        if note:
            entry["note"] = note["note"]
            if note["breaks"]:
                entry["breaks"] = note["breaks"]
        species_payload[key] = entry
    species_planting_payload = {}
    planting_known_total = 0
    planting_missing_total = 0
    for key in species_keys:
        years = planting_years.get(key, Counter())
        known = sum(years.values())
        missing = planting_missing.get(key, 0)
        planting_known_total += known
        planting_missing_total += missing
        species_planting_payload[key] = {
            "years": {str(year): years[year] for year in sorted(years)},
            "known": known,
            "missing": missing,
        }
    species_planting = {
        "meta": {
            "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "quarter": planting_quarter,
            "age_reference_year": planting_year_limit,
            "note": "Recompte d'exemplars per any de plantació declarat a l'últim trimestre comú; dates buides o no vàlides comptades com a no informades. Edat estimada = any de referència - any de plantació.",
            "known_total": planting_known_total,
            "missing_total": planting_missing_total,
        },
        "species": species_planting_payload,
    }

    marker_keys = [key for key in species_keys if species_meta[key].get("marker")]
    species_timeseries = {
        "meta": {
            "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "quarters": all_quarters,
            "scopes": {scope: SCOPE_LABELS[scope] for scope in SCOPES},
            "markers": {key: species_meta[key]["marker"] for key in marker_keys},
            "note": "Valors alineats amb quarters; null = àmbit no disponible aquell trimestre. Els valors amb marker són marcadors o proves de l'inventari i no espècies reals.",
        },
        "quarters": all_quarters,
        "species": species_payload,
    }

    import build_origin

    species_origin, species_origin_summary = build_origin.build_origin_payload(
        species_payload, all_quarters
    )

    # territory_timeseries.json (compact rows)
    def resolve_name(code, canonical, fallback):
        if not code:
            return "Desconegut"
        if canonical.get(code):
            return canonical[code]
        if fallback.get(code):
            return fallback[code].most_common(1)[0][0]
        return f"Codi {code}"

    territory_catalog = []
    territory_lookup: dict[tuple[str, str, str], int] = {}
    rows_t: list[int] = []
    rows_q: list[int] = []
    rows_s: list[int] = []
    rows_n: list[int] = []
    for (scope, quarter), territories in sorted(
        territory_counts.items(),
        key=lambda item: (
            SCOPES.index(item[0][0]),
            quarter_index[item[0][1]],
        ),
    ):
        q_idx = quarter_index[quarter]
        for (cb, cd), counts in territories.items():
            key_t = (scope, cb, cd)
            if key_t not in territory_lookup:
                territory_lookup[key_t] = len(territory_catalog)
                territory_catalog.append(
                    {
                        "scope": scope,
                        "codi_barri": cb,
                        "nom_barri": resolve_name(
                            cb, canonical_barri_names, fallback_barri_names
                        ),
                        "codi_districte": cd,
                        "nom_districte": resolve_name(
                            cd, canonical_district_names, fallback_district_names
                        ),
                    }
                )
            t_idx = territory_lookup[key_t]
            for s_idx, count in sorted(
                (species_index[key], count) for key, count in counts.items()
            ):
                rows_t.append(t_idx)
                rows_q.append(q_idx)
                rows_s.append(s_idx)
                rows_n.append(count)
    territory_timeseries = {
        "meta": {
            "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "quarters": all_quarters,
            "scopes": {scope: SCOPE_LABELS[scope] for scope in SCOPES},
            "species_index": species_keys,
            "marker_species": marker_keys,
            "columns": ["territory_idx", "quarter_idx", "species_idx", "count"],
            "note": "Columnes paral·leles (rows_t, rows_q, rows_s, rows_n), ordenades per territori, trimestre i espècie. Territori pre-2021 derivat per herència de codi o spatial join; noms oficials presos de la cartografia si està disponible; veure quality_report.json.",
        },
        "territories": territory_catalog,
        "rows_t": rows_t,
        "rows_q": rows_q,
        "rows_s": rows_s,
        "rows_n": rows_n,
    }

    # territories.json (catàleg lleuger per als selectors)
    territory_barris: dict[str, dict] = {}
    territory_districtes: dict[str, str] = {}
    for item in territory_catalog:
        district_code = item["codi_districte"]
        barri_code = item["codi_barri"]
        if not re.fullmatch(r"\d{2}", district_code or ""):
            continue
        if item["nom_districte"] and item["nom_districte"].lower() not in ("none", "desconegut"):
            territory_districtes.setdefault(district_code, item["nom_districte"])
        if not re.fullmatch(r"\d{2}", barri_code or ""):
            continue
        if (item["nom_barri"] or "").lower() in ("none", "desconegut", ""):
            continue
        territory_barris.setdefault(
            barri_code,
            {
                "codi": barri_code,
                "nom": item["nom_barri"],
                "codi_districte": district_code,
                "nom_districte": item["nom_districte"],
            },
        )
    territories_catalog = {
        "districtes": [
            {"codi": code, "nom": territory_districtes[code]}
            for code in sorted(territory_districtes)
        ],
        "barris": [territory_barris[code] for code in sorted(territory_barris)],
    }

    # quality_report.json
    validation = []
    for item in quality_files:
        scope, quarter = item["scope"], item["quarter"]
        raw_rows = raw_rows_by_file[(scope, quarter)]
        scope_count = scope_counts.get((scope, quarter), 0)
        species_sum = sum(species_counts.get((scope, quarter), Counter()).values())
        territory_sum = sum(
            sum(counts.values())
            for counts in territory_counts.get((scope, quarter), {}).values()
        )
        validation.append(
            {
                "scope": scope,
                "quarter": quarter,
                "raw_rows": raw_rows,
                "rows_read": item["rows_read"],
                "scope_count": scope_count,
                "species_sum": species_sum,
                "territory_sum": territory_sum,
                "ok": raw_rows == item["rows_read"] == scope_count == species_sum == territory_sum,
            }
        )
    provenance_totals: Counter = Counter()
    files_by_schema: Counter = Counter()
    scopes_summary = {}
    for scope in SCOPES:
        scope_quarters = [q for q in all_quarters if q in scope_available[scope]]
        if not scope_quarters:
            continue
        totals = [scope_counts[(scope, q)] for q in scope_quarters]
        scopes_summary[scope] = {
            "label": SCOPE_LABELS[scope],
            "quarters_available": len(scope_quarters),
            "first_quarter": scope_quarters[0],
            "last_quarter": scope_quarters[-1],
            "latest_count": totals[-1],
            "total_rows": sum(totals),
        }
    for item in quality_files:
        files_by_schema[item["schema"]] += 1
        for name, count in item["provenance"].items():
            provenance_totals[name] += count

    total_rows_all = sum(item["rows_read"] for item in quality_files)
    unknown_species_total = sum(
        count
        for counts in species_counts.values()
        for key, count in counts.items()
        if key == "desconeguda"
    )
    unknown_species_ratio = (
        unknown_species_total / total_rows_all if total_rows_all else 0.0
    )
    counts_valid = all(item["ok"] for item in validation)
    species_coverage_ok = unknown_species_ratio <= 0.005
    planting_rows_total = planting_known_total + planting_missing_total
    marker_by_name = {
        key: sum(counts.get(key, 0) for counts in species_counts.values())
        for key in marker_keys
    }
    marker_total_rows = sum(marker_by_name.values())
    marker_latest_rows = sum(
        species_counts.get((scope, planting_quarter), Counter()).get(key, 0)
        for scope in SCOPES
        for key in marker_keys
    )
    real_species_keys = [key for key in species_keys if key not in set(marker_keys)]
    temporal_swaps = detect_temporal_swaps(species_payload, all_quarters)
    quality_report = {
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "files": quality_files,
        "validation": validation,
        "counts_valid": counts_valid,
        "species_coverage_ok": species_coverage_ok,
        "all_valid": counts_valid and species_coverage_ok,
        "species_count": len(real_species_keys),
        "species_markers": {
            "count": len(marker_keys),
            "names": marker_keys,
            "total_rows": marker_total_rows,
            "latest_quarter": planting_quarter,
            "latest_quarter_rows": marker_latest_rows,
            "by_name": marker_by_name,
        },
        "unknown_species_total": unknown_species_total,
        "unknown_species_ratio": round(unknown_species_ratio, 6),
        "files_by_schema": dict(files_by_schema),
        "scopes": scopes_summary,
        "territories_count": len(territory_catalog),
        "provenance_totals": dict(provenance_totals),
        "planting_dates": {
            "quarter": planting_quarter,
            "known_total": planting_known_total,
            "missing_total": planting_missing_total,
            "known_ratio": round(
                planting_known_total / planting_rows_total if planting_rows_total else 0.0,
                6,
            ),
            "latest_total": latest_total_city,
        },
        "species_origin": species_origin_summary,
        "species_temporal_swaps": {
            "note": "Parells d'espècies del mateix gènere o nom català que intercanvien recomptes entre trimestres (una cau a <=20% i l'altra puja des de 0 amb un saldo similar). Llista per a revisió manual; no implica cap fusió automàtica.",
            "count": len(temporal_swaps),
            "candidates": temporal_swaps,
        },
    }

    if not quality_report["all_valid"]:
        if not counts_valid:
            print(
                "VALIDATION FAILED: totals mismatch between raw files, species and territories; "
                "see validation details below",
                file=sys.stderr,
            )
            for item in validation:
                if not item["ok"]:
                    print(f"  {item}", file=sys.stderr)
        if not species_coverage_ok:
            print(
                f"VALIDATION FAILED: {unknown_species_total:,} rows ({unknown_species_ratio:.2%}) "
                "without a recognisable species; see quality_report.json",
                file=sys.stderr,
            )
        return 2

    def write_json(name: str, payload: dict) -> None:
        path = out_dir / name
        path.write_text(
            json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n",
            encoding="utf-8",
        )
        shown = str(path.relative_to(ROOT)) if path.is_relative_to(ROOT) else str(path)
        print(f"Wrote {shown} ({path.stat().st_size / 1024:.1f} KiB)")

    write_json("scope_timeseries.json", scope_timeseries)
    write_json("species_timeseries.json", species_timeseries)
    write_json("species_planting.json", species_planting)
    write_json("species_origin.json", species_origin)
    write_json("territory_timeseries.json", territory_timeseries)
    write_json("territories.json", territories_catalog)
    write_json("quality_report.json", quality_report)

    diversity_script = ROOT / "pipeline" / "build_diversity.py"
    if diversity_script.exists():
        import build_diversity

        rc = build_diversity.main(["--data-dir", str(out_dir), "--out-dir", str(out_dir)])
        if rc not in (0, None):
            print(f"build_diversity failed with exit code {rc}", file=sys.stderr)
            return rc

    notables_script = ROOT / "pipeline" / "build_notables.py"
    if notables_script.exists():
        import build_notables

        rc = build_notables.main(["--raw-dir", str(raw_dir), "--out-dir", str(out_dir)])
        if rc not in (0, None):
            print(f"build_notables failed with exit code {rc}", file=sys.stderr)
            return rc

    metrics_script = ROOT / "pipeline" / "build_territory_metrics.py"
    population_ref = ROOT / "dades" / "pad_mdbas_2026.csv"
    if metrics_script.exists() and population_ref.exists():
        import build_territory_metrics

        rc = build_territory_metrics.main(
            ["--data-dir", str(out_dir), "--ref-dir", str(ROOT / "dades")]
        )
        if rc not in (0, None):
            print(f"build_territory_metrics failed with exit code {rc}", file=sys.stderr)
            return rc
    else:
        print(
            "Skipping territory metrics: cal `pipeline/fetch_reference.py` per tenir "
            "`dades/pad_mdbas_2026.csv`"
        )

    green_script = ROOT / "pipeline" / "build_green.py"
    green_refs = ROOT / "dades" / "pev_parcs_od.gpkg"
    if green_script.exists() and green_refs.exists() and population_ref.exists():
        import build_green

        rc = build_green.main(
            ["--data-dir", str(out_dir), "--ref-dir", str(ROOT / "dades")]
        )
        if rc not in (0, None):
            print(f"build_green failed with exit code {rc}", file=sys.stderr)
            return rc
    else:
        print(
            "Skipping green metrics: cal `pipeline/fetch_reference.py` per tenir "
            "`dades/pev_parcs_od.gpkg`"
        )

    proximity_script = ROOT / "pipeline" / "build_proximity.py"
    proximity_refs = [
        ROOT / "dades" / f"pev_risc_{group}_od.gpkg"
        for group in ("0-4", "5-14", "15-19", "20-34", "35-74", "75")
    ]
    age_population_ref = ROOT / "dades" / "pad_mdbas_edat_2018.csv"
    if (
        proximity_script.exists()
        and all(path.exists() for path in proximity_refs)
        and age_population_ref.exists()
    ):
        import build_proximity

        rc = build_proximity.main(
            ["--data-dir", str(out_dir), "--ref-dir", str(ROOT / "dades")]
        )
        if rc not in (0, None):
            print(f"build_proximity failed with exit code {rc}", file=sys.stderr)
            return rc
    else:
        print(
            "Skipping proximity metrics: cal `pipeline/fetch_reference.py` per tenir "
            "els sis GPKG de proximitat i el padró 2018 per edat"
        )

    drought_script = ROOT / "pipeline" / "build_drought.py"
    precipitation_ref = ROOT / "dades" / "precipitacio_hist_bcn.csv"
    temperature_ref = ROOT / "dades" / "temperatures_hist_bcn.csv"
    if (
        drought_script.exists()
        and precipitation_ref.exists()
        and temperature_ref.exists()
    ):
        import build_drought

        rc = build_drought.main(
            [
                "--data-dir",
                str(out_dir),
                "--ref-dir",
                str(ROOT / "dades"),
                "--out-dir",
                str(out_dir),
            ]
        )
        if rc not in (0, None):
            print(f"build_drought failed with exit code {rc}", file=sys.stderr)
            return rc
    else:
        print(
            "Skipping drought metrics: cal `pipeline/fetch_reference.py` per tenir "
            "les sèries de precipitació i temperatura"
        )

    air_noise_script = ROOT / "pipeline" / "build_air_noise.py"
    air_noise_refs = [
        ROOT / "dades" / "aire_tramer_no2_2024.gpkg",
        ROOT / "dades" / "aire_tramer_pm10_2024.gpkg",
        ROOT / "dades" / "aire_tramer_pm25_2024.gpkg",
        ROOT / "dades" / "soroll_poblacio_barris_2022.csv",
        ROOT / "dades" / "soroll_poblacio_districtes_2022.csv",
        ROOT / "dades" / "soroll_poblacio_ciutat_2022.csv",
        ROOT / "dades" / "aforaments_descripcio_2025.csv",
        ROOT / "dades" / "aforaments_detall_2025.csv",
        ROOT / "dades" / "pad_mdbas_2022.csv",
    ]
    if air_noise_script.exists() and all(path.exists() for path in air_noise_refs):
        import build_air_noise

        rc = build_air_noise.main(
            ["--data-dir", str(out_dir), "--ref-dir", str(ROOT / "dades")]
        )
        if rc not in (0, None):
            print(f"build_air_noise failed with exit code {rc}", file=sys.stderr)
            return rc
    else:
        print(
            "Skipping air/noise metrics: cal `pipeline/fetch_reference.py` per tenir "
            "els mapes de qualitat de l'aire, el soroll, els aforaments i el padró 2022"
        )

    replacements_script = ROOT / "pipeline" / "build_replacements.py"
    viari_raw = raw_dir / "viari"
    if replacements_script.exists() and viari_raw.exists() and any(viari_raw.glob("*.zip")):
        import build_replacements

        rc = build_replacements.main(["--raw-dir", str(raw_dir), "--out-dir", str(out_dir)])
        if rc not in (0, None):
            print(f"build_replacements failed with exit code {rc}", file=sys.stderr)
            return rc
    else:
        print("Skipping replacements: calen els ZIP de `data-raw/viari/`")

    print("Validation OK")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
