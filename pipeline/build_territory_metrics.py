#!/usr/bin/env python3
"""Build territorial metrics and web cartography from aggregated data and padró.

Outputs to public/data/:
- territory_metrics.json: population, area, trees and ratios per barri/districte
- territoris_barris.geojson: 73 barri polygons with code/name properties
- territoris_districtes.geojson: 10 districte polygons with code/name properties
"""

from __future__ import annotations

import csv
import json
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
REF_DIR = ROOT / "dades"
DATA_DIR = ROOT / "public" / "data"
POLYGONS_PATH = REF_DIR / "unitats_admin_poligons.json"
POPULATION_PATH = REF_DIR / "pad_mdbas_2026.csv"
TERRITORY_PATH = DATA_DIR / "territory_timeseries.json"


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


def load_population():
    barris = defaultdict(lambda: {"population": 0.0, "nom_barri": "", "nom_districte": ""})
    districtes = defaultdict(lambda: {"population": 0.0, "nom": ""})
    reference_dates = set()
    with POPULATION_PATH.open(encoding="utf-8-sig", newline="") as handle:
        for row in csv.DictReader(handle):
            district = pad_code(row.get("Codi_Districte", ""))
            barri = pad_code(row.get("Codi_Barri", ""))
            if not district or not barri:
                continue
            try:
                value = float(row.get("Valor", "") or 0)
            except ValueError:
                continue
            reference_dates.add((row.get("Data_Referencia") or "").strip())
            item = barris[barri]
            item["population"] += value
            item["nom_barri"] = (row.get("Nom_Barri") or "").strip() or item["nom_barri"]
            item["nom_districte"] = (row.get("Nom_Districte") or "").strip() or item["nom_districte"]
            item["codi_districte"] = district
            district_item = districtes[district]
            district_item["population"] += value
            district_item["nom"] = (row.get("Nom_Districte") or "").strip() or district_item["nom"]
    return barris, districtes, sorted(date for date in reference_dates if date)


def load_trees():
    payload = json.loads(TERRITORY_PATH.read_text(encoding="utf-8"))
    quarters = payload["meta"]["quarters"]
    quarter_index = len(quarters) - 1
    quarter = quarters[quarter_index]
    territories = payload["territories"]
    barri_trees = defaultdict(int)
    district_trees = defaultdict(int)
    total_trees = 0
    excluded = 0
    for territory_idx, q_idx, _species_idx, count in payload["rows"]:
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


def main() -> int:
    for path in (POLYGONS_PATH, POPULATION_PATH, TERRITORY_PATH):
        if not path.exists():
            raise SystemExit(f"Missing required file: {path.relative_to(ROOT)}")

    population_barris, population_districtes, reference_dates = load_population()
    quarter, barri_trees, district_trees, total_trees, excluded = load_trees()

    geometry = json.loads(POLYGONS_PATH.read_text(encoding="utf-8"))
    barri_features = []
    districte_features = []
    barri_area: dict[str, float] = {}
    districte_area: dict[str, float] = {}
    barri_names: dict[str, str] = {}
    district_names: dict[str, str] = {}

    for feature in geometry.get("features", []):
        props = feature.get("properties") or {}
        kind = props.get("TIPUS_UA")
        geom = feature.get("geometry")
        if not geom or kind not in ("BARRI", "DISTRICTE"):
            continue
        area_m2 = parse_area_m2(props.get("AREA", ""))
        district = pad_code(str(props.get("DISTRICTE", "")))
        if kind == "DISTRICTE":
            if not district:
                continue
            nom = str(props.get("NOM") or "").strip()
            district_names[district] = nom or district_names.get(district, "")
            districte_area[district] = area_m2 / 1_000_000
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
        elif kind == "BARRI":
            barri = pad_code(str(props.get("BARRI", "")))
            if not district or not barri:
                continue
            nom = str(props.get("NOM") or "").strip()
            barri_names[barri] = nom or barri_names.get(barri, "")
            barri_area[barri] = (barri_area.get(barri, 0.0) + area_m2) / 1_000_000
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

    barri_area = {code: area for code, area in barri_area.items()}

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
            "population_reference": reference_dates[0] if reference_dates else "2026",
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

    DATA_DIR.mkdir(parents=True, exist_ok=True)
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
        path = DATA_DIR / name
        path.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        print(f"Wrote {path.relative_to(ROOT)} ({path.stat().st_size / 1024:.1f} KiB)")

    print(
        f"Barris: {len(barris_payload)}, districtes: {len(districtes_payload)}, "
        f"població: {int(total_population):,}, arbres: {total_trees:,} (exclosos {excluded})"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
