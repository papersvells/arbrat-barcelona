#!/usr/bin/env python3
"""Build territorial metrics and web cartography from aggregated data and padró.

Outputs to public/data/:
- territory_metrics.json: population, area, trees and ratios per barri/districte
- territoris_barris.geojson: 73 barri polygons with code/name properties
- territoris_districtes.geojson: 10 districte polygons with code/name properties
"""

from __future__ import annotations

import argparse
import csv
import json
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
REF_DIR = ROOT / "dades"
DATA_DIR = ROOT / "public" / "data"


def parse_area_m2(raw: str) -> float:
    text = (raw or "").strip().lower().replace("m2", "").replace("m²", "").strip()
    if not text:
        return 0.0
    if "," in text:
        text = text.replace(".", "").replace(",", ".")
    elif text.count(".") > 1:
        text = text.replace(".", "")
    try:
        return float(text)
    except ValueError:
        return 0.0


def round_coordinates(coords, precision: int = 5):
    if not coords:
        return coords
    if isinstance(coords[0], (int, float)):
        return [round(coords[0], precision), round(coords[1], precision)]
    return [round_coordinates(item, precision) for item in coords]


def pad_code(value: str) -> str:
    text = (value or "").strip()
    if not text.isdigit():
        return ""
    number = int(text)
    if number < 1 or number > 99:
        return ""
    return f"{number:02d}"


def load_population(path: Path):
    rows = []
    reference_dates = set()
    with path.open(encoding="utf-8-sig", newline="") as handle:
        for row in csv.DictReader(handle):
            district = pad_code(row.get("Codi_Districte", ""))
            barri = pad_code(row.get("Codi_Barri", ""))
            if not district or not barri:
                continue
            try:
                value = float(row.get("Valor", "") or 0)
            except ValueError:
                continue
            reference = (row.get("Data_Referencia") or "").strip()
            if reference:
                reference_dates.add(reference)
            rows.append((reference, district, barri, value, row))

    # El padró pot incloure més d'una data de referència: només se suma la més recent.
    latest_reference = max(reference_dates) if reference_dates else ""
    barris = defaultdict(lambda: {"population": 0.0, "nom_barri": "", "nom_districte": ""})
    districtes = defaultdict(lambda: {"population": 0.0, "nom": ""})
    for reference, district, barri, value, row in rows:
        if reference != latest_reference:
            continue
        item = barris[barri]
        item["population"] += value
        item["nom_barri"] = (row.get("Nom_Barri") or "").strip() or item["nom_barri"]
        item["nom_districte"] = (row.get("Nom_Districte") or "").strip() or item["nom_districte"]
        item["codi_districte"] = district
        district_item = districtes[district]
        district_item["population"] += value
        district_item["nom"] = (row.get("Nom_Districte") or "").strip() or district_item["nom"]
    return barris, districtes, latest_reference


def load_trees(path: Path):
    payload = json.loads(path.read_text(encoding="utf-8"))
    quarters = payload["meta"]["quarters"]
    quarter_index = len(quarters) - 1
    quarter = quarters[quarter_index]
    territories = payload["territories"]
    barri_trees = defaultdict(int)
    district_trees = defaultdict(int)
    total_trees = 0
    excluded = 0
    for territory_idx, q_idx, count in zip(
        payload["rows_t"], payload["rows_q"], payload["rows_n"]
    ):
        if q_idx != quarter_index:
            continue
        total_trees += count
        territory = territories[territory_idx]
        district = pad_code(territory.get("codi_districte", ""))
        barri = pad_code(territory.get("codi_barri", ""))
        if not district or not barri:
            excluded += count
            continue
        barri_trees[barri] += count
        district_trees[district] += count
    return quarter, barri_trees, district_trees, total_trees, excluded


def ratio_fields(trees: int, population: float, area_km2: float) -> dict:
    return {
        "trees": trees,
        "population": int(round(population)),
        "area_km2": round(area_km2, 3),
        "trees_per_1000_inhabitants": round(trees / population * 1000, 2) if population else None,
        "trees_per_km2": round(trees / area_km2, 1) if area_km2 else None,
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data-dir", default=str(DATA_DIR))
    parser.add_argument("--ref-dir", default=str(REF_DIR))
    args = parser.parse_args(argv)
    data_dir = Path(args.data_dir)
    ref_dir = Path(args.ref_dir)
    polygons_path = ref_dir / "unitats_admin_poligons.json"
    population_path = ref_dir / "pad_mdbas_2026.csv"
    territory_path = data_dir / "territory_timeseries.json"

    for path in (polygons_path, population_path, territory_path):
        if not path.exists():
            raise SystemExit(f"Missing required file: {path}")

    population_barris, population_districtes, population_reference = load_population(
        population_path
    )
    quarter, barri_trees, district_trees, total_trees, excluded = load_trees(territory_path)

    geometry = json.loads(polygons_path.read_text(encoding="utf-8"))
    features = geometry.get("features", [])
    barri_features = []
    districte_features = []
    barri_area_m2: dict[str, float] = {}
    districte_area_m2: dict[str, float] = {}
    barri_names: dict[str, str] = {}
    district_names: dict[str, str] = {}

    # Els districtes poden aparèixer després dels barris al fitxer oficial.
    for feature in features:
        props = feature.get("properties") or {}
        geom = feature.get("geometry")
        if not geom or props.get("TIPUS_UA") != "DISTRICTE":
            continue
        district = pad_code(str(props.get("DISTRICTE", "")))
        if not district:
            continue
        nom = str(props.get("NOM") or "").strip()
        district_names[district] = nom or district_names.get(district, "")
        districte_area_m2[district] = districte_area_m2.get(district, 0.0) + parse_area_m2(
            props.get("AREA", "")
        )
        districte_features.append(
            {
                "type": "Feature",
                "properties": {"codi": district, "nom": nom},
                "geometry": {
                    "type": geom["type"],
                    "coordinates": round_coordinates(geom["coordinates"]),
                },
            }
        )

    for feature in features:
        props = feature.get("properties") or {}
        geom = feature.get("geometry")
        if not geom or props.get("TIPUS_UA") != "BARRI":
            continue
        district = pad_code(str(props.get("DISTRICTE", "")))
        barri = pad_code(str(props.get("BARRI", "")))
        if not district or not barri:
            continue
        nom = str(props.get("NOM") or "").strip()
        barri_names[barri] = nom or barri_names.get(barri, "")
        barri_area_m2[barri] = barri_area_m2.get(barri, 0.0) + parse_area_m2(
            props.get("AREA", "")
        )
        barri_features.append(
            {
                "type": "Feature",
                "properties": {
                    "codi": barri,
                    "nom": nom,
                    "codi_districte": district,
                    "nom_districte": district_names.get(district, ""),
                },
                "geometry": {
                    "type": geom["type"],
                    "coordinates": round_coordinates(geom["coordinates"]),
                },
            }
        )

    barri_area = {code: area / 1_000_000 for code, area in barri_area_m2.items()}
    districte_area = {code: area / 1_000_000 for code, area in districte_area_m2.items()}

    barris_payload = {}
    for barri in sorted(population_barris):
        info = population_barris[barri]
        district = info.get("codi_districte") or ""
        nom = barri_names.get(barri) or info["nom_barri"]
        nom_districte = district_names.get(district) or info["nom_districte"]
        barris_payload[barri] = {
            "codi": barri,
            "nom": nom,
            "codi_districte": district,
            "nom_districte": nom_districte,
            **ratio_fields(
                barri_trees.get(barri, 0),
                info["population"],
                barri_area.get(barri, 0.0),
            ),
        }

    districtes_payload = {}
    for district in sorted(population_districtes):
        info = population_districtes[district]
        nom = district_names.get(district) or info["nom"]
        districtes_payload[district] = {
            "codi": district,
            "nom": nom,
            **ratio_fields(
                district_trees.get(district, 0),
                info["population"],
                districte_area.get(district, 0.0),
            ),
        }

    total_population = sum(item["population"] for item in population_barris.values())
    total_area = sum(districte_area.values())
    known_trees = sum(barri_trees.values())
    metrics = {
        "meta": {
            "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "quarter": quarter,
            "population_reference": population_reference or "2026",
            "population_source": "Padró municipal 2026 (Open Data BCN, dataset pad_mdbas)",
            "area_source": "Cartografia oficial d'unitats administratives (camp AREA)",
            "note": "Exemplars de tots els àmbits disponibles al darrer trimestre. Les ràtios per habitant fan servir el padró 2026 i no s'apliquen retrospectivament. Els territoris sense barri conegut queden exclosos.",
            "totals": {
                "city": {
                    "population": int(round(total_population)),
                    "area_km2": round(total_area, 2),
                    **{
                        "trees": total_trees,
                        "trees_per_1000_inhabitants": round(total_trees / total_population * 1000, 2)
                        if total_population
                        else None,
                        "trees_per_km2": round(total_trees / total_area, 1) if total_area else None,
                    },
                },
                "known_territory_trees": known_trees,
                "excluded_unknown_trees": excluded,
            },
        },
        "barris": barris_payload,
        "districtes": districtes_payload,
    }

    data_dir.mkdir(parents=True, exist_ok=True)
    outputs = {
        "territory_metrics.json": metrics,
        "territoris_barris.geojson": {
            "type": "FeatureCollection",
            "features": barri_features,
        },
        "territoris_districtes.geojson": {
            "type": "FeatureCollection",
            "features": districte_features,
        },
    }
    for name, payload in outputs.items():
        path = data_dir / name
        path.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        shown = path.relative_to(ROOT) if path.is_relative_to(ROOT) else path
        print(f"Wrote {shown} ({path.stat().st_size / 1024:.1f} KiB)")

    print(
        f"Barris: {len(barris_payload)}, districtes: {len(districtes_payload)}, "
        f"població: {int(total_population):,}, arbres: {total_trees:,} (exclosos {excluded})"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
