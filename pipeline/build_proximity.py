#!/usr/bin/env python3
"""Build 2018 public-green-space proximity deficit metrics by age group.

Crosses the six 2018 proximity risk GeoPackages (one per age group) with the
official barri polygons and the 2018 population registry by age and barri.

Each risk feature is a fragment of a census block ("illa") classified by
walking-time deficit band (nRisc). The population columns in every row are the
whole block's population, so the block population is apportioned by fragment
area relative to the block's populated area (areaFinal), and fragments are
further split across barris by intersection area in EPSG:25831.

Outputs:
- proximity_metrics.json: exposed population counts and percentages by age
  group and walking-time band, per barri and district, with city totals and
  validation metadata.
"""

from __future__ import annotations

import argparse
import csv
import json
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

import duckdb

ROOT = Path(__file__).resolve().parent.parent
REF_DIR = ROOT / "dades"
DATA_DIR = ROOT / "public" / "data"
TARGET_CRS = "EPSG:25831"

AGE_GROUPS = [
    {
        "key": "0-4",
        "label": "0–4 anys",
        "file_group": "0-4",
        "min_age": 0,
        "max_age": 4,
        "pop_columns": ["de00a04"],
        "vulnerable": True,
    },
    {
        "key": "5-14",
        "label": "5–14 anys",
        "file_group": "5-14",
        "min_age": 5,
        "max_age": 14,
        "pop_columns": ["de05a09", "de10a14"],
        "vulnerable": False,
    },
    {
        "key": "15-19",
        "label": "15–19 anys",
        "file_group": "15-19",
        "min_age": 15,
        "max_age": 19,
        "pop_columns": ["de15a19"],
        "vulnerable": False,
    },
    {
        "key": "20-34",
        "label": "20–34 anys",
        "file_group": "20-34",
        "min_age": 20,
        "max_age": 34,
        "pop_columns": ["de20a24", "de25a29", "de30a34"],
        "vulnerable": False,
    },
    {
        "key": "35-74",
        "label": "35–74 anys",
        "file_group": "35-74",
        "min_age": 35,
        "max_age": 74,
        "pop_columns": [
            "de35a39",
            "de40a44",
            "de45a49",
            "de50a54",
            "de55a59",
            "de60a64",
            "de65a69",
            "de70a74",
        ],
        "vulnerable": False,
    },
    {
        "key": "75+",
        "label": "75 anys o més",
        "file_group": "75",
        "min_age": 75,
        "max_age": 199,
        "pop_columns": ["de75a79", "de80a84", "mesde84"],
        "vulnerable": True,
    },
]

ALL_AGE_KEY = "all"

BANDS = [
    {"key": "5_10", "label": "5–10 min", "codes": ["1A", "1AE"]},
    {"key": "10_15", "label": "10–15 min", "codes": ["2A", "2AE"]},
    {"key": "15_plus", "label": "Més de 15 min", "codes": ["3A", "3AE"]},
]

BAND_BY_CODE = {code: band["key"] for band in BANDS for code in band["codes"]}
COUNT_FIELDS = [f"count_{band['key']}" for band in BANDS]
PCT_FIELDS = [f"pct_{band['key']}" for band in BANDS]


def normalize_code(value) -> str:
    text = str(value or "").strip()
    if not text.isdigit():
        return ""
    number = int(text)
    if number < 1 or number > 99:
        return ""
    return f"{number:02d}"


def parse_number(raw: str | None) -> float | None:
    text = (raw or "").strip()
    if not text or text in {"..", "-", ""}:
        return None
    try:
        return float(text)
    except ValueError:
        return None


def load_population_2018(path: Path, barri_codes: set[str]):
    population = {
        code: {"all": 0.0, "groups": {group["key"]: 0.0 for group in AGE_GROUPS}}
        for code in barri_codes
    }
    references: set[str] = set()
    rows = 0
    missing_values = 0
    with path.open(encoding="utf-8-sig", newline="") as handle:
        for row in csv.DictReader(handle):
            cb = normalize_code(row.get("Codi_Barri"))
            if not cb:
                continue
            age_raw = (row.get("EDAT_1") or "").strip()
            try:
                age = int(age_raw)
            except ValueError:
                continue
            reference = (row.get("Data_Referencia") or "").strip()
            if reference:
                references.add(reference)
            value = parse_number(row.get("Valor"))
            if value is None:
                missing_values += 1
                value = 0.0
            rows += 1
            if cb not in population:
                population[cb] = {
                    "all": 0.0,
                    "groups": {group["key"]: 0.0 for group in AGE_GROUPS},
                }
            item = population[cb]
            item["all"] += value
            for group in AGE_GROUPS:
                if group["min_age"] <= age <= group["max_age"]:
                    item["groups"][group["key"]] += value
                    break
    return population, {
        "rows": rows,
        "missing_values": missing_values,
        "references": sorted(references),
    }


def read_exposed_by_barri(ref_dir: Path):
    polygons_path = ref_dir / "unitats_admin_poligons.json"
    if not polygons_path.exists():
        raise SystemExit(f"Missing required file: {polygons_path}")

    con = duckdb.connect()
    try:
        con.execute("INSTALL spatial")
        con.execute("LOAD spatial")
        con.execute("SET geometry_always_xy = true")
        con.execute(
            """
            CREATE TEMP TABLE barris AS
            SELECT
                lpad(CAST(CAST(BARRI AS INTEGER) AS VARCHAR), 2, '0') AS codi,
                lpad(CAST(CAST(DISTRICTE AS INTEGER) AS VARCHAR), 2, '0') AS codi_districte,
                ST_Transform(geom, 'EPSG:4326', ?, true) AS geom
            FROM ST_Read(?)
            WHERE TIPUS_UA = 'BARRI'
            """,
            [TARGET_CRS, str(polygons_path)],
        )
        barri_count = int(con.execute("SELECT count(*) FROM barris").fetchone()[0])
        distinct_barris = int(
            con.execute("SELECT count(DISTINCT codi) FROM barris").fetchone()[0]
        )
        if barri_count != distinct_barris:
            raise RuntimeError("Duplicate barri polygons in official cartography")

        exposed: dict[str, dict[str, dict[str, float]]] = {}
        source_stats: dict[str, dict] = {}
        for group in AGE_GROUPS:
            file_path = ref_dir / f"pev_risc_{group['file_group']}_od.gpkg"
            if not file_path.exists():
                raise SystemExit(f"Missing required file: {file_path}")
            pop_expr = " + ".join(
                f"COALESCE({column}, 0)" for column in group["pop_columns"]
            )
            source_stats[group["key"]] = con.execute(
                f"""
                WITH src AS (
                    SELECT
                        *,
                        ({pop_expr}) AS pop_group,
                        row_number() OVER (PARTITION BY illa ORDER BY fid) AS rn
                    FROM ST_Read(?)
                ),
                combined AS (
                    SELECT
                        count(*) AS rows,
                        count(DISTINCT illa) AS illes,
                        sum(ST_Area(geom)) AS fragment_area_m2,
                        sum(pop_group) FILTER (WHERE rn = 1) AS covered_population,
                        max(areaFinal) AS sample_area
                    FROM src
                )
                SELECT
                    rows,
                    illes,
                    fragment_area_m2,
                    covered_population,
                    (SELECT sum(areaFinal) FROM src WHERE rn = 1) AS block_area_m2,
                    (SELECT string_agg(DISTINCT nRisc, ',' ORDER BY nRisc) FROM src) AS nrisc
                FROM combined
                """,
                [str(file_path)],
            ).fetchone()

            nrisc_codes = set(str(source_stats[group["key"]][5] or "").split(","))
            unknown_codes = nrisc_codes - set(BAND_BY_CODE)
            if unknown_codes:
                raise RuntimeError(
                    f"Unexpected nRisc codes in {file_path.name}: {sorted(unknown_codes)}"
                )

            rows = con.execute(
                """
                WITH frag AS (
                    SELECT
                        illa,
                        nRisc,
                        areaFinal,
                        ({pop_expr}) AS pop_group,
                        geom
                    FROM ST_Read(?)
                ),
                alloc AS (
                    SELECT
                        b.codi AS codi_barri,
                        CASE f.nRisc
                            WHEN '1A' THEN '5_10'
                            WHEN '1AE' THEN '5_10'
                            WHEN '2A' THEN '10_15'
                            WHEN '2AE' THEN '10_15'
                            WHEN '3A' THEN '15_plus'
                            WHEN '3AE' THEN '15_plus'
                        END AS band,
                        sum(
                            f.pop_group
                            * ST_Area(ST_Intersection(f.geom, b.geom))
                            / NULLIF(f.areaFinal, 0)
                        ) AS exposed
                    FROM frag f
                    JOIN barris b ON ST_Intersects(f.geom, b.geom)
                    WHERE ST_Area(ST_Intersection(f.geom, b.geom)) > 0.0001
                    GROUP BY 1, 2
                )
                SELECT codi_barri, band, exposed FROM alloc
                """.format(pop_expr=pop_expr),
                [str(file_path)],
            ).fetchall()

            group_exposed: dict[str, dict[str, float]] = defaultdict(
                lambda: {band["key"]: 0.0 for band in BANDS}
            )
            for codi_barri, band, exposed_value in rows:
                if band not in {item["key"] for item in BANDS}:
                    raise RuntimeError(
                        f"Unknown risk band {band!r} in {file_path.name}"
                    )
                group_exposed[normalize_code(codi_barri)][band] += float(
                    exposed_value or 0.0
                )
            exposed[group["key"]] = group_exposed

        source_stats_clean = {}
        for group in AGE_GROUPS:
            row = source_stats[group["key"]]
            source_stats_clean[group["key"]] = {
                "rows": int(row[0] or 0),
                "illes": int(row[1] or 0),
                "fragment_area_m2": round(float(row[2] or 0.0), 1),
                "block_area_m2": round(float(row[4] or 0.0), 1),
                "covered_population": int(round(float(row[3] or 0.0))),
                "nrisc": str(row[5] or ""),
            }
    finally:
        con.close()

    return exposed, source_stats_clean, barri_count


def round_counts(raw_bands: dict[str, float]) -> dict[str, int]:
    counts = {
        band["key"]: max(0, int(round(raw_bands.get(band["key"], 0.0))))
        for band in BANDS
    }
    counts["any"] = sum(counts[band["key"]] for band in BANDS)
    return counts


def pct(count: int, population: int) -> float | None:
    if not population:
        return None
    return round(count / population * 100, 1)


def build_age_entry(population: int, counts: dict[str, int]) -> dict:
    entry = {"population": int(population)}
    for band in BANDS:
        entry[f"count_{band['key']}"] = int(counts.get(band["key"], 0))
    entry["count_any"] = int(counts.get("any", 0))
    for band in BANDS:
        entry[f"pct_{band['key']}"] = pct(entry[f"count_{band['key']}"], population)
    entry["pct_any"] = pct(entry["count_any"], population)
    return entry


def sum_counts(entries: list[dict]) -> dict[str, int]:
    counts = {
        band["key"]: sum(int(entry.get(f"count_{band['key']}", 0)) for entry in entries)
        for band in BANDS
    }
    counts["any"] = sum(counts[band["key"]] for band in BANDS)
    return counts


def build_metrics(ref_dir: Path, data_dir: Path):
    territory_path = data_dir / "territory_metrics.json"
    population_path = ref_dir / "pad_mdbas_edat_2018.csv"
    for path in (territory_path, population_path):
        if not path.exists():
            raise SystemExit(f"Missing required file: {path}")
    territory = json.loads(territory_path.read_text(encoding="utf-8"))
    territory_barris = territory.get("barris") or {}
    territory_districtes = territory.get("districtes") or {}
    barri_codes = {normalize_code(code) for code in territory_barris}

    population, population_stats = load_population_2018(
        population_path, barri_codes
    )
    exposed, source_stats, barri_polygon_count = read_exposed_by_barri(ref_dir)

    errors: list[str] = []
    adjustments: list[dict] = []
    if barri_polygon_count != 73:
        errors.append(f"expected 73 barri polygons, got {barri_polygon_count}")
    if len(territory_barris) != 73:
        errors.append(f"expected 73 barris in territory_metrics, got {len(territory_barris)}")
    if len(territory_districtes) != 10:
        errors.append(
            f"expected 10 districtes in territory_metrics, got {len(territory_districtes)}"
        )
    if set(population) != barri_codes:
        errors.append("barri codes in 2018 population do not match territory_metrics")
    if population_stats["references"] != ["2018-01-01"]:
        errors.append(
            f"unexpected population reference dates: {population_stats['references']}"
        )

    pop_total_by_group = {
        group["key"]: int(
            round(sum(item["groups"][group["key"]] for item in population.values()))
        )
        for group in AGE_GROUPS
    }
    pop_total_all = int(round(sum(item["all"] for item in population.values())))
    if sum(pop_total_by_group.values()) != pop_total_all:
        errors.append("age-group population sum differs from total 2018 population")
    if pop_total_all != 1_606_881:
        errors.append(f"unexpected 2018 population total: {pop_total_all}")

    barris_payload: dict[str, dict] = {}
    for code in sorted(territory_barris):
        base = territory_barris[code]
        barri_population = population[code]
        age_entries: dict[str, dict] = {}
        for group in AGE_GROUPS:
            group_key = group["key"]
            raw_bands = {
                band["key"]: float(
                    exposed[group_key].get(code, {}).get(band["key"], 0.0)
                )
                for band in BANDS
            }
            raw_any = sum(raw_bands.values())
            group_population = int(round(barri_population["groups"][group_key]))
            if raw_any < -0.001:
                errors.append(f"negative exposed population in barri {code} ({group_key})")
            if raw_any > group_population and raw_any > 0:
                # The dataset's block population comes from a different source
                # revision than the 2018 padró in a few barri/age combinations.
                # Scale the allocation to the official population so percentage
                # never exceeds 100%; the adjustment is recorded in metadata.
                factor = group_population / raw_any
                raw_bands = {
                    key: max(0.0, value * factor) for key, value in raw_bands.items()
                }
                adjustments.append(
                    {
                        "codi_barri": code,
                        "nom_barri": base.get("nom") or "",
                        "age_group": group_key,
                        "raw_exposed": round(raw_any, 1),
                        "population": group_population,
                        "factor": round(factor, 4),
                    }
                )
            counts = round_counts(raw_bands)
            overflow = counts["any"] - group_population
            if overflow > 0:
                # Remove rounding overshoot from the largest band.
                largest = max(
                    (band["key"] for band in BANDS),
                    key=lambda key: counts[key],
                )
                counts[largest] = max(0, counts[largest] - overflow)
                counts["any"] = sum(counts[band["key"]] for band in BANDS)
            age_entries[group_key] = build_age_entry(group_population, counts)
        all_counts = sum_counts(list(age_entries.values()))
        all_population = int(round(barri_population["all"]))
        age_entries[ALL_AGE_KEY] = build_age_entry(all_population, all_counts)
        barris_payload[code] = {
            "codi": code,
            "nom": base.get("nom") or "",
            "codi_districte": base.get("codi_districte") or "",
            "nom_districte": base.get("nom_districte") or "",
            "population": all_population,
            "age_groups": age_entries,
        }

    districtes_payload: dict[str, dict] = {}
    for code in sorted(territory_districtes):
        base = territory_districtes[code]
        members = [
            row for row in barris_payload.values() if row["codi_districte"] == code
        ]
        age_entries: dict[str, dict] = {}
        for group in AGE_GROUPS:
            group_population = sum(
                row["age_groups"][group["key"]]["population"] for row in members
            )
            group_counts = sum_counts(
                [row["age_groups"][group["key"]] for row in members]
            )
            age_entries[group["key"]] = build_age_entry(
                group_population, group_counts
            )
        all_population = sum(row["population"] for row in members)
        all_counts = sum_counts(
            [row["age_groups"][ALL_AGE_KEY] for row in members]
        )
        age_entries[ALL_AGE_KEY] = build_age_entry(all_population, all_counts)
        districtes_payload[code] = {
            "codi": code,
            "nom": base.get("nom") or "",
            "population": all_population,
            "age_groups": age_entries,
        }

    city_age_entries: dict[str, dict] = {}
    for group in AGE_GROUPS:
        group_key = group["key"]
        group_population = sum(
            row["age_groups"][group_key]["population"]
            for row in districtes_payload.values()
        )
        group_counts = sum_counts(
            [
                row["age_groups"][group_key]
                for row in districtes_payload.values()
            ]
        )
        city_age_entries[group_key] = build_age_entry(
            group_population, group_counts
        )
    city_population = sum(row["population"] for row in districtes_payload.values())
    city_all_counts = sum_counts(
        [row["age_groups"][ALL_AGE_KEY] for row in districtes_payload.values()]
    )
    city_age_entries[ALL_AGE_KEY] = build_age_entry(
        city_population, city_all_counts
    )
    city_payload = {
        "population": city_population,
        "age_groups": city_age_entries,
    }

    # Validate sums and bounds after rounding / aggregation.
    district_population_sum = sum(
        row["population"] for row in districtes_payload.values()
    )
    barri_population_sum = sum(row["population"] for row in barris_payload.values())
    if district_population_sum != barri_population_sum:
        errors.append(
            f"district population sum {district_population_sum} differs from "
            f"barri sum {barri_population_sum}"
        )
    if city_population != pop_total_all:
        errors.append(
            f"city population {city_population} differs from 2018 padró {pop_total_all}"
        )
    for group in AGE_GROUPS:
        group_key = group["key"]
        barri_sum = sum(
            row["age_groups"][group_key]["population"]
            for row in barris_payload.values()
        )
        district_sum = sum(
            row["age_groups"][group_key]["population"]
            for row in districtes_payload.values()
        )
        if barri_sum != district_sum or barri_sum != city_age_entries[group_key]["population"]:
            errors.append(f"population sums do not match for age group {group_key}")
        exposed_total = city_age_entries[group_key]["count_any"]
        if exposed_total > barri_sum:
            errors.append(
                f"exposed total exceeds population for age group {group_key}"
            )
        covered_population = source_stats[group_key]["covered_population"]
        if covered_population > barri_sum:
            errors.append(
                f"covered block population exceeds padró total for age group {group_key}"
            )
        if exposed_total > covered_population:
            errors.append(
                f"exposed population exceeds covered block population for age group {group_key}"
            )

    for level_name, rows in (("barris", barris_payload), ("districtes", districtes_payload)):
        for code, row in rows.items():
            for group_key, entry in row["age_groups"].items():
                if entry["count_any"] < 0 or entry["count_any"] > entry["population"]:
                    errors.append(
                        f"invalid exposed count in {level_name} {code} ({group_key})"
                    )
                for field in PCT_FIELDS + ["pct_any"]:
                    value = entry[field]
                    if value is not None and (value < 0 or value > 100):
                        errors.append(
                            f"invalid percentage {field} in {level_name} {code} ({group_key})"
                        )

    totals = {
        "city": city_payload,
        "source_stats": source_stats,
        "population_stats": {
            "rows": population_stats["rows"],
            "missing_values": population_stats["missing_values"],
            "references": population_stats["references"],
            "total": pop_total_all,
        },
        "population_adjustments": adjustments,
        "validation_ok": not errors,
        "validation_errors": errors,
    }
    adjustment_note = ""
    if adjustments:
        adjustment_note = (
            f" En {len(adjustments)} combinacions de barri i grup d'edat la població dels "
            "blocs del dataset supera la del padró 2018; el recompte s'ha escalat a la "
            "població oficial perquè el percentatge no superi el 100 % (detall a "
            "quality_report.json)."
        )

    payload = {
        "meta": {
            "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "source": (
                "Població amb més dèficit de proximitat a espais verds públics de la "
                "ciutat de Barcelona (Atles de Resiliència, 2018)"
            ),
            "source_dataset": "deficit-proximitat-espai-verd",
            "source_year": 2018,
            "license": "CC BY 4.0",
            "population_source": (
                "Padró municipal 2018 per edat, barri i secció censal "
                "(Open Data BCN, dataset pad_mdbas_edat-1)"
            ),
            "population_reference": "2018-01-01",
            "age_groups": [
                {
                    "key": group["key"],
                    "label": group["label"],
                    "vulnerable": group["vulnerable"],
                    "min_age": group["min_age"],
                    "max_age": group["max_age"],
                }
                for group in AGE_GROUPS
            ]
            + [
                {
                    "key": ALL_AGE_KEY,
                    "label": "Totes les edats",
                    "vulnerable": False,
                    "min_age": 0,
                    "max_age": 199,
                }
            ],
            "bands": BANDS,
            "method": (
                "Cada fragment de risc del dataset (illa censal retallada per la zona de "
                "desplaçament) s'intersecta amb els polígons oficials de barris en "
                "EPSG:25831. La població de la illa per grup d'edat es reparteix segons "
                "l'àrea del fragment respecte de l'àrea poblada de la illa (areaFinal) i "
                "l'àrea d'intersecció amb cada barri. Els sis codis nRisc (1A, 1AE, 2A, "
                "2AE, 3A i 3AE) s'agrupen en tres franges de temps: 5–10, 10–15 i més de "
                "15 minuts; A i AE indiquen concentració de població i, en el cas d'AE, "
                "també concentració d'equipaments."
            ),
            "note": (
                "Foto de 2018: el dataset de proximitat i el padró són de 2018. No s'ha "
                "de barrejar amb el verd de 2019 ni amb el padró 2026 de la pàgina "
                "/ombra/. El desplaçament és una modelització a peu fins a un espai verd "
                "públic (Atles de Resiliència): 2 km/h per a 0–4 anys i 75 anys o més, "
                "i 4 km/h per a la resta, tenint en compte pendents i mobilitat "
                "vertical. No mesura l'ombra dels arbres ni la qualitat del verd. Els "
                "codis A i AE s'agrupen per franja de temps. Un zero indica que el "
                "model no hi assigna població en aquell nivell de dèficit; no vol dir "
                "que l'accés sigui òptim." + adjustment_note
            ),
            "totals": totals,
        },
        "barris": barris_payload,
        "districtes": districtes_payload,
    }
    return errors, payload


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data-dir", default=str(DATA_DIR))
    parser.add_argument("--ref-dir", default=str(REF_DIR))
    args = parser.parse_args(argv)
    data_dir = Path(args.data_dir)
    ref_dir = Path(args.ref_dir)
    errors, payload = build_metrics(ref_dir, data_dir)
    if errors:
        for error in errors:
            print(f"PROXIMITY VALIDATION FAILED: {error}")
        return 2

    out_path = data_dir / "proximity_metrics.json"
    out_path.write_text(
        json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n",
        encoding="utf-8",
    )
    shown = (
        str(out_path.relative_to(ROOT))
        if out_path.is_relative_to(ROOT)
        else str(out_path)
    )
    print(f"Wrote {shown} ({out_path.stat().st_size / 1024:.1f} KiB)")

    quality_path = data_dir / "quality_report.json"
    if quality_path.exists():
        report = json.loads(quality_path.read_text(encoding="utf-8"))
        totals = payload["meta"]["totals"]
        city_age = totals["city"]["age_groups"]
        report["proximity_metrics"] = {
            "validation_ok": True,
            "source_year": 2018,
            "barris": len(payload["barris"]),
            "districtes": len(payload["districtes"]),
            "city_population": totals["city"]["population"],
            "population_reference": payload["meta"]["population_reference"],
            "by_age": {
                group["key"]: {
                    "population": city_age[group["key"]]["population"],
                    "count_15_plus": city_age[group["key"]]["count_15_plus"],
                    "pct_15_plus": city_age[group["key"]]["pct_15_plus"],
                    "count_any": city_age[group["key"]]["count_any"],
                    "pct_any": city_age[group["key"]]["pct_any"],
                }
                for group in AGE_GROUPS
            },
            "covered_population_by_age": {
                key: stats["covered_population"]
                for key, stats in totals["source_stats"].items()
            },
            "population_adjustments": totals["population_adjustments"],
            "validation_errors": [],
        }
        quality_path.write_text(
            json.dumps(report, ensure_ascii=False, separators=(",", ":")) + "\n",
            encoding="utf-8",
        )

    city_age = payload["meta"]["totals"]["city"]["age_groups"]
    eldest = city_age["75+"]
    youngest = city_age["0-4"]
    print(
        f"Proximity OK: {len(payload['barris'])} barris, "
        f"{len(payload['districtes'])} districtes, "
        f"75+ {eldest['count_15_plus']:,} persones >15 min "
        f"({eldest['pct_15_plus']}%), "
        f"0-4 {youngest['count_15_plus']:,} ({youngest['pct_15_plus']}%)"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
