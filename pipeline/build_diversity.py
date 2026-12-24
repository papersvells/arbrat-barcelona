#!/usr/bin/env python3
"""Diversitat (Shannon/Simpson) i concentració per ciutat i districte.

Llegeix `territory_timeseries.json` i `species_timeseries.json` de public/data
i genera `diversity.json` amb les sèries per trimestre i àmbit. Els marcadors
de l'inventari i els exemplars sense districte conegut queden exclosos dels
càlculs (es compten a la metainformació i al quality_report).
"""

from __future__ import annotations

import argparse
import json
import math
import re
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_DATA_DIR = ROOT / "public" / "data"

SCOPES = ("viari", "zona", "parcs", "total")
SCOPE_LABELS = {
    "viari": "Viari",
    "zona": "Zona",
    "parcs": "Parcs",
    "total": "Tota la ciutat",
}
METRIC_KEYS = (
    "total",
    "richness",
    "shannon",
    "shannon_effective",
    "simpson",
    "simpson_effective",
    "pielou",
    "top5_share",
)


def pad_code(value: object) -> str:
    text = str(value or "").strip()
    if not text.isdigit():
        return ""
    number = int(text)
    if number < 1 or number > 99:
        return ""
    return f"{number:02d}"


def species_name(key: str, species_payload: dict) -> str:
    entry = species_payload.get(key) or {}
    for field in ("catalan", "scientific"):
        value = str(entry.get(field) or "").strip()
        if value and value not in {"-", "None"}:
            return value
    return key


def metrics_from_counts(counts: Counter) -> dict | None:
    total = sum(counts.values())
    if total <= 0:
        return None
    probabilities = [count / total for count in counts.values() if count > 0]
    richness = len(probabilities)
    shannon = -sum(p * math.log(p) for p in probabilities)
    sum_squares = sum(p * p for p in probabilities)
    simpson = 1.0 - sum_squares
    shannon_effective = math.exp(shannon)
    simpson_effective = 1.0 / sum_squares if sum_squares > 0 else None
    pielou = shannon / math.log(richness) if richness > 1 else None
    top5_share = sum(sorted(probabilities, reverse=True)[:5])
    return {
        "total": int(total),
        "richness": richness,
        "shannon": round(shannon, 4),
        "shannon_effective": round(shannon_effective, 2),
        "simpson": round(simpson, 4),
        "simpson_effective": round(simpson_effective, 2)
        if simpson_effective is not None
        else None,
        "pielou": round(pielou, 4) if pielou is not None else None,
        "top5_share": round(top5_share, 4),
    }


def empty_series(quarter_count: int) -> dict:
    return {
        scope: {metric: [None] * quarter_count for metric in METRIC_KEYS}
        for scope in SCOPES
    }


def top_species(
    counts: Counter, total: int, species_payload: dict, limit: int = 5
) -> list[dict]:
    if total <= 0:
        return []
    rows = []
    for key, count in sorted(counts.items(), key=lambda item: (-item[1], item[0]))[:limit]:
        rows.append(
            {
                "key": key,
                "name": species_name(key, species_payload),
                "count": int(count),
                "share": round(count / total, 4),
            }
        )
    return rows


def validate(
    district_names: dict[str, str],
    city_counts: dict,
    district_counts: dict,
    city_series: dict,
    quarter_count: int,
) -> list[str]:
    errors: list[str] = []
    if len(district_names) != 10:
        errors.append(f"expected 10 districts, found {len(district_names)}")
    for scope in SCOPES:
        for quarter_index in range(quarter_count):
            city_total = sum(city_counts[scope][quarter_index].values())
            district_total = sum(
                sum(counts[scope][quarter_index].values())
                for counts in district_counts.values()
            )
            if city_total != district_total:
                errors.append(
                    f"{scope} q{quarter_index}: city total {city_total} != districts {district_total}"
                )
            values = {
                metric: city_series[scope][metric][quarter_index] for metric in METRIC_KEYS
            }
            if values["total"] is None:
                continue
            if values["richness"] is None or values["richness"] > values["total"]:
                errors.append(f"{scope} q{quarter_index}: invalid richness")
            if values["shannon"] is None or values["shannon"] < 0:
                errors.append(f"{scope} q{quarter_index}: invalid Shannon")
            if values["simpson"] is None or not 0 <= values["simpson"] <= 1:
                errors.append(f"{scope} q{quarter_index}: invalid Simpson")
            if values["top5_share"] is None or not 0 <= values["top5_share"] <= 1:
                errors.append(f"{scope} q{quarter_index}: invalid top5_share")
            if values["pielou"] is not None and not 0 <= values["pielou"] <= 1:
                errors.append(f"{scope} q{quarter_index}: invalid Pielou")
    return errors


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data-dir", default=str(DEFAULT_DATA_DIR))
    parser.add_argument("--out-dir", default=None)
    args = parser.parse_args(argv)
    data_dir = Path(args.data_dir)
    out_dir = Path(args.out_dir) if args.out_dir else data_dir

    territory_path = data_dir / "territory_timeseries.json"
    species_path = data_dir / "species_timeseries.json"
    for path in (territory_path, species_path):
        if not path.exists():
            raise SystemExit(f"Missing required file: {path}")

    territory = json.loads(territory_path.read_text(encoding="utf-8"))
    species_payload = json.loads(species_path.read_text(encoding="utf-8")).get("species", {})
    quarters = territory["meta"]["quarters"]
    quarter_count = len(quarters)
    latest_index = quarter_count - 1
    latest_quarter = quarters[-1]
    species_keys = territory["meta"]["species_index"]
    marker_keys = set(territory["meta"].get("marker_species") or [])

    territories = territory["territories"]
    district_names: dict[str, str] = {}
    for item in territories:
        code = pad_code(item.get("codi_districte"))
        name = str(item.get("nom_districte") or "").strip()
        if code and name and name.lower() not in {"none", "desconegut"}:
            district_names.setdefault(code, name)
    district_names = dict(sorted(district_names.items()))

    city_counts = {
        scope: [Counter() for _ in range(quarter_count)] for scope in SCOPES
    }
    district_counts = {
        code: {scope: [Counter() for _ in range(quarter_count)] for scope in SCOPES}
        for code in district_names
    }
    markers_latest = 0
    unknown_district_latest = 0

    for territory_idx, q_idx, s_idx, count in zip(
        territory["rows_t"],
        territory["rows_q"],
        territory["rows_s"],
        territory["rows_n"],
    ):
        if count <= 0:
            continue
        item = territories[territory_idx]
        scope = item.get("scope")
        if scope not in SCOPES or scope == "total":
            continue
        species_key = species_keys[s_idx]
        if species_key in marker_keys:
            if q_idx == latest_index:
                markers_latest += count
            continue
        district_code = pad_code(item.get("codi_districte"))
        if district_code not in district_counts:
            if q_idx == latest_index:
                unknown_district_latest += count
            continue
        for target_scope in (scope, "total"):
            city_counts[target_scope][q_idx][species_key] += count
            district_counts[district_code][target_scope][q_idx][species_key] += count

    city_series = empty_series(quarter_count)
    for scope in SCOPES:
        for q_idx in range(quarter_count):
            metrics = metrics_from_counts(city_counts[scope][q_idx])
            if metrics:
                for metric, value in metrics.items():
                    city_series[scope][metric][q_idx] = value

    district_payload: dict[str, dict] = {}
    for code, name in district_names.items():
        series = empty_series(quarter_count)
        for scope in SCOPES:
            for q_idx in range(quarter_count):
                metrics = metrics_from_counts(district_counts[code][scope][q_idx])
                if metrics:
                    for metric, value in metrics.items():
                        series[scope][metric][q_idx] = value
        latest_counts = district_counts[code]["total"][latest_index]
        latest_total = sum(latest_counts.values())
        district_payload[code] = {
            "nom": name,
            "series": series,
            "top_species": top_species(latest_counts, latest_total, species_payload),
        }

    errors = validate(district_names, city_counts, district_counts, city_series, quarter_count)
    if errors:
        for error in errors:
            print(f"DIVERSITY VALIDATION FAILED: {error}")
        return 2

    latest_city_counts = city_counts["total"][latest_index]
    latest_city_total = sum(latest_city_counts.values())
    payload = {
        "meta": {
            "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "quarters": quarters,
            "latest_quarter": latest_quarter,
            "scopes": SCOPE_LABELS,
            "metrics": list(METRIC_KEYS),
            "excluded_latest": {
                "markers": int(markers_latest),
                "unknown_district": int(unknown_district_latest),
            },
            "note": (
                "Índexs calculats amb exemplars de totes les espècies reals (arbres i palmeres), "
                "excloent-ne els marcadors de l'inventari i els registres sense districte conegut. "
                "Els valors buits (null) indiquen un àmbit o trimestre no disponible; no són zero. "
                "Shannon amb logaritme natural; Simpson = 1 − Σp². "
                "Veure arbrat-roadmap.md i /metodologia/."
            ),
        },
        "city": {
            "series": city_series,
            "top_species": top_species(latest_city_counts, latest_city_total, species_payload),
        },
        "districtes": district_payload,
    }

    out_dir.mkdir(parents=True, exist_ok=True)
    out_path = out_dir / "diversity.json"
    out_path.write_text(
        json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n",
        encoding="utf-8",
    )
    shown = str(out_path.relative_to(ROOT)) if out_path.is_relative_to(ROOT) else str(out_path)
    print(f"Wrote {shown} ({out_path.stat().st_size / 1024:.1f} KiB)")

    quality_path = out_dir / "quality_report.json"
    if quality_path.exists():
        report = json.loads(quality_path.read_text(encoding="utf-8"))
        summary = {
            "latest_quarter": latest_quarter,
            "districts": len(district_names),
            "markers_excluded_latest": int(markers_latest),
            "unknown_district_excluded_latest": int(unknown_district_latest),
            "validation_ok": True,
            "city_latest": {
                metric: city_series["total"][metric][latest_index] for metric in METRIC_KEYS
            },
        }
        report["diversity"] = summary
        quality_path.write_text(
            json.dumps(report, ensure_ascii=False, separators=(",", ":")) + "\n",
            encoding="utf-8",
        )

    latest_metrics = city_series["total"]
    print(
        f"Diversity OK: {len(district_names)} districtes, {latest_quarter}: "
        f"{latest_city_total} exemplars, {latest_metrics['richness'][latest_index]} espècies, "
        f"H={latest_metrics['shannon'][latest_index]}, "
        f"Simpson={latest_metrics['simpson'][latest_index]} "
        f"(exclosos: {markers_latest} marcadors, {unknown_district_latest} sense districte)"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
