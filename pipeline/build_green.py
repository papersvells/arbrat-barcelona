#!/usr/bin/env python3
"""Build public green space metrics by barri and district.

Crosses the public green spaces dataset (>0.5 ha, 2019) with the official
barri polygons by area intersection and the 2026 population registry.

Outputs:
- green_metrics.json: park area, m² per inhabitant and m² per km² per barri
  and district, with city totals and validation metadata.
"""

from __future__ import annotations

import argparse
import json
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

import duckdb

ROOT = Path(__file__).resolve().parent.parent
REF_DIR = ROOT / "dades"
DATA_DIR = ROOT / "public" / "data"
TARGET_CRS = "EPSG:25831"


def normalize_code(value) -> str:
    text = str(value or "").strip()
    if not text.isdigit():
        return ""
    number = int(text)
    if number < 1 or number > 99:
        return ""
    return f"{number:02d}"


def read_green_and_parks(ref_dir: Path):
    polygons_path = ref_dir / "unitats_admin_poligons.json"
    parks_path = ref_dir / "pev_parcs_od.gpkg"
    for path in (polygons_path, parks_path):
        if not path.exists():
            raise SystemExit(f"Missing required file: {path}")

    con = duckdb.connect()
    try:
        con.execute("INSTALL spatial")
        con.execute("LOAD spatial")
        con.execute("SET geometry_always_xy = true")

        barris = con.execute(
            """
            SELECT
                DISTRICTE AS codi_districte,
                BARRI AS codi_barri,
                NOM AS nom_barri,
                ST_Transform(geom, 'EPSG:4326', ?, true) AS geom_proj
            FROM ST_Read(?)
            WHERE TIPUS_UA = 'BARRI'
            """,
            [TARGET_CRS, str(polygons_path)],
        ).fetchall()

        parks_summary = con.execute(
            """
            SELECT
                COUNT(*) AS parks_total,
                COUNT(*) FILTER (WHERE municipi = 'Barcelona') AS parks_barcelona,
                SUM(area_ha) FILTER (WHERE municipi = 'Barcelona') * 10000 AS gross_m2_barcelona,
                SUM(ST_Area(ST_Transform(geom, ?))) FILTER (WHERE municipi = 'Barcelona') AS geom_m2_barcelona
            FROM ST_Read(?)
            """,
            [TARGET_CRS, str(parks_path)],
        ).fetchone()

        outside = con.execute(
            """
            SELECT municipi, COUNT(*) AS parks
            FROM ST_Read(?)
            WHERE municipi <> 'Barcelona' OR municipi IS NULL
            GROUP BY 1
            ORDER BY 2 DESC, 1
            """,
            [str(parks_path)],
        ).fetchall()

        intersections = con.execute(
            """
            WITH barris AS (
                SELECT
                    DISTRICTE AS codi_districte,
                    BARRI AS codi_barri,
                    ST_Transform(geom, 'EPSG:4326', ?, true) AS geom_proj
                FROM ST_Read(?)
                WHERE TIPUS_UA = 'BARRI'
            ),
            parks AS (
                SELECT
                    nom,
                    ST_Transform(geom, ?) AS geom_proj
                FROM ST_Read(?)
                WHERE municipi = 'Barcelona'
            )
            SELECT
                b.codi_districte,
                b.codi_barri,
                p.nom,
                ST_Area(ST_Intersection(b.geom_proj, p.geom_proj)) AS area_m2
            FROM barris b
            JOIN parks p ON ST_Intersects(b.geom_proj, p.geom_proj)
            WHERE ST_Area(ST_Intersection(b.geom_proj, p.geom_proj)) > 0.01
            """,
            [TARGET_CRS, str(polygons_path), TARGET_CRS, str(parks_path)],
        ).fetchall()

        unmatched_barcelona = con.execute(
            """
            WITH barris AS (
                SELECT ST_Transform(geom, 'EPSG:4326', ?, true) AS geom_proj
                FROM ST_Read(?)
                WHERE TIPUS_UA = 'BARRI'
            ),
            parks AS (
                SELECT nom, ST_Transform(geom, ?) AS geom_proj
                FROM ST_Read(?)
                WHERE municipi = 'Barcelona'
            )
            SELECT p.nom
            FROM parks p
            WHERE NOT EXISTS (
                SELECT 1 FROM barris b
                WHERE ST_Intersects(b.geom_proj, p.geom_proj)
                  AND ST_Area(ST_Intersection(b.geom_proj, p.geom_proj)) > 0.01
            )
            """,
            [TARGET_CRS, str(polygons_path), TARGET_CRS, str(parks_path)],
        ).fetchall()
    finally:
        con.close()

    return barris, parks_summary, outside, intersections, unmatched_barcelona


def build_metrics(ref_dir: Path, data_dir: Path):
    territory_path = data_dir / "territory_metrics.json"
    if not territory_path.exists():
        raise SystemExit(f"Missing required file: {territory_path}")
    territory = json.loads(territory_path.read_text(encoding="utf-8"))
    territory_barris = territory.get("barris") or {}
    territory_districtes = territory.get("districtes") or {}

    barris, parks_summary, outside, intersections, unmatched = read_green_and_parks(ref_dir)

    green_by_barri_m2: dict[str, float] = defaultdict(float)
    parks_by_barri: dict[str, set[str]] = defaultdict(set)
    barri_names: dict[str, str] = {}
    barri_district: dict[str, str] = {}
    for codi_districte, codi_barri, nom_barri, _ in barris:
        cb = normalize_code(codi_barri)
        cd = normalize_code(codi_districte)
        if not cb or not cd:
            continue
        barri_names[cb] = str(nom_barri or "").strip()
        barri_district[cb] = cd
    for cd, cb, park_name, area_m2 in intersections:
        b = normalize_code(cb)
        if not b:
            continue
        green_by_barri_m2[b] += float(area_m2 or 0.0)
        parks_by_barri[b].add(str(park_name or ""))

    def ratio(trees_or_m2: float, population: float, area_km2: float, key: str):
        if key == "per_inhabitant":
            return round(trees_or_m2 / population, 2) if population else None
        return round(trees_or_m2 / area_km2, 0) if area_km2 else None

    barris_payload = {}
    for code in sorted(territory_barris):
        base = territory_barris[code]
        population = float(base.get("population") or 0)
        area_km2 = float(base.get("area_km2") or 0)
        green_m2 = green_by_barri_m2.get(code, 0.0)
        district = base.get("codi_districte") or barri_district.get(code, "")
        barris_payload[code] = {
            "codi": code,
            "nom": base.get("nom") or barri_names.get(code, ""),
            "codi_districte": district,
            "nom_districte": base.get("nom_districte", ""),
            "population": int(round(population)),
            "area_km2": round(area_km2, 3),
            "green_spaces": len(parks_by_barri.get(code, set())),
            "green_m2": int(round(green_m2)),
            "green_m2_per_inhabitant": ratio(green_m2, population, area_km2, "per_inhabitant"),
            "green_m2_per_km2": ratio(green_m2, population, area_km2, "per_km2"),
        }

    districtes_payload = {}
    for code in sorted(territory_districtes):
        base = territory_districtes[code]
        members = [row for row in barris_payload.values() if row["codi_districte"] == code]
        population = sum(row["population"] for row in members)
        area_km2 = sum(row["area_km2"] for row in members)
        green_m2 = sum(green_by_barri_m2.get(row["codi"], 0.0) for row in members)
        district_parks: set[str] = set()
        for row in members:
            district_parks.update(parks_by_barri.get(row["codi"], set()))
        districtes_payload[code] = {
            "codi": code,
            "nom": base.get("nom", ""),
            "population": int(round(population)),
            "area_km2": round(area_km2, 3),
            "green_spaces": len(district_parks),
            "green_m2": int(round(green_m2)),
            "green_m2_per_inhabitant": ratio(green_m2, population, area_km2, "per_inhabitant"),
            "green_m2_per_km2": ratio(green_m2, population, area_km2, "per_km2"),
        }

    total_population = sum(row["population"] for row in barris_payload.values())
    total_area_km2 = sum(
        float(territory_barris[code].get("area_km2") or 0) for code in barris_payload
    )
    total_green_m2 = sum(green_by_barri_m2.get(code, 0.0) for code in barris_payload)
    total_green_m2_rounded = sum(row["green_m2"] for row in barris_payload.values())
    parks_total = int(parks_summary[0] or 0)
    parks_barcelona = int(parks_summary[1] or 0)
    gross_m2_barcelona = float(parks_summary[2] or 0.0)
    geom_m2_barcelona = float(parks_summary[3] or 0.0)

    errors: list[str] = []
    if len(barris_payload) != 73:
        errors.append(f"expected 73 barris, got {len(barris_payload)}")
    if len(districtes_payload) != 10:
        errors.append(f"expected 10 districtes, got {len(districtes_payload)}")
    if set(barris_payload) != {normalize_code(code) for code in territory_barris}:
        errors.append("barri codes do not match territory_metrics.json")
    district_sum = sum(row["green_m2"] for row in districtes_payload.values())
    if abs(district_sum - total_green_m2_rounded) > len(barris_payload):
        errors.append(
            f"district green sum {district_sum} differs from barri sum {total_green_m2_rounded}"
        )
    if abs(total_green_m2_rounded - total_green_m2) > len(barris_payload):
        errors.append("rounded green total differs from exact intersection total")
    if gross_m2_barcelona and total_green_m2 > gross_m2_barcelona * 1.001:
        errors.append("intersected green area exceeds Barcelona parks area")
    if gross_m2_barcelona and abs(total_green_m2 - gross_m2_barcelona) / gross_m2_barcelona > 0.01:
        errors.append("intersected green area differs more than 1% from Barcelona parks area")
    for code, row in barris_payload.items():
        if row["green_m2"] < 0:
            errors.append(f"negative green area in barri {code}")
        if row["area_km2"] and row["green_m2"] / 1_000_000 > row["area_km2"] * 1.001:
            errors.append(f"green area exceeds barri area in {code}")
        if row["population"] <= 0:
            errors.append(f"missing population in barri {code}")

    payload = {
        "meta": {
            "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "source": "Espais verds públics de més de 0,5 ha (Open Data BCN)",
            "source_dataset": "espais-verds-publics",
            "source_year": 2019,
            "license": "CC BY 4.0",
            "min_area_ha": 0.5,
            "population_reference": str(territory.get("meta", {}).get("population_reference", "2026")),
            "population_source": str(territory.get("meta", {}).get("population_source", "")),
            "area_method": (
                "Àrea d'intersecció dels polígons d'espais verds amb els polígons oficials de "
                "barris en EPSG:25831. Els parcs que creuen barris es reparteixen per àrea real "
                "dins de cada barri."
            ),
            "note": (
                "Només inclou espais verds públics de més de 0,5 ha del dataset de 2019; no és "
                "l'ombra de l'arbrat ni tot el verd públic. El padró 2026 s'aplica com a "
                "denominador i no es pot barrejar com si fos una dada de 2019. Els parcs fora "
                "de Barcelona queden exclosos. Vegeu /metodologia/."
            ),
            "totals": {
                "city": {
                    "population": int(total_population),
                    "area_km2": round(total_area_km2, 2),
                    "green_m2": int(round(total_green_m2)),
                    "green_m2_per_inhabitant": ratio(
                        total_green_m2, total_population, total_area_km2, "per_inhabitant"
                    ),
                    "green_m2_per_km2": ratio(
                        total_green_m2, total_population, total_area_km2, "per_km2"
                    ),
                },
                "parks_total": parks_total,
                "parks_barcelona": parks_barcelona,
                "parks_outside_barcelona": parks_total - parks_barcelona,
                "parks_outside_by_municipi": {str(k or "desconegut"): int(v) for k, v in outside},
                "parks_barcelona_gross_area_m2": int(round(gross_m2_barcelona)),
                "parks_barcelona_geom_area_m2": int(round(geom_m2_barcelona)),
                "parks_barcelona_intersected_area_m2": int(round(total_green_m2)),
                "parks_barcelona_unmatched": [str(name) for (name,) in unmatched],
                "validation_ok": not errors,
                "validation_errors": errors,
            },
        },
        "barris": barris_payload,
        "districtes": districtes_payload,
    }

    if errors:
        for error in errors:
            print(f"GREEN VALIDATION FAILED: {error}")
        return 2, payload
    return 0, payload


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data-dir", default=str(DATA_DIR))
    parser.add_argument("--ref-dir", default=str(REF_DIR))
    args = parser.parse_args(argv)
    data_dir = Path(args.data_dir)
    ref_dir = Path(args.ref_dir)
    rc, payload = build_metrics(ref_dir, data_dir)
    if rc != 0:
        return rc

    out_path = data_dir / "green_metrics.json"
    out_path.write_text(
        json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n",
        encoding="utf-8",
    )
    shown = str(out_path.relative_to(ROOT)) if out_path.is_relative_to(ROOT) else str(out_path)
    print(f"Wrote {shown} ({out_path.stat().st_size / 1024:.1f} KiB)")

    quality_path = data_dir / "quality_report.json"
    if quality_path.exists():
        report = json.loads(quality_path.read_text(encoding="utf-8"))
        totals = payload["meta"]["totals"]
        report["green_metrics"] = {
            "validation_ok": True,
            "source_year": 2019,
            "barris": len(payload["barris"]),
            "districtes": len(payload["districtes"]),
            "parks_barcelona": totals["parks_barcelona"],
            "parks_outside_barcelona": totals["parks_outside_barcelona"],
            "green_m2": totals["city"]["green_m2"],
            "green_m2_per_inhabitant": totals["city"]["green_m2_per_inhabitant"],
            "gross_area_m2_barcelona": totals["parks_barcelona_gross_area_m2"],
            "intersected_area_m2": totals["parks_barcelona_intersected_area_m2"],
        }
        quality_path.write_text(
            json.dumps(report, ensure_ascii=False, separators=(",", ":")) + "\n",
            encoding="utf-8",
        )

    city = payload["meta"]["totals"]["city"]
    print(
        f"Green OK: {len(payload['barris'])} barris, {len(payload['districtes'])} districtes, "
        f"{payload['meta']['totals']['parks_barcelona']} parcs a Barcelona, "
        f"{city['green_m2']:,} m², {city['green_m2_per_inhabitant']} m²/hab"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
