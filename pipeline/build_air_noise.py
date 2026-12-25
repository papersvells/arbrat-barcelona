#!/usr/bin/env python3
"""Aire, soroll i trànsit: exposició territorial per barri i districte.

Creua tres fonts obertes de l'Ajuntament de Barcelona amb l'arbrat i el context
territorial ja integrat al web:

- Mapes d'immissió de qualitat de l'aire de 2024 per tram de carrer (NO2,
  PM10 i PM2,5). Cada tram porta un interval de concentració; el valor
  representatiu és el punt mitjà de l'interval (o el límit inferior si
  l'interval és obert per dalt). Els trams es retallen amb els polígons
  oficials de barris i es pondera per longitud.
- Població exposada al soroll del Mapa Estratègic de Soroll de 2022, per font,
  franja horària i interval de dB(A), per barris, districtes i ciutat.
- Aforaments de mobilitat de 2025 (trànsit i rondes, sense bicicletes): IMD
  laborable mitjà de cada aparell i agregat per barri, districte i ciutat.
- Exposició territorial de les espècies: cada espècie es pondera pel nombre
  d'exemplars de 2026_3T a cada barri segons les mètriques del barri. És una
  aproximació territorial, no una mesura al carrer de cada arbre.

Genera `air_noise_metrics.json` i anota el resum a `quality_report.json`.
"""

from __future__ import annotations

import argparse
import csv
import json
import math
import re
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

import duckdb

ROOT = Path(__file__).resolve().parent.parent
REF_DIR = ROOT / "dades"
DATA_DIR = ROOT / "public" / "data"
TARGET_CRS = "EPSG:25831"

AIR_SOURCES = {
    "no2": {
        "file": "aire_tramer_no2_2024.gpkg",
        "label": "NO2",
        "field": "air_no2_mean",
        "high_field": "air_no2_high_pct",
        "threshold": 40.0,
    },
    "pm10": {
        "file": "aire_tramer_pm10_2024.gpkg",
        "label": "PM10",
        "field": "air_pm10_mean",
        "high_field": "air_pm10_high_pct",
        "threshold": 40.0,
    },
    "pm25": {
        "file": "aire_tramer_pm25_2024.gpkg",
        "label": "PM2,5",
        "field": "air_pm25_mean",
        "high_field": "air_pm25_high_pct",
        "threshold": 25.0,
    },
}

NOISE_PERIOD_THRESHOLDS = {"Dia": 65.0, "Nit": 55.0, "Lden": 65.0}
NOISE_FONTS = {"traffic": "Trànsit viari", "all": "Total"}
NOISE_PERIOD_KEYS = {"Dia": "day", "Nit": "night", "Lden": "lden"}


def normalize_code(value) -> str:
    text = str(value or "").strip()
    if not text.isdigit():
        return ""
    number = int(text)
    if number < 1 or number > 99:
        return ""
    return f"{number:02d}"


def read_barri_names(ref_dir: Path) -> tuple[dict[str, str], dict[str, str], dict[str, str]]:
    """Noms oficials i correspondència barri -> districte des de la cartografia."""
    path = ref_dir / "unitats_admin_poligons.json"
    if not path.exists():
        raise SystemExit(f"Missing required file: {path}")
    data = json.loads(path.read_text(encoding="utf-8"))
    barri_names: dict[str, str] = {}
    district_names: dict[str, str] = {}
    barri_district: dict[str, str] = {}
    for feature in data.get("features", []):
        props = feature.get("properties") or {}
        if props.get("TIPUS_UA") == "DISTRICTE" or props.get("ID_CONJUNT") == "010412":
            code = normalize_code(props.get("DISTRICTE") or props.get("CODI_UA"))
            if code:
                district_names[code] = str(props.get("NOM") or "").strip()
        elif props.get("TIPUS_UA") == "BARRI" or props.get("ID_CONJUNT") == "010413":
            code = normalize_code(props.get("BARRI") or props.get("CODI_UA"))
            district = normalize_code(props.get("DISTRICTE"))
            if code:
                barri_names[code] = str(props.get("NOM") or "").strip()
                if district:
                    barri_district[code] = district
    return barri_names, district_names, barri_district


def parse_air_range(label: str) -> tuple[float, float, float]:
    """Retorna (límit inferior, límit superior, valor representatiu) en µg/m³.

    Els intervals oberts per dalt es representen pel seu límit inferior
    (conservador); els oberts per baix o iguals, pel seu límit superior.
    """
    text = re.sub(r"\s+", "", str(label or "").replace("µg/m³", "").replace("µg/m3", ""))
    if not text:
        raise ValueError(f"Etiqueta de rang buida: {label!r}")
    if text.startswith(">="):
        value = float(text[2:])
        return value, math.inf, value
    if text.startswith(">"):
        value = float(text[1:])
        return value, math.inf, value
    if text.startswith("<="):
        value = float(text[2:])
        return 0.0, value, value
    if text.startswith("<"):
        value = float(text[1:])
        return 0.0, value, value
    match = re.match(r"^(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)$", text)
    if not match:
        raise ValueError(f"No s'ha pogut interpretar el rang de concentració: {label!r}")
    low, high = float(match.group(1)), float(match.group(2))
    if low > high:
        raise ValueError(f"Rang invertit: {label!r}")
    return low, high, (low + high) / 2.0


def parse_noise_band(label: str) -> float:
    """Límit inferior de l'interval de dB(A); els oberts per dalt usen el límit."""
    text = re.sub(r"\s+", "", str(label or ""))
    text = text.replace("dB(A)", "")
    if not text:
        return 0.0
    if text.startswith(">="):
        return float(text[2:])
    if text.startswith(">"):
        return float(text[1:])
    if text.startswith("<"):
        return 0.0
    match = re.match(r"^(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)$", text)
    if not match:
        raise ValueError(f"Rang de soroll no reconegut: {label!r}")
    return float(match.group(1))


def read_air_by_barri(ref_dir: Path) -> dict:
    """Longitud de tram per barri i interval de concentració, per contaminant."""
    polygons_path = ref_dir / "unitats_admin_poligons.json"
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
        if barri_count != int(
            con.execute("SELECT count(DISTINCT codi) FROM barris").fetchone()[0]
        ):
            raise RuntimeError("Duplicate barri polygons in official cartography")

        lengths: dict[str, dict[str, dict[str, float]]] = {}
        coverage: dict[str, dict[str, float]] = {}
        for key, config in AIR_SOURCES.items():
            path = ref_dir / config["file"]
            if not path.exists():
                raise SystemExit(f"Missing required file: {path}")
            rows = con.execute(
                """
                SELECT
                    b.codi,
                    t.Rang,
                    sum(ST_Length(ST_Intersection(b.geom, t.geom))) AS length_m
                FROM barris b
                JOIN ST_Read(?) t ON ST_Intersects(b.geom, t.geom)
                WHERE ST_Length(ST_Intersection(b.geom, t.geom)) > 0
                GROUP BY 1, 2
                """,
                [str(path)],
            ).fetchall()
            total_tram_length = float(
                con.execute("SELECT sum(ST_Length(geom)) FROM ST_Read(?)", [str(path)]).fetchone()[0]
                or 0.0
            )
            by_barri: dict[str, dict[str, float]] = defaultdict(lambda: defaultdict(float))
            for codi, rang, length_m in rows:
                if not codi:
                    continue
                by_barri[str(codi)][str(rang)] += float(length_m or 0.0)
            lengths[key] = dict(by_barri)
            covered = sum(
                sum(bands.values()) for bands in by_barri.values()
            )
            coverage[key] = {
                "total_tram_length_m": round(total_tram_length, 2),
                "barri_tram_length_m": round(covered, 2),
                "coverage_ratio": round(covered / total_tram_length, 6)
                if total_tram_length
                else None,
            }
        return {"lengths": lengths, "coverage": coverage}
    finally:
        con.close()


def air_metrics_for_bands(
    bands: dict[str, float], config: dict
) -> tuple[float | None, float | None, float]:
    total_length = sum(max(0.0, value) for value in bands.values())
    if total_length <= 0:
        return None, None, 0.0
    weighted = 0.0
    high_length = 0.0
    for label, length in bands.items():
        if length <= 0:
            continue
        low, _high, representative = parse_air_range(label)
        weighted += representative * length
        if low >= float(config["threshold"]):
            high_length += length
    return round(weighted / total_length, 2), round(100.0 * high_length / total_length, 2), total_length


def combine_band_lengths(
    lengths: dict[str, dict[str, float]], codes: list[str]
) -> dict[str, float]:
    combined: dict[str, float] = defaultdict(float)
    for code in codes:
        for label, length in (lengths.get(code) or {}).items():
            combined[label] += length
    return dict(combined)


def read_population_2022(ref_dir: Path) -> tuple[dict[str, int], dict[str, int], int, dict]:
    path = ref_dir / "pad_mdbas_2022.csv"
    if not path.exists():
        raise SystemExit(f"Missing required file: {path}")
    barris: dict[str, int] = defaultdict(int)
    districtes: dict[str, int] = defaultdict(int)
    rows = 0
    references: set[str] = set()
    missing = 0
    with path.open(encoding="utf-8-sig", newline="") as handle:
        for row in csv.DictReader(handle):
            cb = normalize_code(row.get("Codi_Barri"))
            if not cb:
                continue
            cd = normalize_code(row.get("Codi_Districte"))
            reference = str(row.get("Data_Referencia") or "").strip()
            if reference:
                references.add(reference)
            raw = str(row.get("Valor") or "").strip()
            try:
                value = int(float(raw))
            except ValueError:
                missing += 1
                value = 0
            rows += 1
            barris[cb] += value
            if cd:
                districtes[cd] += value
    total = sum(barris.values())
    if total != sum(districtes.values()):
        raise RuntimeError("2022 population totals by barri and district do not match")
    return dict(barris), dict(districtes), total, {
        "rows": rows,
        "missing_values": missing,
        "references": sorted(references),
    }


def read_noise_level(
    path: Path, level: str
) -> tuple[dict[str, dict], int]:
    """Percentatges oficials de població exposada a soroll per territori."""
    if not path.exists():
        raise SystemExit(f"Missing required file: {path}")
    result: dict[str, dict] = {}
    rows = 0
    with path.open(encoding="utf-8-sig", newline="") as handle:
        for row in csv.DictReader(handle):
            rows += 1
            font = str(row.get("font_soroll") or "").strip()
            period = str(row.get("periode_horari") or "").strip()
            rang = str(row.get("rang") or "").strip()
            try:
                pct = float(str(row.get("percentatge_poblacio_exposada") or "0").strip())
            except ValueError:
                continue
            if level == "barris":
                code = normalize_code(row.get("barri"))
                district = normalize_code(row.get("districte"))
                name = str(row.get("nom_barri") or "").strip()
                district_name = str(row.get("nom_districte") or "").strip()
                target = result.setdefault(
                    code,
                    {
                        "codi": code,
                        "nom": name,
                        "codi_districte": district,
                        "nom_districte": district_name,
                        "fonts": {},
                    },
                )
            elif level == "districtes":
                code = normalize_code(row.get("districte"))
                target = result.setdefault(
                    code,
                    {
                        "codi": code,
                        "nom": str(row.get("nom_districte") or "").strip(),
                        "fonts": {},
                    },
                )
            else:
                code = "city"
                target = result.setdefault(code, {"codi": code, "nom": "Barcelona", "fonts": {}})
            if not code:
                continue
            font_key = next(
                (key for key, value in NOISE_FONTS.items() if value == font), None
            )
            if font_key is None or period not in NOISE_PERIOD_THRESHOLDS:
                continue
            if rang not in target["fonts"].setdefault(font_key, {}).setdefault(period, {}):
                target["fonts"][font_key][period][rang] = 0.0
            target["fonts"][font_key][period][rang] += pct * 100.0
    return result, rows


def noise_metrics_for_target(target: dict) -> dict:
    metrics: dict[str, float | None] = {}
    for font_key in NOISE_FONTS:
        for period in NOISE_PERIOD_THRESHOLDS:
            bands = (target.get("fonts") or {}).get(font_key, {}).get(period) or {}
            threshold = NOISE_PERIOD_THRESHOLDS[period]
            if not bands:
                metrics[f"noise_{font_key}_{NOISE_PERIOD_KEYS[period]}_high_pct"] = None
                continue
            high = sum(
                pct for rang, pct in bands.items() if parse_noise_band(rang) >= threshold
            )
            metrics[f"noise_{font_key}_{NOISE_PERIOD_KEYS[period]}_high_pct"] = round(high, 2)
    return metrics


def read_traffic(ref_dir: Path) -> tuple[dict[str, dict], dict[str, dict], dict, dict]:
    desc_path = ref_dir / "aforaments_descripcio_2025.csv"
    detail_path = ref_dir / "aforaments_detall_2025.csv"
    for path in (desc_path, detail_path):
        if not path.exists():
            raise SystemExit(f"Missing required file: {path}")

    gauges: dict[str, dict] = {}
    with desc_path.open(encoding="utf-8-sig", newline="") as handle:
        all_rows = 0
        for row in csv.DictReader(handle):
            all_rows += 1
            gauge_type = str(row.get("Codi_tipus_aforament") or "").strip()
            if gauge_type not in {"1", "3"}:
                continue
            gauge_id = str(row.get("Id_aforament") or "").strip()
            if not gauge_id:
                continue
            gauges[gauge_id] = {
                "id": gauge_id,
                "tipus": gauge_type,
                "codi_barri": normalize_code(row.get("Codi_Barri")),
                "codi_districte": normalize_code(row.get("Codi_districte")),
                "num_carrils": row.get("Num_carrils"),
            }

    sums: dict[str, float] = defaultdict(float)
    counts: dict[str, int] = defaultdict(int)
    detail_rows = 0
    with detail_path.open(encoding="utf-8-sig", newline="") as handle:
        for row in csv.DictReader(handle):
            detail_rows += 1
            gauge_id = str(row.get("Id_aforament") or "").strip()
            if gauge_id not in gauges:
                continue
            if str(row.get("Any") or "").strip() != "2025":
                continue
            if str(row.get("Desc_tipus_dia") or "").strip().lower() != "laborables":
                continue
            raw = str(row.get("Valor_IMD") or "").strip().replace(",", ".")
            if not raw:
                continue
            try:
                value = float(raw)
            except ValueError:
                continue
            if not math.isfinite(value) or value < 0:
                continue
            sums[gauge_id] += value
            counts[gauge_id] += 1

    gauge_values: dict[str, float] = {
        gauge_id: sums[gauge_id] / counts[gauge_id]
        for gauge_id in gauges
        if counts.get(gauge_id)
    }

    by_barri: dict[str, list[float]] = defaultdict(list)
    by_district: dict[str, list[float]] = defaultdict(list)
    all_values: list[float] = []
    for gauge_id, value in gauge_values.items():
        gauge = gauges[gauge_id]
        all_values.append(value)
        if gauge["codi_barri"]:
            by_barri[gauge["codi_barri"]].append(value)
        if gauge["codi_districte"]:
            by_district[gauge["codi_districte"]].append(value)

    def summarize(values: list[float]) -> dict:
        if not values:
            return {"traffic_gauges": 0, "traffic_imd_mean": None, "traffic_imd_max": None}
        return {
            "traffic_gauges": len(values),
            "traffic_imd_mean": round(sum(values) / len(values), 0),
            "traffic_imd_max": round(max(values), 0),
        }

    barri_metrics = {
        code: summarize(values) for code, values in by_barri.items()
    }
    district_metrics = {
        code: summarize(values) for code, values in by_district.items()
    }
    city_metrics = summarize(all_values)
    stats = {
        "descriptive_rows": all_rows,
        "traffic_gauges_total": len(gauges),
        "traffic_gauges_with_values": len(gauge_values),
        "detail_rows": detail_rows,
    }
    return barri_metrics, district_metrics, city_metrics, stats


def weighted(value_count_pairs: list[tuple[float, int]]) -> float | None:
    total_count = sum(count for _, count in value_count_pairs if count > 0)
    if total_count <= 0:
        return None
    total_value = sum(value * count for value, count in value_count_pairs if count > 0)
    return round(total_value / total_count, 2)


def read_species_counts(data_dir: Path) -> tuple[str, dict[str, dict[str, int]], dict[str, str], dict]:
    """Recompte d'espècies per barri del darrer trimestre (tots els àmbits)."""
    territory_path = data_dir / "territory_timeseries.json"
    species_series_path = data_dir / "species_timeseries.json"
    for path in (territory_path, species_series_path):
        if not path.exists():
            raise SystemExit(f"Missing required file: {path}")
    territory = json.loads(territory_path.read_text(encoding="utf-8"))
    species_series = json.loads(species_series_path.read_text(encoding="utf-8"))
    meta = territory.get("meta") or {}
    quarters = meta.get("quarters") or []
    if not quarters:
        raise RuntimeError("territory_timeseries.json has no quarters")
    quarter = quarters[-1]
    q_idx = quarters.index(quarter)
    species_index = meta.get("species_index") or []
    markers = set((species_series.get("meta") or {}).get("markers", {}).keys())
    territories = territory.get("territories") or []
    rows_t = territory.get("rows_t") or []
    rows_q = territory.get("rows_q") or []
    rows_s = territory.get("rows_s") or []
    rows_n = territory.get("rows_n") or []
    if not (len(rows_t) == len(rows_q) == len(rows_s) == len(rows_n)):
        raise RuntimeError("territory_timeseries.json parallel columns have different lengths")

    counts: dict[str, dict[str, int]] = defaultdict(lambda: defaultdict(int))
    for t_idx, q_idx_row, s_idx, count in zip(rows_t, rows_q, rows_s, rows_n):
        if q_idx_row != q_idx:
            continue
        if not (0 <= t_idx < len(territories) and 0 <= s_idx < len(species_index)):
            continue
        territory_info = territories[t_idx]
        code = normalize_code(territory_info.get("codi_barri"))
        if not code:
            continue
        key = species_index[s_idx]
        if key in markers:
            continue
        counts[code][key] += int(count or 0)

    return quarter, dict(counts), species_series, {"rows": len(rows_t)}


def build_metrics(ref_dir: Path, data_dir: Path) -> tuple[int, dict]:
    territory_path = data_dir / "territory_metrics.json"
    green_path = data_dir / "green_metrics.json"
    for path in (territory_path, green_path):
        if not path.exists():
            raise SystemExit(f"Missing required file: {path}")
    territory = json.loads(territory_path.read_text(encoding="utf-8"))
    green = json.loads(green_path.read_text(encoding="utf-8"))
    territory_barris = territory.get("barris") or {}
    territory_districtes = territory.get("districtes") or {}
    green_barris = green.get("barris") or {}

    barri_names, district_names, barri_district = read_barri_names(ref_dir)
    air = read_air_by_barri(ref_dir)
    pop_barri_2022, pop_district_2022, pop_city_2022, pop_stats = read_population_2022(ref_dir)

    noise_barris_raw, _ = read_noise_level(ref_dir / "soroll_poblacio_barris_2022.csv", "barris")
    noise_districtes_raw, _ = read_noise_level(
        ref_dir / "soroll_poblacio_districtes_2022.csv", "districtes"
    )
    noise_ciutat_raw, _ = read_noise_level(
        ref_dir / "soroll_poblacio_ciutat_2022.csv", "city"
    )
    traffic_barri, traffic_district, traffic_city, traffic_stats = read_traffic(ref_dir)
    quarter, species_counts, species_series, species_stats = read_species_counts(data_dir)
    species_meta = species_series.get("species") or {}
    species_markers = set((species_series.get("meta") or {}).get("markers", {}).keys())

    all_barri_codes = sorted(
        set(territory_barris)
        | set(barri_names)
        | {code for code in barri_district}
    )

    barris_payload: dict[str, dict] = {}
    errors: list[str] = []

    def air_fields_for(code: str, config_key: str) -> dict:
        config = AIR_SOURCES[config_key]
        bands = air["lengths"].get(config_key, {}).get(code) or {}
        mean, high_pct, length = air_metrics_for_bands(bands, config)
        return {
            config["field"]: mean,
            config["high_field"]: high_pct,
        }

    for code in all_barri_codes:
        base = territory_barris.get(code) or {}
        green_row = green_barris.get(code) or {}
        district = normalize_code(
            base.get("codi_districte") or barri_district.get(code) or ""
        )
        name = str(base.get("nom") or barri_names.get(code) or "").strip()
        noise_raw = noise_barris_raw.get(code) or {}
        noise_metrics = noise_metrics_for_target(noise_raw)
        population_2022 = int(pop_barri_2022.get(code, 0))
        overnight = noise_metrics.get("noise_traffic_day_high_pct")
        night_pct = noise_metrics.get("noise_traffic_night_high_pct")
        row = {
            "codi": code,
            "nom": name,
            "codi_districte": district,
            "nom_districte": str(
                base.get("nom_districte") or district_names.get(district) or ""
            ).strip(),
            "population_2026": int(base.get("population") or green_row.get("population") or 0),
            "population_2022": population_2022,
            "trees": int(base.get("trees") or 0),
            "trees_per_1000_inhabitants": base.get("trees_per_1000_inhabitants"),
            "green_m2_per_inhabitant": green_row.get("green_m2_per_inhabitant"),
            **air_fields_for(code, "no2"),
            **air_fields_for(code, "pm10"),
            **air_fields_for(code, "pm25"),
            **noise_metrics,
            **(traffic_barri.get(code) or {
                "traffic_gauges": 0,
                "traffic_imd_mean": None,
                "traffic_imd_max": None,
            }),
        }
        if isinstance(overnight, (int, float)):
            row["noise_traffic_day_exposed"] = int(round(population_2022 * overnight / 100.0))
        else:
            row["noise_traffic_day_exposed"] = None
        if isinstance(night_pct, (int, float)):
            row["noise_traffic_night_exposed"] = int(round(population_2022 * night_pct / 100.0))
        else:
            row["noise_traffic_night_exposed"] = None
        if not name:
            errors.append(f"barri {code} has no name")
        if row["population_2026"] <= 0:
            errors.append(f"barri {code} has no 2026 population")
        if row["population_2022"] <= 0:
            errors.append(f"barri {code} has no 2022 population")
        barris_payload[code] = row

    districtes_payload: dict[str, dict] = {}
    district_codes = sorted(
        set(territory_districtes) | set(district_names) | set(pop_district_2022)
    )
    for district in district_codes:
        base = territory_districtes.get(district) or {}
        members = [
            row for row in barris_payload.values() if row.get("codi_districte") == district
        ]
        if not members and not base:
            continue
        noise_raw = noise_districtes_raw.get(district) or {}
        noise_metrics = noise_metrics_for_target(noise_raw)
        population_2022 = int(pop_district_2022.get(district, 0))
        row = {
            "codi": district,
            "nom": str(base.get("nom") or district_names.get(district) or "").strip(),
            "population_2026": int(
                base.get("population")
                or sum(int(member.get("population_2026") or 0) for member in members)
            ),
            "population_2022": population_2022,
            "trees": int(
                base.get("trees")
                or sum(int(member.get("trees") or 0) for member in members)
            ),
            "trees_per_1000_inhabitants": base.get("trees_per_1000_inhabitants"),
            "green_m2_per_inhabitant": None,
            **noise_metrics,
            **(traffic_district.get(district) or {
                "traffic_gauges": 0,
                "traffic_imd_mean": None,
                "traffic_imd_max": None,
            }),
        }
        # Ràtios de verd públic ponderades per població dels barris.
        members_green = [
            (float(member.get("green_m2_per_inhabitant")), int(member.get("population_2026") or 0))
            for member in members
            if isinstance(member.get("green_m2_per_inhabitant"), (int, float))
            and member.get("population_2026")
        ]
        row["green_m2_per_inhabitant"] = weighted(
            [(value, count) for value, count in members_green]
        )
        member_codes = [member["codi"] for member in members]
        for key, config in AIR_SOURCES.items():
            bands = combine_band_lengths(air["lengths"].get(key, {}), member_codes)
            mean, high_pct, length = air_metrics_for_bands(bands, config)
            row[config["field"]] = mean
            row[config["high_field"]] = high_pct
        day_pct = row.get("noise_traffic_day_high_pct")
        night_pct = row.get("noise_traffic_night_high_pct")
        row["noise_traffic_day_exposed"] = (
            int(round(population_2022 * day_pct / 100.0))
            if isinstance(day_pct, (int, float))
            else None
        )
        row["noise_traffic_night_exposed"] = (
            int(round(population_2022 * night_pct / 100.0))
            if isinstance(night_pct, (int, float))
            else None
        )
        districtes_payload[district] = row

    city_noise = noise_metrics_for_target(noise_ciutat_raw.get("city") or {})
    all_barri_list = list(barris_payload.values())
    city_members_codes = [row["codi"] for row in all_barri_list]
    city_air: dict[str, float | int | None] = {}
    for key, config in AIR_SOURCES.items():
        bands = combine_band_lengths(air["lengths"].get(key, {}), city_members_codes)
        mean, high_pct, length = air_metrics_for_bands(bands, config)
        city_air[config["field"]] = mean
        city_air[config["high_field"]] = high_pct
    city_row = {
        "population_2026": sum(int(row["population_2026"]) for row in all_barri_list),
        "population_2022": int(pop_city_2022),
        "trees": sum(int(row["trees"]) for row in all_barri_list),
        "trees_per_1000_inhabitants": None,
        "green_m2_per_inhabitant": weighted(
            [
                (float(row["green_m2_per_inhabitant"]), int(row["population_2026"]))
                for row in all_barri_list
                if isinstance(row.get("green_m2_per_inhabitant"), (int, float))
                and row.get("population_2026")
            ]
        ),
        **city_air,
        **city_noise,
        **traffic_city,
    }
    city_day = city_row.get("noise_traffic_day_high_pct")
    city_night = city_row.get("noise_traffic_night_high_pct")
    city_row["noise_traffic_day_exposed"] = (
        int(round(city_row["population_2022"] * city_day / 100.0))
        if isinstance(city_day, (int, float))
        else None
    )
    city_row["noise_traffic_night_exposed"] = (
        int(round(city_row["population_2022"] * city_night / 100.0))
        if isinstance(city_night, (int, float))
        else None
    )
    if city_row["population_2026"]:
        city_row["trees_per_1000_inhabitants"] = round(
            1000.0 * city_row["trees"] / city_row["population_2026"], 1
        )

    # Exposició territorial de les espècies (ponderació pels exemplars de cada barri).
    species_totals: dict[str, int] = defaultdict(int)
    for code, counts in species_counts.items():
        for key, count in counts.items():
            species_totals[key] += count
    min_species_trees = 100
    species_rows: list[dict] = []
    for key, trees in sorted(species_totals.items(), key=lambda item: (-item[1], item[0])):
        if key in species_markers or trees < min_species_trees:
            continue
        entry = species_meta.get(key) or {}
        per_barri_counts = species_counts
        def species_weighted(field: str, scale: float = 1.0) -> float | None:
            pairs: list[tuple[float, int]] = []
            for code, counts in per_barri_counts.items():
                count = int(counts.get(key, 0))
                if count <= 0:
                    continue
                row = barris_payload.get(code)
                if not row:
                    continue
                value = row.get(field)
                if isinstance(value, (int, float)):
                    pairs.append((float(value) * scale, count))
            if not pairs:
                return None
            result = weighted(pairs)
            return result

        species_rows.append(
            {
                "key": key,
                "scientific": str(entry.get("scientific") or "").strip(),
                "catalan": str(entry.get("catalan") or "").strip(),
                "trees": int(trees),
                "barris": sum(
                    1
                    for counts in per_barri_counts.values()
                    if int(counts.get(key, 0)) > 0
                ),
                "air_no2_mean": species_weighted("air_no2_mean"),
                "air_pm10_mean": species_weighted("air_pm10_mean"),
                "air_pm25_mean": species_weighted("air_pm25_mean"),
                "noise_traffic_day_high_pct": species_weighted("noise_traffic_day_high_pct"),
                "noise_traffic_night_high_pct": species_weighted("noise_traffic_night_high_pct"),
                "green_m2_per_inhabitant": species_weighted("green_m2_per_inhabitant"),
            }
        )

    # Validacions.
    if len(barris_payload) != 73:
        errors.append(f"expected 73 barris, got {len(barris_payload)}")
    if len(districtes_payload) != 10:
        errors.append(f"expected 10 districtes, got {len(districtes_payload)}")
    if set(barris_payload) != {normalize_code(code) for code in territory_barris}:
        errors.append("barri codes do not match territory_metrics.json")
    if sum(int(row["population_2022"]) for row in all_barri_list) != city_row["population_2022"]:
        errors.append("2022 population barri sum differs from city total")
    if sum(int(row["population_2026"]) for row in all_barri_list) != city_row["population_2026"]:
        errors.append("2026 population barri sum differs from city total")
    for key, coverage in air["coverage"].items():
        ratio = coverage.get("coverage_ratio")
        if ratio is None or abs(ratio - 1.0) > 0.02:
            errors.append(f"air coverage for {key} is {ratio}")
    for key, config in AIR_SOURCES.items():
        missing_air = [
            code for code, row in barris_payload.items()
            if row.get(config["field"]) is None
        ]
        if missing_air:
            errors.append(f"{key}: {len(missing_air)} barris sense cobertura de tram")
    for code, row in barris_payload.items():
        for field in (
            "air_no2_mean",
            "air_pm10_mean",
            "air_pm25_mean",
            "noise_traffic_day_high_pct",
            "noise_traffic_night_high_pct",
        ):
            value = row.get(field)
            if isinstance(value, (int, float)):
                if field.endswith("_pct") and not (0 <= value <= 100.0001):
                    errors.append(f"{code}: {field} out of range ({value})")
                if field.startswith("air_") and value < 0:
                    errors.append(f"{code}: negative {field}")
    # Validar agregats de població exposada i soroll entre nivells.
    for district, row in districtes_payload.items():
        members = [
            barri for barri in all_barri_list
            if barri.get("codi_districte") == district
        ]
        if not members:
            errors.append(f"districte {district} has no barris")
            continue
        if sum(int(member["population_2022"]) for member in members) != row["population_2022"]:
            errors.append(f"districte {district} 2022 population differs from barri sum")
        for field in ("noise_traffic_day_high_pct", "noise_traffic_night_high_pct"):
            official = row.get(field)
            member_pairs = [
                (float(member[field]), int(member["population_2022"]))
                for member in members
                if isinstance(member.get(field), (int, float)) and member.get("population_2022")
            ]
            aggregate = weighted(member_pairs)
            if official is not None and aggregate is not None and abs(official - aggregate) > 0.5:
                errors.append(
                    f"districte {district} {field}: official {official} vs weighted {aggregate}"
                )
    for field in (
        "noise_traffic_day_high_pct",
        "noise_traffic_night_high_pct",
    ):
        city_value = city_row.get(field)
        pairs = [
            (float(row[field]), int(row["population_2022"]))
            for row in all_barri_list
            if isinstance(row.get(field), (int, float)) and row.get("population_2022")
        ]
        aggregate = weighted(pairs)
        if city_value is not None and aggregate is not None and abs(city_value - aggregate) > 0.5:
            errors.append(f"city {field}: official {city_value} vs weighted {aggregate}")
    if int(city_row["traffic_gauges"] or 0) != traffic_stats["traffic_gauges_with_values"]:
        errors.append("traffic gauge count mismatch")

    payload = {
        "meta": {
            "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "air": {
                "dataset": "mapes-immissio-qualitat-aire",
                "source_year": 2024,
                "license": "CC BY 4.0",
                "unit": "µg/m³",
                "thresholds": {
                    key: config["threshold"] for key, config in AIR_SOURCES.items()
                },
                "method": (
                    "Longitud de cada tram de carrer dins dels polígons oficials de barris "
                    "(EPSG:25831). El valor representatiu de cada interval és el punt mitjà; "
                    "els intervals oberts per dalt es prenen pel límit inferior. La mitjana "
                    "territorial es pondera per longitud de tram. El percentatge alt és la "
                    "longitud de tram amb límit inferior de l'interval igual o superior al "
                    "llindar."
                ),
                "coverage": air["coverage"],
            },
            "noise": {
                "dataset": "poblacio-exposada-mapa-estrategic-soroll",
                "source_year": 2022,
                "license": "CC BY 4.0",
                "population_reference": "2022",
                "population_source": "pad_mdbas_2022.csv (1 de gener de 2022)",
                "sources": NOISE_FONTS,
                "periods": {
                    period: {"threshold_db": threshold}
                    for period, threshold in NOISE_PERIOD_THRESHOLDS.items()
                },
                "method": (
                    "Percentatge oficial de població exposada a cada interval de dB(A) segons "
                    "font i període. El percentatge alt suma els intervals amb límit inferior "
                    "igual o superior al llindar (65 dB(A) de dia/Lden i 55 dB(A) de nit per a "
                    "trànsit viari). Els valors de barri, districte i ciutat són els oficials "
                    "del dataset; la població exposada estimada multiplica el percentatge pel "
                    "padró de 2022."
                ),
            },
            "traffic": {
                "dataset": "aforaments-descriptiu i aforaments-detall",
                "source_year": 2025,
                "license": "CC BY 4.0",
                "scope": "Aforaments de trànsit i rondes (exclou bicicletes)",
                "value": "IMD laborable mitjà dels mesos de 2025",
                "note": (
                    "Els aforaments de rondes sense barri o districte assignat només compten "
                    "al total de la ciutat; un barri sense aparell queda buit, no zero."
                ),
                "stats": traffic_stats,
            },
            "species": {
                "quarter": quarter,
                "min_trees": min_species_trees,
                "method": (
                    "Mitjana ponderada per nombre d'exemplars de l'espècie a cada barri "
                    "(2026_3T, tots els àmbits) de la mètrica del barri. És una exposició "
                    "territorial aproximada, no una mesura al carrer de cada arbre."
                ),
                "stats": species_stats,
            },
            "population": pop_stats,
            "note": (
                "Aire, soroll i trànsit són indicadors d'exposició territorial amb anys de "
                "referència diferents (aire 2024, soroll 2022, trànsit 2025, arbrat 2026_3T). "
                "No demostren que l'arbrat redueixi la contaminació ni el soroll; són "
                "correlacions territorials i no causals. Vegeu /metodologia/."
            ),
            "totals": {
                "city": city_row,
                "validation_ok": not errors,
                "validation_errors": errors,
            },
        },
        "barris": barris_payload,
        "districtes": districtes_payload,
        "species_exposure": species_rows,
    }

    if errors:
        for error in errors:
            print(f"AIR_NOISE VALIDATION FAILED: {error}")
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

    out_path = data_dir / "air_noise_metrics.json"
    out_path.write_text(
        json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n",
        encoding="utf-8",
    )
    shown = str(out_path.relative_to(ROOT)) if out_path.is_relative_to(ROOT) else str(out_path)
    print(f"Wrote {shown} ({out_path.stat().st_size / 1024:.1f} KiB)")

    quality_path = data_dir / "quality_report.json"
    if quality_path.exists():
        report = json.loads(quality_path.read_text(encoding="utf-8"))
        city = payload["meta"]["totals"]["city"]
        report["air_noise_metrics"] = {
            "validation_ok": True,
            "air_source_year": 2024,
            "noise_source_year": 2022,
            "traffic_source_year": 2025,
            "barris": len(payload["barris"]),
            "districtes": len(payload["districtes"]),
            "species_exposure": len(payload["species_exposure"]),
            "city": {
                "air_no2_mean": city.get("air_no2_mean"),
                "air_pm10_mean": city.get("air_pm10_mean"),
                "air_pm25_mean": city.get("air_pm25_mean"),
                "noise_traffic_day_high_pct": city.get("noise_traffic_day_high_pct"),
                "noise_traffic_night_high_pct": city.get("noise_traffic_night_high_pct"),
                "noise_traffic_day_exposed": city.get("noise_traffic_day_exposed"),
                "traffic_imd_mean": city.get("traffic_imd_mean"),
                "traffic_gauges": city.get("traffic_gauges"),
            },
        }
        quality_path.write_text(
            json.dumps(report, ensure_ascii=False, separators=(",", ":")) + "\n",
            encoding="utf-8",
        )

    print(
        f"Air/noise OK: {len(payload['barris'])} barris, {len(payload['districtes'])} districtes, "
        f"{len(payload['species_exposure'])} espècies; NO2 {city.get('air_no2_mean')}, "
        f"soroll dia {city.get('noise_traffic_day_high_pct')} %, "
        f"soroll nit {city.get('noise_traffic_night_high_pct')} %"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
