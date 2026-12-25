#!/usr/bin/env python3
"""Sequera i arbrat: context climàtic de Barcelona i variació de l'inventari.

Llegeix les sèries mensuals de precipitació (1786–actualitat) i temperatura
(1780–actualitat) de Barcelona (Meteo.cat, Open Data BCN) i les creua amb
`species_timeseries.json` per calcular la variació d'exemplars per espècie i
àmbit durant la sequera 2022–2024.

La finestra per defecte és 2021_4T (base) -> 2024_4T (final), que cobreix els
tres anys de sequera sense el salt de reclassificacions de les palmàcies del
2025_1T. Els resultats són una coincidència temporal, no una relació causal:
l'inventari registra estat per trimestre i no la causa de les retirades.

Genera `drought_metrics.json` i anota el resum a `quality_report.json`.
"""

from __future__ import annotations

import argparse
import csv
import json
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_DATA_DIR = ROOT / "public" / "data"
DEFAULT_REF_DIR = ROOT / "dades"

SCOPES = ("viari", "zona", "parcs", "total")
SCOPE_LABELS = {
    "viari": "Viari",
    "zona": "Zona",
    "parcs": "Parcs",
    "total": "Tota la ciutat",
}
BASE_QUARTER = "2021_4T"
END_QUARTER = "2024_4T"
DROUGHT_START_QUARTER = "2022_1T"
CLIMATE_FIRST_YEAR = 2018
NORMAL_START_YEAR = 1991
NORMAL_END_YEAR = 2020
MIN_CLIMATE_END_YEAR = 2025


def parse_quarter(quarter: str) -> tuple[int, int]:
    year_text, term_text = quarter.split("_")
    return int(year_text), int(term_text.rstrip("T"))


def quarter_label(year: int, term: int) -> str:
    return f"{year}_{term}T"


def quarter_range(start: str, end: str) -> list[str]:
    start_year, start_term = parse_quarter(start)
    end_year, end_term = parse_quarter(end)
    quarters: list[str] = []
    year, term = start_year, start_term
    while (year, term) <= (end_year, end_term):
        quarters.append(quarter_label(year, term))
        term += 1
        if term > 4:
            year += 1
            term = 1
    return quarters


def parse_value(raw: str | None) -> float | None:
    text = (raw or "").strip()
    if not text or text in {"..", "-", "NA", "NaN"}:
        return None
    try:
        return float(text.replace(",", "."))
    except ValueError:
        return None


def load_monthly(
    path: Path, value_field: str
) -> tuple[dict[int, dict[int, float]], list[str]]:
    errors: list[str] = []
    monthly: dict[int, dict[int, float]] = defaultdict(dict)
    if not path.exists():
        raise SystemExit(f"Missing required file: {path}")
    with path.open(encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        if not reader.fieldnames:
            raise SystemExit(f"Empty CSV: {path}")
        for line_no, row in enumerate(reader, start=2):
            try:
                year = int((row.get("Any") or "").strip())
                month = int((row.get("Mes") or "").strip())
            except ValueError:
                errors.append(f"{path.name}: invalid year/month at line {line_no}")
                continue
            if not 1 <= month <= 12:
                errors.append(f"{path.name}: invalid month {month} at line {line_no}")
                continue
            value = parse_value(row.get(value_field))
            if value is None:
                errors.append(
                    f"{path.name}: missing {value_field} at line {line_no}"
                )
                continue
            if month in monthly[year]:
                errors.append(
                    f"{path.name}: duplicate month {year}-{month:02d} at line {line_no}"
                )
                continue
            monthly[year][month] = value
    if not monthly:
        errors.append(f"{path.name}: no rows")
        return monthly, errors
    first_year, last_year = min(monthly), max(monthly)
    for year in range(first_year, last_year + 1):
        months = monthly.get(year, {})
        missing = [month for month in range(1, 13) if month not in months]
        if missing:
            errors.append(
                f"{path.name}: incomplete year {year} (missing months {missing})"
            )
    return dict(monthly), errors


def aggregate_climate(monthly: dict[int, dict[int, float]]) -> dict:
    quarters: dict[tuple[int, int], float | None] = {}
    annual: dict[int, float | None] = {}
    for year, months in monthly.items():
        for term in (1, 2, 3, 4):
            values = [months.get(month) for month in range((term - 1) * 3 + 1, term * 3 + 1)]
            if all(value is not None for value in values):
                quarters[(year, term)] = sum(values)  # type: ignore[arg-type]
            else:
                quarters[(year, term)] = None
        values = [months.get(month) for month in range(1, 13)]
        annual[year] = sum(values) if all(v is not None for v in values) else None  # type: ignore[arg-type]
    return {"quarters": quarters, "annual": annual}


def aggregate_temperature(monthly: dict[int, dict[int, float]]) -> dict:
    quarters: dict[tuple[int, int], float | None] = {}
    annual: dict[int, float | None] = {}
    for year, months in monthly.items():
        for term in (1, 2, 3, 4):
            values = [months.get(month) for month in range((term - 1) * 3 + 1, term * 3 + 1)]
            quarters[(year, term)] = (
                sum(values) / len(values) if all(value is not None for value in values) else None
            )
        values = [months.get(month) for month in range(1, 13)]
        annual[year] = (
            sum(values) / len(values) if all(value is not None for value in values) else None
        )
    return {"quarters": quarters, "annual": annual}


def normal_quarter_mean(
    series: dict[tuple[int, int], float | None], term: int
) -> float | None:
    values = [series.get((year, term)) for year in range(NORMAL_START_YEAR, NORMAL_END_YEAR + 1)]
    if any(value is None for value in values):
        return None
    return sum(values) / len(values)  # type: ignore[arg-type]


def normal_annual_mean(series: dict[int, float | None]) -> float | None:
    values = [series.get(year) for year in range(NORMAL_START_YEAR, NORMAL_END_YEAR + 1)]
    if any(value is None for value in values):
        return None
    return sum(values) / len(values)  # type: ignore[arg-type]


def species_display(entry: dict) -> tuple[str, str]:
    scientific = str(entry.get("scientific") or "").strip()
    catalan = str(entry.get("catalan") or "").strip()
    if scientific in {"-", "None"}:
        scientific = ""
    if catalan in {"-", "None"}:
        catalan = ""
    return scientific, catalan


def species_genus(key: str) -> str:
    parts = key.split()
    if not parts:
        return ""
    return parts[1] if parts[0] == "x" and len(parts) > 1 else parts[0]


def detect_suspect_swaps(
    species_payload: dict,
    quarter_index: dict[str, int],
    window_quarters: list[str],
) -> tuple[dict[str, dict[str, dict]], list[dict]]:
    """Detecta possibles reclassificacions dins de la finestra.

    Marca una espècie quan, en un mateix trimestre i àmbit, perd o guanya
    exemplars de manera important i una altra del mateix gènere o nom català
    fa el moviment oposat de mida semblant. És una salvaguarda per no vendre
    canvis d'etiquetatge com a pèrdues o guanys reals.
    """
    suspects: dict[str, dict[str, dict]] = {scope: {} for scope in SCOPES}
    summary: list[dict] = []
    for scope in SCOPES:
        for previous_q, current_q in zip(window_quarters, window_quarters[1:]):
            prev_idx = quarter_index[previous_q]
            cur_idx = quarter_index[current_q]
            deltas: dict[str, int] = {}
            previous_values: dict[str, int] = {}
            for key, entry in species_payload.items():
                if "marker" in entry:
                    continue
                values = (entry.get("values") or {}).get(scope) or []
                if len(values) <= cur_idx:
                    continue
                before, after = values[prev_idx], values[cur_idx]
                if before is None or after is None:
                    continue
                deltas[key] = int(after) - int(before)
                previous_values[key] = int(before)
            drops = [
                (key, delta)
                for key, delta in deltas.items()
                if delta <= -40 and previous_values.get(key, 0) > 0
            ]
            rises = [(key, delta) for key, delta in deltas.items() if delta >= 40]
            for drop_key, drop_delta in drops:
                drop_entry = species_payload.get(drop_key) or {}
                drop_genus = species_genus(drop_key)
                drop_catalan = str(drop_entry.get("catalan") or "").strip().lower()
                for rise_key, rise_delta in rises:
                    if rise_key == drop_key:
                        continue
                    rise_entry = species_payload.get(rise_key) or {}
                    rise_catalan = str(rise_entry.get("catalan") or "").strip().lower()
                    same_genus = bool(drop_genus) and drop_genus == species_genus(rise_key)
                    same_catalan = bool(drop_catalan) and drop_catalan == rise_catalan
                    if not (same_genus or same_catalan):
                        continue
                    tolerance = max(15, 0.35 * max(abs(drop_delta), rise_delta))
                    if abs(abs(drop_delta) - rise_delta) > tolerance:
                        continue
                    reason = (
                        f"possible reclassificació amb {rise_key} el {current_q} "
                        f"({drop_delta:+d} / {rise_delta:+d})"
                    )
                    for key in (drop_key, rise_key):
                        if key in suspects[scope]:
                            continue
                        suspects[scope][key] = {
                            "quarter": current_q,
                            "counterpart": rise_key if key == drop_key else drop_key,
                            "delta": drop_delta if key == drop_key else rise_delta,
                            "reason": reason,
                        }
                        summary.append(
                            {
                                "scope": scope,
                                "key": key,
                                "counterpart": rise_key if key == drop_key else drop_key,
                                "quarter": current_q,
                                "delta": drop_delta if key == drop_key else rise_delta,
                            }
                        )
    return suspects, summary


def build_payload(data_dir: Path, ref_dir: Path) -> tuple[dict, list[str]]:
    errors: list[str] = []
    precipitation_path = ref_dir / "precipitacio_hist_bcn.csv"
    temperature_path = ref_dir / "temperatures_hist_bcn.csv"
    species_path = data_dir / "species_timeseries.json"
    scope_path = data_dir / "scope_timeseries.json"
    for path in (species_path, scope_path):
        if not path.exists():
            raise SystemExit(f"Missing required file: {path}")

    precipitation_monthly, precipitation_errors = load_monthly(
        precipitation_path, "Precipitacions"
    )
    temperature_monthly, temperature_errors = load_monthly(
        temperature_path, "Temperatura"
    )
    errors.extend(precipitation_errors)
    errors.extend(temperature_errors)

    precipitation = aggregate_climate(precipitation_monthly)
    temperature = aggregate_temperature(temperature_monthly)

    latest_year = min(max(precipitation_monthly), max(temperature_monthly))
    if latest_year < MIN_CLIMATE_END_YEAR:
        errors.append(
            f"climate series ends at {latest_year}, expected at least {MIN_CLIMATE_END_YEAR}"
        )
    climate_end_quarter = quarter_label(latest_year, 4)
    climatological_quarters = quarter_range(
        quarter_label(CLIMATE_FIRST_YEAR, 1), climate_end_quarter
    )

    normals_quarters: dict[str, dict[str, float | None]] = {}
    for term in (1, 2, 3, 4):
        precip_normal = normal_quarter_mean(precipitation["quarters"], term)
        temp_normal = normal_quarter_mean(temperature["quarters"], term)
        if precip_normal is None or temp_normal is None:
            errors.append(f"missing climate normal for quarter {term} ({NORMAL_START_YEAR}-{NORMAL_END_YEAR})")
        normals_quarters[str(term)] = {
            "precipitation_mm": round(precip_normal, 2) if precip_normal is not None else None,
            "temperature_c": round(temp_normal, 2) if temp_normal is not None else None,
        }
    normal_precip_annual = normal_annual_mean(precipitation["annual"])
    normal_temp_annual = normal_annual_mean(temperature["annual"])
    if normal_precip_annual is None or normal_temp_annual is None:
        errors.append("missing annual climate normal")

    quarter_rows: list[dict] = []
    quarter_by_name: dict[str, dict] = {}
    for quarter in climatological_quarters:
        year, term = parse_quarter(quarter)
        precip_value = precipitation["quarters"].get((year, term))
        temp_value = temperature["quarters"].get((year, term))
        normal_q = normals_quarters[str(term)]
        precip_normal = normal_q["precipitation_mm"]
        temp_normal = normal_q["temperature_c"]
        precip_anomaly_pct = (
            round((precip_value - precip_normal) / precip_normal * 100, 1)
            if precip_value is not None and precip_normal not in (None, 0)
            else None
        )
        temp_anomaly = (
            round(temp_value - temp_normal, 2)
            if temp_value is not None and temp_normal is not None
            else None
        )
        row = {
            "quarter": quarter,
            "precipitation_mm": round(precip_value, 1) if precip_value is not None else None,
            "precipitation_anomaly_pct": precip_anomaly_pct,
            "temperature_c": round(temp_value, 1) if temp_value is not None else None,
            "temperature_anomaly_c": temp_anomaly,
        }
        quarter_rows.append(row)
        quarter_by_name[quarter] = row

    annual_rows: list[dict] = []
    all_years = sorted(set(precipitation["annual"]) | set(temperature["annual"]))
    for year in all_years:
        precip_value = precipitation["annual"].get(year)
        temp_value = temperature["annual"].get(year)
        annual_rows.append(
            {
                "year": year,
                "precipitation_mm": round(precip_value, 1) if precip_value is not None else None,
                "temperature_c": round(temp_value, 1) if temp_value is not None else None,
            }
        )

    species_doc = json.loads(species_path.read_text(encoding="utf-8"))
    species_payload = species_doc.get("species") or {}
    quarters = species_doc.get("meta", {}).get("quarters") or species_doc.get("quarters") or []
    quarter_index = {queue: idx for idx, queue in enumerate(quarters)}
    for required_quarter in (BASE_QUARTER, END_QUARTER):
        if required_quarter not in quarter_index:
            errors.append(f"inventory quarter {required_quarter} not found in species_timeseries.json")
    if errors:
        return {}, errors

    base_idx = quarter_index[BASE_QUARTER]
    end_idx = quarter_index[END_QUARTER]
    drought_quarters = quarter_range(DROUGHT_START_QUARTER, END_QUARTER)
    for queue in drought_quarters:
        if queue not in quarter_index:
            errors.append(f"drought quarter {queue} not found in inventory")
    if errors:
        return {}, errors

    base_index_q = quarter_index[BASE_QUARTER]
    window_quarters = [BASE_QUARTER] + drought_quarters
    suspects, suspect_summary = detect_suspect_swaps(
        species_payload, quarter_index, window_quarters
    )

    break_keys: dict[str, dict] = {}
    for key, entry in species_payload.items():
        if "marker" in entry:
            continue
        breaks = [
            queue
            for queue in (entry.get("breaks") or [])
            if queue in quarter_index
            and base_index_q < quarter_index[queue] <= end_idx
        ]
        if breaks:
            break_keys[key] = {
                "scientific": str(entry.get("scientific") or ""),
                "catalan": str(entry.get("catalan") or ""),
                "breaks": breaks,
                "note": str(entry.get("note") or ""),
            }

    species_catalog: dict[str, dict] = {}
    changes: dict[str, list[dict]] = {scope: [] for scope in SCOPES}
    for key, entry in species_payload.items():
        if "marker" in entry:
            continue
        scientific, catalan = species_display(entry)
        species_catalog[key] = {"scientific": scientific, "catalan": catalan}
        values_by_scope = entry.get("values") or {}
        for scope in SCOPES:
            values = values_by_scope.get(scope) or []
            if len(values) <= max(base_idx, end_idx):
                continue
            start_value, end_value = values[base_idx], values[end_idx]
            if start_value is None or end_value is None:
                continue
            start_count, end_count = int(start_value), int(end_value)
            if start_count == 0 and end_count == 0:
                continue
            delta = end_count - start_count
            pct = round(delta / start_count * 100, 1) if start_count > 0 else None
            record = {
                "key": key,
                "base": start_count,
                "end": end_count,
                "delta": delta,
                "pct": pct,
            }
            if key in break_keys:
                record["break"] = True
            if key in suspects[scope]:
                record["suspect"] = True
            changes[scope].append(record)
    for scope in SCOPES:
        changes[scope].sort(key=lambda item: (item["delta"], item["key"]))

    # Validació dels totals: inventari per àmbit = espècies reals + marcadors.
    scope_doc = json.loads(scope_path.read_text(encoding="utf-8"))
    scope_quarters = scope_doc.get("meta", {}).get("quarters") or scope_doc.get("quarters") or []
    scope_index = {queue: idx for idx, queue in enumerate(scope_quarters)}
    for required_quarter in (BASE_QUARTER, END_QUARTER):
        if required_quarter not in scope_index:
            errors.append(f"{required_quarter} not found in scope_timeseries.json")
    if not errors:
        for quarter in (BASE_QUARTER, END_QUARTER):
            sp_idx = quarter_index[quarter]
            sc_idx = scope_index[quarter]
            for scope in ("viari", "zona", "parcs"):
                real_sum = 0
                marker_sum = 0
                for entry in species_payload.values():
                    values = (entry.get("values") or {}).get(scope) or []
                    value = values[sp_idx] if len(values) > sp_idx else None
                    if value is None:
                        continue
                    if "marker" in entry:
                        marker_sum += int(value)
                    else:
                        real_sum += int(value)
                scope_values = ((scope_doc.get("scopes") or {}).get(scope) or {}).get("values") or []
                expected = scope_values[sc_idx] if len(scope_values) > sc_idx else None
                if expected is None:
                    errors.append(f"{scope} {quarter}: missing scope total")
                elif real_sum + marker_sum != int(expected):
                    errors.append(
                        f"{scope} {quarter}: species total {real_sum} + markers {marker_sum} "
                        f"!= scope total {expected}"
                    )

    drought_rows = [quarter_by_name[queue] for queue in drought_quarters]
    precip_values = [row["precipitation_mm"] for row in drought_rows if row["precipitation_mm"] is not None]
    precip_normals = [normals_quarters[str(parse_quarter(queue)[1])]["precipitation_mm"] for queue in drought_quarters]
    temp_values = [row["temperature_c"] for row in drought_rows if row["temperature_c"] is not None]
    temp_normals = [normals_quarters[str(parse_quarter(queue)[1])]["temperature_c"] for queue in drought_quarters]
    if len(precip_values) != len(drought_quarters) or any(v is None for v in precip_normals):
        errors.append("incomplete precipitation data for drought quarters")
    if len(temp_values) != len(drought_quarters) or any(v is None for v in temp_normals):
        errors.append("incomplete temperature data for drought quarters")
    drought_summary: dict = {}
    if not errors:
        precip_total = sum(precip_values)
        precip_normal_total = sum(precip_normals)  # type: ignore[arg-type]
        temp_average = sum(temp_values) / len(temp_values)
        temp_normal_average = sum(temp_normals) / len(temp_normals)  # type: ignore[arg-type]
        drought_summary = {
            "quarters": len(drought_quarters),
            "precipitation_mm": round(precip_total, 1),
            "normal_precipitation_mm": round(precip_normal_total, 1),
            "precipitation_deficit_pct": round(
                (precip_total - precip_normal_total) / precip_normal_total * 100, 1
            ),
            "temperature_c": round(temp_average, 2),
            "normal_temperature_c": round(temp_normal_average, 2),
            "temperature_anomaly_c": round(temp_average - temp_normal_average, 2),
            "dry_quarters": sum(
                1 for row in drought_rows
                if row["precipitation_anomaly_pct"] is not None
                and row["precipitation_anomaly_pct"] < -20
            ),
            "warm_quarters": sum(
                1 for row in drought_rows
                if row["temperature_anomaly_c"] is not None
                and row["temperature_anomaly_c"] > 0
            ),
        }

    if errors:
        return {}, errors

    payload = {
        "meta": {
            "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "climate": {
                "precipitation": {
                    "dataset": "precipitacio-hist-bcn",
                    "institution": "Servei Meteorològic de Catalunya (Meteo.cat)",
                    "license": "CC BY 4.0",
                    "source_url": "https://opendata-ajuntament.barcelona.cat/data/ca/dataset/precipitacio-hist-bcn",
                    "first_year": min(precipitation_monthly),
                    "last_year": max(precipitation_monthly),
                    "months": sum(len(months) for months in precipitation_monthly.values()),
                },
                "temperature": {
                    "dataset": "temperatures-hist-bcn",
                    "institution": "Servei Meteorològic de Catalunya (Meteo.cat)",
                    "license": "CC BY 4.0",
                    "source_url": "https://opendata-ajuntament.barcelona.cat/data/ca/dataset/temperatures-hist-bcn",
                    "first_year": min(temperature_monthly),
                    "last_year": max(temperature_monthly),
                    "months": sum(len(months) for months in temperature_monthly.values()),
                },
                "normals_period": [NORMAL_START_YEAR, NORMAL_END_YEAR],
                "latest_quarter": climate_end_quarter,
            },
            "inventory": {
                "base_quarter": BASE_QUARTER,
                "end_quarter": END_QUARTER,
                "drought_quarters": drought_quarters,
                "scopes": SCOPE_LABELS,
                "min_baseline_for_percent": 20,
                "excluded_breaks": break_keys,
                "suspect_reclassifications": suspect_summary,
            },
            "drought_summary": drought_summary,
            "normal": {
                "annual_precipitation_mm": round(normal_precip_annual, 1),
                "annual_temperature_c": round(normal_temp_annual, 2),
                "quarters": normals_quarters,
            },
            "note": (
                "Les anomalies climàtiques són diferències respecte de la normal 1991–2020 "
                "de la sèrie de Barcelona (Meteo.cat). La variació de l'inventari compara "
                "el 2021_4T amb el 2024_4T. És una coincidència temporal, no una relació causal: "
                "l'inventari és un estat per trimestre i no registra la causa de les retirades. "
                "Els valors marcats com a trencament o possible reclassificació queden exclosos "
                "dels rànquings. Veure /metodologia/ i arbrat-roadmap.md."
            ),
        },
        "annual": annual_rows,
        "quarters": quarter_rows,
        "normal": {
            "annual_precipitation_mm": round(normal_precip_annual, 1),
            "annual_temperature_c": round(normal_temp_annual, 2),
            "quarters": normals_quarters,
        },
        "species": species_catalog,
        "changes": changes,
    }
    return payload, []


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data-dir", default=str(DEFAULT_DATA_DIR))
    parser.add_argument("--ref-dir", default=str(DEFAULT_REF_DIR))
    parser.add_argument("--out-dir", default=None)
    args = parser.parse_args(argv)
    data_dir = Path(args.data_dir)
    ref_dir = Path(args.ref_dir)
    out_dir = Path(args.out_dir) if args.out_dir else data_dir

    payload, errors = build_payload(data_dir, ref_dir)
    if errors:
        for error in errors:
            print(f"DROUGHT VALIDATION FAILED: {error}")
        return 2

    out_dir.mkdir(parents=True, exist_ok=True)
    out_path = out_dir / "drought_metrics.json"
    out_path.write_text(
        json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n",
        encoding="utf-8",
    )
    shown = str(out_path.relative_to(ROOT)) if out_path.is_relative_to(ROOT) else str(out_path)
    print(f"Wrote {shown} ({out_path.stat().st_size / 1024:.1f} KiB)")

    summary = payload["meta"]["drought_summary"]
    excluded_breaks = len(payload["meta"]["inventory"]["excluded_breaks"])
    suspects = len(payload["meta"]["inventory"]["suspect_reclassifications"])
    quality_path = out_dir / "quality_report.json"
    if quality_path.exists():
        report = json.loads(quality_path.read_text(encoding="utf-8"))
        report["drought_metrics"] = {
            "base_quarter": BASE_QUARTER,
            "end_quarter": END_QUARTER,
            "drought_quarters": summary.get("quarters"),
            "climate_latest_quarter": payload["meta"]["climate"]["latest_quarter"],
            "precipitation_deficit_pct": summary.get("precipitation_deficit_pct"),
            "temperature_anomaly_c": summary.get("temperature_anomaly_c"),
            "species_count": len(payload["species"]),
            "breaks_excluded": excluded_breaks,
            "suspect_reclassifications": suspects,
            "validation_ok": True,
        }
        quality_path.write_text(
            json.dumps(report, ensure_ascii=False, separators=(",", ":")) + "\n",
            encoding="utf-8",
        )

    print(
        f"Drought OK: {BASE_QUARTER}->{END_QUARTER}, "
        f"{len(payload['species'])} espècies, "
        f"dèficit pluja {summary.get('precipitation_deficit_pct')} %, "
        f"anomalia temp {summary.get('temperature_anomaly_c')} °C, "
        f"{excluded_breaks} espècies amb trencament i {suspects} possibles reclassificacions"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
