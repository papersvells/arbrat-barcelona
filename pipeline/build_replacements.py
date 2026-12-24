#!/usr/bin/env python3
"""Infer tree substitutions in the street inventory (viari) by location.

A substitution is a code that disappears from the inventory and a brand-new code
that appears nearby (<= tolerance metres) in the same or a later quarter
(<= window quarters), never crossing the 2020_4T -> 2021_1T methodological break.

The cause of a removal is not in the data: every match is an inference with a
confidence level. See arbrat-roadmap.md section 6.7.
"""

from __future__ import annotations

import argparse
import calendar
import json
import math
import random
import re
import sys
from collections import Counter, defaultdict
from datetime import date, datetime, timezone
from pathlib import Path

import build as base

ROOT = Path(__file__).resolve().parent.parent
TALL_BEFORE = "2020_4T"
TALL_AFTER = "2021_1T"
DEFAULT_WINDOW = 2
DEFAULT_TOLERANCE = 3.0
DEFAULT_SAMPLE = 60
DEFAULT_SEED = 20261223


def parse_iso_date(raw: str) -> date | None:
    text = base.normalize_whitespace(raw)
    if not text or text.lower() in {"none", "null", "nan", "-"}:
        return None
    match = re.match(r"^(\d{4})-(\d{1,2})-(\d{1,2})", text)
    if not match:
        return None
    try:
        return date(int(match.group(1)), int(match.group(2)), int(match.group(3)))
    except ValueError:
        return None


def quarter_end_date(quarter: str) -> date:
    year, q = base.parse_quarter(quarter)
    month = q * 3
    last_day = calendar.monthrange(year, month)[1]
    return date(year, month, last_day)


def norm_address(value: str) -> str:
    return base.normalize_whitespace(value).lower()


def load_quarter(raw_dir: Path, quarter: str, synonyms: dict[str, str]) -> dict[str, dict]:
    path = raw_dir / "viari" / f"{quarter}.zip"
    if not path.exists():
        raise FileNotFoundError(f"Missing {path}")
    records: dict[str, dict] = {}
    duplicates = 0
    for row in base.iter_zip_rows(path):
        fields = base.canonical_fields(row)
        code = fields["codi"]
        if not code:
            continue
        if code in records:
            duplicates += 1
        try:
            x = float(fields["x"])
            y = float(fields["y"])
        except (TypeError, ValueError):
            continue
        if not (math.isfinite(x) and math.isfinite(y)):
            continue
        lat = lon = None
        try:
            cand_lat = float(fields["lat"])
            cand_lon = float(fields["lon"])
            if base.valid_lat_lon(cand_lat, cand_lon):
                lat, lon = cand_lat, cand_lon
        except (TypeError, ValueError):
            pass
        key, scientific = base.species_key(fields, synonyms)
        catalan = base.clean_taxon_name(fields["catalan"]) or scientific
        if catalan.lower().startswith("eliminar") or key == "desconeguda":
            catalan = ""
            scientific = ""
            key = "invalid"
        if code in records:
            continue
        records[code] = {
            "x": x,
            "y": y,
            "lat": lat,
            "lon": lon,
            "species_key": key,
            "species_id": scientific,
            "species": catalan,
            "address": base.normalize_whitespace(base.pick(row, "adreca", "ADRECA")),
            "barri": fields["codi_barri"],
            "barri_name": fields["nom_barri"],
            "districte": fields["codi_districte"],
            "planting": fields["data_plantacio"],
        }
    if duplicates:
        print(f"  {quarter}: {duplicates} duplicate codes ignored", file=sys.stderr)
    return records


def load_quarters(raw_dir: Path, synonyms: dict[str, str]) -> tuple[list[str], dict[str, dict[str, dict]]]:
    quarters = sorted(
        p.stem
        for p in (raw_dir / "viari").glob("*.zip")
        if re.match(r"^\d{4}_[1-4]T$", p.stem)
    )
    data: dict[str, dict[str, dict]] = {}
    for quarter in quarters:
        data[quarter] = load_quarter(raw_dir, quarter, synonyms)
        print(f"Loaded viari {quarter}: {len(data[quarter]):,} codes")
    return quarters, data


def code_stability(quarters: list[str], data: dict[str, dict[str, dict]]) -> list[dict]:
    rows = []
    for prev, curr in zip(quarters, quarters[1:]):
        a, b = data[prev], data[curr]
        common = a.keys() & b.keys()
        disps = []
        for code in common:
            pa, pb = a[code], b[code]
            disps.append(math.hypot(pa["x"] - pb["x"], pa["y"] - pb["y"]))
        disps.sort()
        n = len(disps)
        moved = sum(1 for d in disps if d > 1.0)
        rows.append(
            {
                "from": prev,
                "to": curr,
                "previous_codes": len(a),
                "current_codes": len(b),
                "retained": n,
                "retention_rate": round(n / len(a), 4) if a else 0.0,
                "displacement_p50_m": round(disps[(n - 1) // 2], 2) if n else None,
                "displacement_p95_m": round(disps[math.ceil(n * 0.95) - 1], 2) if n else None,
                "displacement_max_m": round(disps[-1], 2) if n else None,
                "moved_over_1m": moved,
            }
        )
    return rows


def detect_cases(
    quarters: list[str],
    data: dict[str, dict[str, dict]],
    window: int,
    tolerance: float,
) -> tuple[list[dict], dict]:
    index = {q: i for i, q in enumerate(quarters)}
    first: dict[str, int] = {}
    last: dict[str, int] = {}
    for i, q in enumerate(quarters):
        for code in data[q]:
            first.setdefault(code, i)
            last[code] = i
    tall_idx = index.get(TALL_AFTER, len(quarters))
    n = len(quarters)

    def crosses_tall(i: int, j: int) -> bool:
        return i < tall_idx <= j

    retirements = [(code, last[code]) for code in first if last[code] < n - 1]
    new_codes = [(code, first[code]) for code in first if first[code] > 0]

    eligible = []
    excluded_tall = 0
    for code, i in retirements:
        horizon = min(i + window, n - 1)
        if i >= tall_idx:
            ok = horizon > i
        else:
            ok = min(horizon, tall_idx - 1) > i
        if ok:
            eligible.append((code, i))
        elif i < tall_idx and i + window >= tall_idx and index.get(TALL_AFTER) == i + 1:
            excluded_tall += 1

    by_quarter_new: dict[int, list[str]] = defaultdict(list)
    for code, j in new_codes:
        by_quarter_new[j].append(code)

    cell = 5.0
    grid_cache: dict[int, dict[tuple[int, int], list[str]]] = {}
    for j, codes in by_quarter_new.items():
        grid: dict[tuple[int, int], list[str]] = defaultdict(list)
        for code in codes:
            p = data[quarters[j]][code]
            grid[(int(p["x"] // cell), int(p["y"] // cell))].append(code)
        grid_cache[j] = grid

    candidates: dict[tuple[str, str], dict] = {}
    old_candidate_count: Counter[str] = Counter()
    new_candidate_count: Counter[str] = Counter()

    for old_code, i in eligible:
        old = data[quarters[i]][old_code]
        if old["species_key"] == "invalid":
            continue
        for j in range(i + 1, min(i + window, n - 1) + 1):
            if crosses_tall(i, j):
                continue
            grid = grid_cache[j]
            cx, cy = int(old["x"] // cell), int(old["y"] // cell)
            for dx in (-1, 0, 1):
                for dy in (-1, 0, 1):
                    for new_code in grid.get((cx + dx, cy + dy), ()):
                        new = data[quarters[j]][new_code]
                        if new["species_key"] == "invalid":
                            continue
                        dist = math.hypot(old["x"] - new["x"], old["y"] - new["y"])
                        if dist > tolerance:
                            continue
                        if old["barri"] and new["barri"] and old["barri"] != new["barri"]:
                            continue
                        candidates[(old_code, new_code)] = {
                            "old_code": old_code,
                            "new_code": new_code,
                            "old_i": i,
                            "new_j": j,
                            "distance": dist,
                            "delay": j - i,
                            "old": old,
                            "new": new,
                        }
                        old_candidate_count[old_code] += 1
                        new_candidate_count[new_code] += 1

    ordered = sorted(
        candidates.values(),
        key=lambda c: (c["distance"], c["delay"], c["old_code"], c["new_code"]),
    )
    used_old: set[str] = set()
    used_new: set[str] = set()
    cases = []
    for cand in ordered:
        oc, nc = cand["old_code"], cand["new_code"]
        if oc in used_old or nc in used_new:
            continue
        used_old.add(oc)
        used_new.add(nc)
        cases.append(cand)

    cases.sort(key=lambda c: (c["new_j"], c["distance"], c["old_code"]))
    out = []
    for k, cand in enumerate(cases):
        old, new = cand["old"], cand["new"]
        i, j = cand["old_i"], cand["new_j"]
        old_q, new_q = quarters[i], quarters[j]
        dist = cand["distance"]
        delay = cand["delay"]
        same_address = bool(old["address"] and new["address"] and norm_address(old["address"]) == norm_address(new["address"]))
        address_conflict = bool(old["address"] and new["address"] and not same_address)
        same_barri = bool(old["barri"] and new["barri"] and old["barri"] == new["barri"])
        planting_date = parse_iso_date(new["planting"])
        planting_compatible = None
        planting_before = False
        if planting_date is not None:
            # The old tree is still present in quarter i, so it was removed after
            # the previous quarter end.
            start = quarter_end_date(quarters[i - 1]) if i > 0 else date(1900, 1, 1)
            end = quarter_end_date(new_q)
            planting_before = planting_date <= start
            planting_compatible = start < planting_date <= end
        ambiguous = old_candidate_count[cand["old_code"]] > 1 or new_candidate_count[cand["new_code"]] > 1
        flags = []
        if ambiguous:
            flags.append("ambigu")
        if address_conflict:
            flags.append("adreca_diferent")
        if planting_before:
            flags.append("plantacio_anterior")
        if planting_compatible:
            flags.append("plantacio_compatible")
        if old["barri"] and new["barri"] and not same_barri:
            flags.append("barri_diferent")

        if planting_before or (old["barri"] and new["barri"] and not same_barri):
            confidence = "baixa"
        elif dist <= 1.5 and delay == 1 and (same_address or not old["address"] or not new["address"]):
            confidence = "alta"
        elif dist <= 2.5 and delay <= 2 and not ambiguous:
            confidence = "mitjana"
        else:
            confidence = "baixa"
        if confidence == "mitjana" and address_conflict:
            confidence = "baixa"

        lat = new["lat"] if new["lat"] is not None else old["lat"]
        lon = new["lon"] if new["lon"] is not None else old["lon"]
        out.append(
            {
                "id": f"{old_q}-{cand['old_code']}-{new_q}-{cand['new_code']}",
                "from_quarter": old_q,
                "to_quarter": new_q,
                "old_code": cand["old_code"],
                "new_code": cand["new_code"],
                "old_species": old["species"],
                "new_species": new["species"],
                "old_species_id": old["species_id"],
                "new_species_id": new["species_id"],
                "same_species": old["species_key"] == new["species_key"],
                "distance_m": round(dist, 2),
                "delay_quarters": delay,
                "confidence": confidence,
                "old_address": old["address"],
                "new_address": new["address"],
                "barri": new["barri_name"] or old["barri_name"],
                "lat": lat,
                "lon": lon,
                "new_planting_date": new["planting"] if planting_date else None,
                "flags": flags,
            }
        )

    street_groups: Counter[tuple[str, str, str]] = Counter()
    for c in out:
        street = norm_address(c["old_address"] or c["new_address"]).split(",")[0]
        if street:
            street_groups[(c["from_quarter"], c["to_quarter"], street)] += 1
    for c in out:
        street = norm_address(c["old_address"] or c["new_address"]).split(",")[0]
        if street and street_groups[(c["from_quarter"], c["to_quarter"], street)] >= 4:
            c["flags"].append("grup")

    stats = {
        "retirements_total": len(retirements),
        "new_codes_total": len(new_codes),
        "eligible_retirements": len(eligible),
        "excluded_crossing_tall": excluded_tall,
        "candidates": len(candidates),
        "ambiguous_old": sum(1 for v in old_candidate_count.values() if v > 1),
        "ambiguous_new": sum(1 for v in new_candidate_count.values() if v > 1),
        "ambiguous_cases": sum(1 for c in out if "ambigu" in c["flags"]),
    }
    return out, stats


def aggregate_cases(
    quarters: list[str],
    cases: list[dict],
    stats: dict,
    window: int,
    tolerance: float,
    validation: dict | None,
) -> dict:
    total = len(cases)
    same = sum(1 for c in cases if c["same_species"])
    delays = sorted(c["delay_quarters"] for c in cases)
    conf = Counter(c["confidence"] for c in cases)
    by_pair: dict[tuple[str, str], list[dict]] = defaultdict(list)
    for c in cases:
        by_pair[(c["from_quarter"], c["to_quarter"])].append(c)

    retired_all = sorted(c["old_species"] for c in cases)
    new_all = sorted(c["new_species"] for c in cases)

    transitions = Counter((c["old_species"], c["new_species"]) for c in cases)
    top_old = [name for name, _ in Counter(retired_all).most_common(12)]
    top_new = [name for name, _ in Counter(new_all).most_common(12)]
    matrix_species = list(dict.fromkeys(top_old + top_new))

    def bucket(species: str, top: list[str]) -> str:
        return species if species in top else "Altres"

    matrix_counter: Counter[tuple[str, str]] = Counter()
    for c in cases:
        matrix_counter[(bucket(c["old_species"], top_old), bucket(c["new_species"], top_new))] += 1
    matrix = [
        {"from": a, "to": b, "count": count}
        for (a, b), count in sorted(matrix_counter.items(), key=lambda kv: (-kv[1], kv[0]))
    ]

    flows = [
        {"from": a, "to": b, "count": count, "same": a == b}
        for (a, b), count in transitions.most_common(25)
    ]

    timeseries = []
    for prev, curr in zip(quarters, quarters[1:]):
        pair_cases = by_pair.get((prev, curr), [])
        pair_delays = sorted(c["delay_quarters"] for c in pair_cases)
        timeseries.append(
            {
                "from": prev,
                "to": curr,
                "replaced": len(pair_cases),
                "same_species": sum(1 for c in pair_cases if c["same_species"]),
                "species_change": sum(1 for c in pair_cases if not c["same_species"]),
                "mean_delay_quarters": round(sum(pair_delays) / len(pair_delays), 2) if pair_delays else None,
                "confidence": dict(Counter(c["confidence"] for c in pair_cases)),
                "crosses_tall": prev == TALL_BEFORE and curr == TALL_AFTER,
            }
        )

    validation_summary = None
    if validation:
        verdicts = validation.get("verdicts", {})
        sample = validation.get("sample_ids", [])
        reviewed = [c for c in cases if c["id"] in verdicts]
        if reviewed:
            def precision(items):
                clear = sum(1 for c in items if verdicts.get(c["id"]) == "substitucio_clara")
                return round(clear / len(items), 4) if items else None

            validation_summary = {
                "method": validation.get("method", ""),
                "reviewed": len(reviewed),
                "sample_size": len(sample) if sample else len(reviewed),
                "complete": bool(sample) and all(i in verdicts for i in sample),
                "precision": precision(reviewed),
                "verdicts": dict(Counter(verdicts[c["id"]] for c in reviewed)),
                "by_confidence": {
                    level: precision([c for c in reviewed if c["confidence"] == level])
                    for level in ("alta", "mitjana", "baixa")
                },
            }

    return {
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "scope": "viari",
        "params": {"window_quarters": window, "tolerance_m": tolerance},
        "tall": {"from": TALL_BEFORE, "to": TALL_AFTER, "excluded_crossings": stats["excluded_crossing_tall"]},
        "quarters": quarters,
        "summary": {
            "cases": total,
            "eligible_retirements": stats["eligible_retirements"],
            "retirements_total": stats["retirements_total"],
            "new_codes_total": stats["new_codes_total"],
            "replacement_rate": round(total / stats["eligible_retirements"], 4) if stats["eligible_retirements"] else 0.0,
            "same_species": same,
            "species_change": total - same,
            "same_species_rate": round(same / total, 4) if total else 0.0,
            "mean_delay_quarters": round(sum(delays) / total, 2) if total else None,
            "median_delay_quarters": delays[total // 2] if total else None,
            "confidence": {level: conf.get(level, 0) for level in ("alta", "mitjana", "baixa")},
            "ambiguous_cases": stats["ambiguous_cases"],
        },
        "timeseries": timeseries,
        "matrix": {"old_species": top_old, "new_species": top_new, "cells": matrix},
        "flows": flows,
        "validation": validation_summary,
    }


def make_sample(cases: list[dict], size: int, seed: int) -> dict:
    rng = random.Random(seed)
    pools: dict[str, list[dict]] = {
        level: [c for c in cases if c["confidence"] == level] for level in ("alta", "mitjana", "baixa")
    }
    for pool in pools.values():
        rng.shuffle(pool)
    selected: list[dict] = []
    while len(selected) < size and any(pools.values()):
        for level in ("alta", "mitjana", "baixa"):
            if pools[level] and len(selected) < size:
                selected.append(pools[level].pop())
    selected.sort(key=lambda c: c["id"])
    return {
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "seed": seed,
        "target_size": size,
        "sample_ids": [c["id"] for c in selected],
        "cases": selected,
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--raw-dir", type=Path, default=ROOT / "data-raw")
    parser.add_argument("--out-dir", type=Path, default=ROOT / "public" / "data")
    parser.add_argument("--window", type=int, default=DEFAULT_WINDOW)
    parser.add_argument("--tolerance", type=float, default=DEFAULT_TOLERANCE)
    parser.add_argument("--sample-size", type=int, default=DEFAULT_SAMPLE)
    parser.add_argument("--seed", type=int, default=DEFAULT_SEED)
    args = parser.parse_args(argv)

    synonyms = base.load_synonyms(base.DEFAULT_SYNONYMS_PATH)
    quarters, data = load_quarters(args.raw_dir, synonyms)
    stability = code_stability(quarters, data)
    cases, stats = detect_cases(quarters, data, args.window, args.tolerance)
    sample = make_sample(cases, args.sample_size, args.seed)

    validation_path = ROOT / "pipeline" / "replacement_validation.json"
    validation = json.loads(validation_path.read_text(encoding="utf-8")) if validation_path.exists() else None

    aggregate = aggregate_cases(quarters, cases, stats, args.window, args.tolerance, validation)
    aggregate["code_stability"] = stability

    args.out_dir.mkdir(parents=True, exist_ok=True)
    meta = {
        "generated_at": aggregate["generated_at"],
        "params": aggregate["params"],
        "tall": aggregate["tall"],
    }
    outputs = {
        "replacements.json": aggregate,
        "replacement_cases.json": {**meta, "cases": cases},
        "replacement_sample.json": sample,
    }
    for name, payload in outputs.items():
        path = args.out_dir / name
        path.write_text(
            json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n",
            encoding="utf-8",
        )
        shown = str(path.relative_to(ROOT)) if path.is_relative_to(ROOT) else str(path)
        print(f"Wrote {shown} ({path.stat().st_size / 1024:.1f} KiB)")

    quality_path = args.out_dir / "quality_report.json"
    if quality_path.exists():
        quality = json.loads(quality_path.read_text(encoding="utf-8"))
        quality["replacements"] = {
            "scope": "viari",
            "params": aggregate["params"],
            "summary": aggregate["summary"],
            "tall": aggregate["tall"],
            "confidence": aggregate["summary"]["confidence"],
            "validation": aggregate["validation"],
            "code_stability_min_retention": min(
                (row["retention_rate"] for row in stability if row["from"] != TALL_BEFORE), default=None
            ),
        }
        quality_path.write_text(
            json.dumps(quality, ensure_ascii=False, separators=(",", ":")) + "\n",
            encoding="utf-8",
        )
        shown = str(quality_path.relative_to(ROOT)) if quality_path.is_relative_to(ROOT) else str(quality_path)
        print(f"Updated {shown} (replacements section)")

    summary = aggregate["summary"]
    print(
        f"Cases: {summary['cases']} / eligible retirements {summary['eligible_retirements']} "
        f"({summary['replacement_rate']:.1%}); same species {summary['same_species_rate']:.1%}; "
        f"confidence {summary['confidence']}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
