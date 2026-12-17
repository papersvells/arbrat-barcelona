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
import re
import sys
import unicodedata
import zipfile
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SCOPES = ("viari", "zona", "parcs")
SCOPE_LABELS = {"viari": "Viari", "zona": "Zona", "parcs": "Parcs"}
DEFAULT_SYNONYMS_PATH = ROOT / "pipeline" / "species_synonyms.json"
DEFAULT_POLYGONS_PATH = ROOT / "dades" / "unitats_admin_poligons.json"


def load_synonyms(path: Path) -> dict[str, str]:
    if not path.exists():
        return {}
    data = json.loads(path.read_text(encoding="utf-8"))
    return {normalize_whitespace(k).lower(): normalize_whitespace(v).lower() for k, v in data.items()}


def normalize_whitespace(value: str) -> str:
    return re.sub(r"\s+", " ", (value or "").strip())


def normalize_scientific(raw: str) -> str:
    value = unicodedata.normalize("NFC", raw or "").strip()
    if not value or value in {"-", "—", "N/A", "NA"}:
        return ""
    value = value.replace("×", "x")
    value = normalize_whitespace(value).lower()
    return value


def pick(row: dict, *keys: str) -> str:
    for key in keys:
        if key in row and row[key] is not None:
            value = row[key]
            if isinstance(value, str):
                value = value.strip()
            if value != "":
                return str(value)
    return ""


def parse_quarter(quarter: str) -> tuple[int, int]:
    match = re.match(r"^(\d{4})_(\d)T$", quarter)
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


def canonical_fields(row: dict) -> dict:
    return {
        "codi": pick(row, "codi", "CODI"),
        "tipus": pick(row, "tipus_element", "TIPUS_ELEMENT"),
        "codi_barri": pick(row, "codi_barri", "CODI_BARRI"),
        "nom_barri": pick(row, "nom_barri", "NOM_BARRI"),
        "codi_districte": pick(row, "codi_districte", "CODI_DISTRICTE"),
        "nom_districte": pick(row, "nom_districte", "NOM_DISTRICTE"),
        "scientific": pick(row, "cat_nom_cientific", "NOM_CIENTIFIC"),
        "catalan": pick(row, "cat_nom_catala", "NOM_CATALA"),
        "castella": pick(row, "cat_nom_castella", "NOM_CASTELLA"),
        "categoria": pick(row, "categoria_arbrat", "CATEGORIA_ARBRAT"),
        "data_plantacio": pick(row, "data_plantacio", "DATA_PLANTACIO"),
        "catalogacio": pick(row, "catalogacio", "CATALOGACIO"),
        "x": pick(row, "x_etrs89", "X_ETRS89"),
        "y": pick(row, "y_etrs89", "Y_ETRS89"),
        "lat": pick(row, "latitud", "LATITUD_WGS84"),
        "lon": pick(row, "longitud", "LONGITUD_WGS84"),
    }


def species_key(fields: dict, synonyms: dict[str, str]) -> tuple[str, str]:
    scientific = normalize_scientific(fields["scientific"])
    catalan = normalize_whitespace(fields["catalan"])
    if scientific:
        return synonyms.get(scientific, scientific), scientific
    fallback = normalize_scientific(catalan)
    if fallback:
        return f"cat:{fallback}", fallback
    return "desconeguda", "desconeguda"


def read_territory_from_geojson(path: Path):
    data = json.loads(path.read_text(encoding="utf-8"))
    district_names: dict[str, str] = {}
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
            if not polygon:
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
        barri["nom_districte"] = district_names.get(barri["codi_districte"], "")
    return barris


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
    args = parser.parse_args()

    raw_dir = Path(args.raw_dir)
    out_dir = Path(args.out_dir)
    synonyms = load_synonyms(Path(args.synonyms))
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
            if not re.match(r"^\d{4}_\dT$", quarter):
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
    if not args.no_spatial_join and polygons_path.exists():
        barris = read_territory_from_geojson(polygons_path)
        print(f"Loaded {len(barris)} barris from {polygons_path}")
    else:
        print("Spatial join disabled or polygon file not found", file=sys.stderr)

    all_quarters = sorted({quarter for _, quarter, _ in files}, key=parse_quarter)
    quarter_index = {quarter: idx for idx, quarter in enumerate(all_quarters)}
    scope_available = {scope: set() for scope in SCOPES}

    # Pass 1: territory mapping by codi from snapshots that carry barri/districte.
    codi_territory: dict[str, tuple[str, str, str, str]] = {}
    print("Pass 1: mapping codi -> territory")
    for scope, quarter, path in files:
        for row in iter_zip_rows(path):
            fields = canonical_fields(row)
            codi = fields["codi"]
            if not codi or not fields["codi_barri"] and not fields["codi_districte"]:
                continue
            existing = codi_territory.get(codi)
            if existing is None or (
                fields["codi_barri"] and not existing[0]
            ) or (
                fields["nom_barri"] and not existing[1]
            ):
                codi_territory[codi] = (
                    fields["codi_barri"],
                    fields["nom_barri"],
                    fields["codi_districte"],
                    fields["nom_districte"],
                )
    print(f"  {len(codi_territory)} codis with territory")

    scope_counts: dict[tuple[str, str], int] = Counter()
    species_counts: dict[tuple[str, str], Counter] = defaultdict(Counter)
    territory_counts: dict[tuple[str, str], dict[tuple[str, str, str, str], Counter]] = defaultdict(
        lambda: defaultdict(Counter)
    )
    provenance: dict[tuple[str, str], Counter] = defaultdict(Counter)
    species_meta: dict[str, dict] = {}
    quality_files = []

    print("Pass 2: aggregating")
    for scope, quarter, path in files:
        scope_available[scope].add(quarter)
        rows_read = 0
        missing_species = 0
        old_schema = 0
        new_schema = 0
        spatial_checks = 0
        spatial_cache: dict[tuple[str, str], tuple[str, str, str, str] | None] = {}
        for row in iter_zip_rows(path):
            rows_read += 1
            if "codi" in row and "cat_nom_cientific" in row:
                new_schema += 1
            else:
                old_schema += 1
            fields = canonical_fields(row)
            key, _ = species_key(fields, synonyms)
            if key == "desconeguda":
                missing_species += 1
            meta = species_meta.setdefault(
                key,
                {"scientific": "", "catalan": "", "castella": ""},
            )
            if fields["scientific"]:
                meta["scientific"] = normalize_whitespace(fields["scientific"])
            if fields["catalan"] and fields["catalan"] not in {"-", "—"}:
                meta["catalan"] = normalize_whitespace(fields["catalan"])
            if fields["castella"] and fields["castella"] not in {"-", "—"}:
                meta["castella"] = normalize_whitespace(fields["castella"])

            species_counts[(scope, quarter)][key] += 1
            scope_counts[(scope, quarter)] += 1

            territory = (
                fields["codi_barri"],
                fields["nom_barri"],
                fields["codi_districte"],
                fields["nom_districte"],
            )
            territory_provenance = "inventari"
            if not territory[0] or not territory[2]:
                from_codi = codi_territory.get(fields["codi"])
                if from_codi and (from_codi[0] or from_codi[2]):
                    territory = from_codi
                    territory_provenance = "heretat_codi"
                elif barris and fields["lat"] and fields["lon"]:
                    try:
                        lat = float(fields["lat"])
                        lon = float(fields["lon"])
                    except ValueError:
                        lat = lon = None
                    if lat is not None and lon is not None:
                        cache_key = (f"{lat:.6f}", f"{lon:.6f}")
                        if cache_key not in spatial_cache:
                            found = point_in_barri(lon, lat, barris)
                            spatial_cache[cache_key] = (
                                (
                                    found["codi_barri"],
                                    found["nom_barri"],
                                    found["codi_districte"],
                                    found["nom_districte"],
                                )
                                if found
                                else None
                            )
                            spatial_checks += 1
                        found_territory = spatial_cache[cache_key]
                        if found_territory:
                            territory = found_territory
                            territory_provenance = "spatial_join"
                if territory_provenance == "inventari":
                    territory_provenance = "desconegut"
                    territory = (
                        territory[0] or "",
                        territory[1] or "Desconegut",
                        territory[2] or "",
                        territory[3] or "Desconegut",
                    )
            provenance[(scope, quarter)][territory_provenance] += 1
            territory_counts[(scope, quarter)][territory][key] += 1

        scope_counts[(scope, quarter)] += 0
        quality_files.append(
            {
                "scope": scope,
                "quarter": quarter,
                "file": str(path.relative_to(ROOT)) if path.is_relative_to(ROOT) else str(path),
                "rows_read": rows_read,
                "old_schema_rows": old_schema,
                "new_schema_rows": new_schema,
                "missing_species": missing_species,
                "spatial_lookups": spatial_checks,
                "provenance": dict(provenance[(scope, quarter)]),
            }
        )
        print(f"  {scope:5s} {quarter}: {rows_read:,} rows ({old_schema} old, {new_schema} new)")

    out_dir.mkdir(parents=True, exist_ok=True)

    # scope_timeseries.json
    scope_timeseries = {
        "meta": {
            "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "quarters": all_quarters,
            "scopes": {scope: SCOPE_LABELS[scope] for scope in SCOPES},
            "total_city": 222272,
            "note": "Recompte de registres per àmbit i trimestre; null = trimestre no disponible per a aquell àmbit.",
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
        species_payload[key] = {
            "scientific": meta["scientific"],
            "catalan": meta["catalan"],
            "castella": meta["castella"],
            "values": arrays,
        }
    species_timeseries = {
        "meta": {
            "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "quarters": all_quarters,
            "scopes": {scope: SCOPE_LABELS[scope] for scope in SCOPES},
            "note": "Valors alineats amb quarters; null = àmbit no disponible aquell trimestre.",
        },
        "quarters": all_quarters,
        "species": species_payload,
    }

    # territory_timeseries.json (compact rows)
    territory_catalog = []
    territory_lookup: dict[tuple[str, str, str, str], int] = {}
    rows = []
    for (scope, quarter), territories in sorted(
        territory_counts.items(),
        key=lambda item: (
            SCOPES.index(item[0][0]),
            quarter_index[item[0][1]],
        ),
    ):
        q_idx = quarter_index[quarter]
        for territory, counts in territories.items():
            key_t = (scope, *territory)
            if key_t not in territory_lookup:
                territory_lookup[key_t] = len(territory_catalog)
                territory_catalog.append(
                    {
                        "scope": scope,
                        "codi_barri": territory[0],
                        "nom_barri": territory[1],
                        "codi_districte": territory[2],
                        "nom_districte": territory[3],
                    }
                )
            t_idx = territory_lookup[key_t]
            for key, count in counts.items():
                rows.append([t_idx, q_idx, species_index[key], count])
    territory_timeseries = {
        "meta": {
            "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "quarters": all_quarters,
            "scopes": {scope: SCOPE_LABELS[scope] for scope in SCOPES},
            "species_index": species_keys,
            "columns": ["territory_idx", "quarter_idx", "species_idx", "count"],
            "note": "Territori pre-2021 derivat per herència de codi o spatial join; veure quality_report.json.",
        },
        "territories": territory_catalog,
        "rows": rows,
    }

    # quality_report.json
    validation = []
    for (scope, quarter), raw_count in sorted(
        scope_counts.items(), key=lambda item: (SCOPES.index(item[0][0]), quarter_index[item[0][1]])
    ):
        species_sum = sum(species_counts[(scope, quarter)].values())
        territory_sum = sum(
            sum(counts.values()) for counts in territory_counts[(scope, quarter)].values()
        )
        validation.append(
            {
                "scope": scope,
                "quarter": quarter,
                "scope_count": raw_count,
                "species_sum": species_sum,
                "territory_sum": territory_sum,
                "ok": raw_count == species_sum == territory_sum,
            }
        )
    quality_report = {
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "files": quality_files,
        "validation": validation,
        "all_valid": all(item["ok"] for item in validation),
        "species_count": len(species_keys),
        "unknown_species_total": sum(
            count
            for counts in species_counts.values()
            for key, count in counts.items()
            if key == "desconeguda"
        ),
    }

    def write_json(name: str, payload: dict) -> None:
        path = out_dir / name
        path.write_text(
            json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n",
            encoding="utf-8",
        )
        print(f"Wrote {path.relative_to(ROOT)} ({path.stat().st_size / 1024:.1f} KiB)")

    write_json("scope_timeseries.json", scope_timeseries)
    write_json("species_timeseries.json", species_timeseries)
    write_json("territory_timeseries.json", territory_timeseries)
    write_json("quality_report.json", quality_report)

    if not quality_report["all_valid"]:
        print("VALIDATION FAILED: see quality_report.json", file=sys.stderr)
        return 2
    print("Validation OK")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
