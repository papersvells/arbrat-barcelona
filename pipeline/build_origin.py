#!/usr/bin/env python3
"""Clasifica les espècies per origen (autòctona/exòtica/híbrida) i invasora.

Llegeix la curadoria manual `pipeline/species_origin.json` i genera
`public/data/species_origin.json`. També es pot executar sol sobre
`public/data/species_timeseries.json` sense recalcular tot el pipeline.
"""

from __future__ import annotations

import argparse
import json
import re
import unicodedata
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CURATION_PATH = ROOT / "pipeline" / "species_origin.json"
DEFAULT_OUT_DIR = ROOT / "public" / "data"

ORIGIN_LABELS = {
    "autoctona": "Autòctona",
    "exotica": "Exòtica",
    "hibrida": "Híbrida",
    "desconeguda": "Desconeguda",
}


def normalize_whitespace(value: str) -> str:
    return re.sub(r"\s+", " ", (value or "").strip())


def normalize_scientific(raw: str) -> str:
    value = unicodedata.normalize("NFC", raw or "").strip()
    if not value or value in {"-", "—", "N/A", "NA"}:
        return ""
    value = value.replace("×", "x")
    return normalize_whitespace(value).lower()


def base_species_key(key: str) -> str:
    """Redueix una clau d'espècie (amb cultivar, varietat o nota) a la forma base.

    Exemples:
      "pyrus calleryana 'chanticleer'" -> "pyrus calleryana"
      "x chitalpa tashkentensis 'minsum' summer bells®" -> "chitalpa x tashkentensis"
      "nerium oleander (vermell)" -> "nerium oleander"
    """
    value = normalize_scientific(key)
    value = re.sub(r"\s*\([^)]*\)", "", value)
    value = re.split(r"\s*(?:'|®)", value, maxsplit=1)[0]
    value = re.split(r"\s+(?:var\.|subsp\.|f\.|cv\.)\s+", value, maxsplit=1)[0]
    value = normalize_whitespace(value)
    tokens = value.split()
    if len(tokens) >= 3 and tokens[0] == "x":
        value = f"{tokens[1]} x {tokens[2]}"
    return value


def validate_curation(curation: dict, source: str) -> dict:
    species = curation.get("species", {})
    if not isinstance(species, dict):
        raise ValueError(f"{source}: 'species' must be an object")
    invalid = []
    for key, entry in species.items():
        if not isinstance(entry, dict):
            raise ValueError(f"{source}: entry {key!r} must be an object")
        origin = entry.get("origen", "desconeguda")
        if origin not in ORIGIN_LABELS:
            invalid.append(f"{key!r}={origin!r}")
    if invalid:
        expected = ", ".join(ORIGIN_LABELS)
        raise ValueError(
            f"{source}: unknown origin values ({', '.join(invalid[:10])}); expected one of: {expected}"
        )
    return curation


def load_curation(path: Path = CURATION_PATH) -> dict:
    if not path.exists():
        return {"meta": {}, "species": {}}
    curation = json.loads(path.read_text(encoding="utf-8"))
    return validate_curation(curation, str(path))


def classify_key(key: str, curated: dict) -> dict:
    candidates = [normalize_scientific(key), base_species_key(key)]
    entry = None
    for candidate in candidates:
        if candidate in curated:
            entry = curated[candidate]
            break
    if not entry:
        return {
            "origen": "desconeguda",
            "invasora": None,
            "confianca": None,
        }
    result = {
        "origen": entry.get("origen", "desconeguda"),
        "invasora": entry.get("invasora"),
        "confianca": entry.get("confianca"),
    }
    if entry.get("nota"):
        result["nota"] = entry["nota"]
    return result


def build_origin_payload(
    species_payload: dict,
    quarters: list[str],
    curation: dict | None = None,
    *,
    latest_quarter: str | None = None,
) -> tuple[dict, dict]:
    curation = validate_curation(curation or load_curation(), "curation")
    curated = curation.get("species", {})
    latest_quarter = latest_quarter or (quarters[-1] if quarters else None)
    latest_index = quarters.index(latest_quarter) if latest_quarter in quarters else None

    entries: dict[str, dict] = {}
    species_by_origin: Counter = Counter()
    individuals_by_origin: Counter = Counter()
    invasive_species = 0
    invasive_individuals = 0
    latest_total = 0
    latest_classified = 0
    classified_species = 0

    for key in sorted(species_payload):
        entry = species_payload[key]
        if entry.get("marker"):
            # Els marcadors i valors de prova no són espècies: es mantenen als
            # recomptes d'exemplars com a origen desconegut, però no al catàleg.
            if latest_index is not None:
                total_values = entry.get("values", {}).get("total") or []
                value = total_values[latest_index] if latest_index < len(total_values) else None
                if isinstance(value, (int, float)):
                    latest_total += value
                    individuals_by_origin["desconeguda"] += value
            continue

        info = classify_key(key, curated)
        entries[key] = info
        origin = info["origen"]
        species_by_origin[origin] += 1
        if origin != "desconeguda":
            classified_species += 1
        if info.get("invasora") is True:
            invasive_species += 1

        if latest_index is not None:
            total_values = entry.get("values", {}).get("total") or []
            value = total_values[latest_index] if latest_index < len(total_values) else None
            if isinstance(value, (int, float)):
                latest_total += value
                individuals_by_origin[origin] += value
                if origin != "desconeguda":
                    latest_classified += value
                if info.get("invasora") is True:
                    invasive_individuals += value

    meta = curation.get("meta", {})
    summary = {
        "quarter": latest_quarter,
        "species_total": len(entries),
        "species_classified": classified_species,
        "species_unknown": len(entries) - classified_species,
        "species_by_origin": {
            origin: species_by_origin.get(origin, 0) for origin in ORIGIN_LABELS
        },
        "latest_total": latest_total,
        "latest_by_origin": {
            origin: individuals_by_origin.get(origin, 0) for origin in ORIGIN_LABELS
        },
        "latest_classified_individuals": latest_classified,
        "latest_coverage_ratio": round(
            latest_classified / latest_total if latest_total else 0.0, 6
        ),
        "invasive_species": invasive_species,
        "invasive_individuals": invasive_individuals,
        "invasive_ratio": round(
            invasive_individuals / latest_total if latest_total else 0.0, 6
        ),
    }
    payload = {
        "meta": {
            "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "quarter": latest_quarter,
            "definition": meta.get("definition", ""),
            "invasive_definition": meta.get("invasive_definition", ""),
            "sources": meta.get("sources", []),
            "updated": meta.get("updated"),
            "note": meta.get("note", ""),
            "origin_labels": ORIGIN_LABELS,
            "summary": summary,
        },
        "species": entries,
    }
    return payload, summary


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out-dir", type=Path, default=DEFAULT_OUT_DIR)
    args = parser.parse_args(argv)
    out_dir = args.out_dir
    timeseries = json.loads((out_dir / "species_timeseries.json").read_text(encoding="utf-8"))
    quarters = timeseries.get("quarters", [])
    payload, summary = build_origin_payload(timeseries.get("species", {}), quarters)
    out_path = out_dir / "species_origin.json"
    out_path.write_text(
        json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n",
        encoding="utf-8",
    )
    print(f"Wrote {out_path} ({out_path.stat().st_size / 1024:.1f} KiB)")
    print(json.dumps(summary, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
