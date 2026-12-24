#!/usr/bin/env python3
"""Build the static PMTiles archive of trees from the real inventory.

The archive is generated from the latest quarter available in all selected
scopes (or the quarter passed with ``--quarter``). It never invents features:
every point comes from the official CSV files stored in ``data-raw/``.

The vector tiles are encoded with ``geojson-vt`` + ``vt-pbf`` (Node.js) and
packed into PMTiles v3 with the ``pmtiles`` Python writer.

Usage:
    .venv/bin/python pipeline/build_tiles.py
    .venv/bin/python pipeline/build_tiles.py --quarter 2026_3T
"""

from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import subprocess
import tempfile
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

from build import (
    DEFAULT_SYNONYMS_PATH,
    SCOPES,
    canonical_fields,
    clean_taxon_name,
    iter_zip_rows,
    load_synonyms,
    parse_quarter,
    pick,
    species_key,
)
from coords import valid_lat_lon

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_RAW_DIR = ROOT / "data-raw"
DEFAULT_OUT = ROOT / "public" / "data" / "trees.pmtiles"
DEFAULT_POLYGONS = ROOT / "dades" / "unitats_admin_poligons.json"
DEFAULT_SERIES = ROOT / "public" / "data" / "scope_timeseries.json"
ENCODE_SCRIPT = Path(__file__).resolve().with_name("encode_trees.mjs")

MIN_ZOOM = 10
MAX_ZOOM = 15


def available_quarters(raw_dir: Path, scopes: tuple[str, ...]) -> dict[str, set[str]]:
    result: dict[str, set[str]] = {}
    for scope in scopes:
        scope_dir = raw_dir / scope
        quarters: set[str] = set()
        if scope_dir.exists():
            for path in scope_dir.glob("*.zip"):
                if re.match(r"^\d{4}_[1-4]T$", path.stem):
                    quarters.add(path.stem)
        result[scope] = quarters
    return result


def pick_quarter(raw_dir: Path, scopes: tuple[str, ...], requested: str) -> str:
    quarters = available_quarters(raw_dir, scopes)
    missing = [scope for scope in scopes if not quarters[scope]]
    if missing:
        raise RuntimeError(f"No cached inventory files for: {', '.join(missing)}")
    common = set.intersection(*(quarters[scope] for scope in scopes))
    if not common:
        raise RuntimeError("No quarter is available in all selected scopes")
    if requested:
        if requested not in common:
            raise RuntimeError(
                f"Quarter {requested} is not available in all selected scopes "
                f"(available: {', '.join(sorted(common, key=parse_quarter))})"
            )
        return requested
    return sorted(common, key=parse_quarter)[-1]


def load_territory_names(path: Path) -> tuple[dict[str, str], dict[str, str]]:
    """Read only the official barri/districte names, without polygon geometry."""
    barri_names: dict[str, str] = {}
    district_names: dict[str, str] = {}
    if not path.exists():
        return barri_names, district_names
    data = json.loads(path.read_text(encoding="utf-8"))
    for feature in data.get("features", []):
        props = feature.get("properties") or {}
        name = re.sub(r"\s+", " ", str(props.get("NOM") or "")).strip()
        if not name:
            continue
        if props.get("ID_CONJUNT") == "010412" or props.get("TIPUS_UA") == "DISTRICTE":
            code = str(props.get("DISTRICTE") or props.get("CODI_UA") or "").strip()
            if code:
                district_names[code] = name
        elif props.get("ID_CONJUNT") == "010413" or props.get("TIPUS_UA") == "BARRI":
            code = str(props.get("BARRI") or props.get("CODI_UA") or "").strip()
            if code:
                barri_names[code] = name
    return barri_names, district_names


def format_date(raw: str) -> str:
    value = (raw or "").strip()
    match = re.match(r"^(\d{4})-(\d{2})-(\d{2})", value)
    if match:
        return f"{match.group(3)}/{match.group(2)}/{match.group(1)}"
    return value


def validate_against_series(
    series_path: Path, quarter: str, total: int, skipped: int
) -> None:
    if not series_path.exists():
        raise RuntimeError(f"Missing series file: {series_path}")
    payload = json.loads(series_path.read_text(encoding="utf-8"))
    quarters = payload.get("quarters") or []
    if quarter not in quarters:
        raise RuntimeError(
            f"Quarter {quarter} not found in {series_path} (available: {', '.join(quarters)})"
        )
    q_idx = quarters.index(quarter)
    expected = 0
    for scope in SCOPES:
        values = (payload.get("scopes") or {}).get(scope, {}).get("values") or []
        if q_idx < len(values) and values[q_idx] is not None:
            expected += int(values[q_idx])
    if expected <= 0:
        raise RuntimeError(
            f"scope_timeseries.json has no positive total for {quarter} in selected scopes"
        )
    if expected != total:
        raise RuntimeError(
            f"Snapshot count {total:,} for {quarter} does not match "
            f"scope_timeseries.json ({expected:,}); {skipped:,} rows skipped"
        )
    print(
        f"Validated {total:,} trees against scope_timeseries.json ({quarter}) "
        f"({skipped:,} rows skipped)"
    )


def build_ndjson(
    raw_dir: Path,
    quarter: str,
    scopes: tuple[str, ...],
    output: Path,
    polygons_path: Path,
    synonyms: dict[str, str],
) -> tuple[int, dict[str, int], tuple[float, float, float, float], int]:
    barri_names, district_names = load_territory_names(polygons_path)
    counts: Counter[str] = Counter()
    skipped = 0
    min_lon = min_lat = float("inf")
    max_lon = max_lat = float("-inf")
    feature_id = 0

    with output.open("w", encoding="utf-8") as handle:
        for scope in scopes:
            path = raw_dir / scope / f"{quarter}.zip"
            if not path.exists():
                raise RuntimeError(f"Missing {path}")
            for row in iter_zip_rows(path):
                fields = canonical_fields(row)
                try:
                    lat = float(fields["lat"])
                    lon = float(fields["lon"])
                except (TypeError, ValueError):
                    skipped += 1
                    continue
                if not valid_lat_lon(lat, lon):
                    skipped += 1
                    continue
                codi = (fields["codi"] or "").strip()
                if not codi:
                    skipped += 1
                    continue
                feature_id += 1
                counts[scope] += 1
                min_lon = min(min_lon, lon)
                min_lat = min(min_lat, lat)
                max_lon = max(max_lon, lon)
                max_lat = max(max_lat, lat)
                cb = fields["codi_barri"]
                cd = fields["codi_districte"]
                barri = barri_names.get(cb) or fields["nom_barri"]
                districte = district_names.get(cd) or fields["nom_districte"]
                species_key_value, _ = species_key(fields, synonyms)
                properties = {
                    "codi": codi,
                    "ambit": scope,
                    "cientific": clean_taxon_name(fields["scientific"]),
                    "cientific_key": species_key_value,
                    "catala": clean_taxon_name(fields["catalan"]),
                    "castella": clean_taxon_name(fields["castella"]),
                    "adreca": pick(row, "adreca", "ADRECA").strip(),
                    "barri": barri.strip(),
                    "districte": districte.strip(),
                    "plantacio": format_date(fields["data_plantacio"]),
                    "categoria": fields["categoria"].strip(),
                    "catalogacio": fields["catalogacio"].strip(),
                    "tipus": fields["tipus"].strip(),
                    "espai": pick(row, "espai_verd", "ESPAI_VERD").strip(),
                    "tipus_reg": fields["tipus_reg"].strip(),
                    "tipus_aigua": fields["tipus_aigua"].strip(),
                }
                feature = {
                    "type": "Feature",
                    "id": feature_id,
                    "geometry": {"type": "Point", "coordinates": [lon, lat]},
                    "properties": properties,
                }
                handle.write(json.dumps(feature, ensure_ascii=False, separators=(",", ":")))
                handle.write("\n")
                if feature_id % 50000 == 0:
                    print(f"  read {feature_id:,} trees...")
    total = sum(counts.values())
    if total == 0:
        raise RuntimeError("No valid tree coordinates found")
    return total, dict(counts), (min_lon, min_lat, max_lon, max_lat), skipped


def find_node() -> str:
    override = os.environ.get("NODE_BIN")
    candidate = override or shutil.which("node")
    if not candidate:
        raise RuntimeError(
            "Node.js is required to encode vector tiles. Install it and make sure "
            "`node` is in PATH, or set NODE_BIN to its executable."
        )
    return candidate


def pack_pmtiles(
    manifest: dict,
    tiles_dir: Path,
    out_path: Path,
    quarter: str,
    counts: dict[str, int],
    bbox: tuple[float, float, float, float],
) -> None:
    from pmtiles.tile import Compression, TileType, zxy_to_tileid
    from pmtiles.writer import write

    tiles = manifest["tiles"]
    min_zoom = int(manifest["minzoom"])
    max_zoom = int(manifest["maxzoom"])
    min_lon, min_lat, max_lon, max_lat = bbox
    header = {
        "min_zoom": min_zoom,
        "max_zoom": max_zoom,
        "min_lon_e7": int(round(min_lon * 1e7)),
        "min_lat_e7": int(round(min_lat * 1e7)),
        "max_lon_e7": int(round(max_lon * 1e7)),
        "max_lat_e7": int(round(max_lat * 1e7)),
        "center_zoom": 12,
        "center_lon_e7": int(round((min_lon + max_lon) / 2 * 1e7)),
        "center_lat_e7": int(round((min_lat + max_lat) / 2 * 1e7)),
        "tile_type": TileType.MVT,
        "tile_compression": Compression.GZIP,
    }
    metadata = {
        "name": "Arbrat de Barcelona",
        "description": "Arbres de l'inventari obert de l'Ajuntament de Barcelona",
        "attribution": "Dades: Ajuntament de Barcelona (CC BY 4.0)",
        "version": "1",
        "type": "overlay",
        "format": "pbf",
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "quarter": quarter,
        "tree_count": sum(counts.values()),
        "counts_by_scope": counts,
        "minzoom": min_zoom,
        "maxzoom": max_zoom,
        "bounds": [min_lon, min_lat, max_lon, max_lat],
        "thinning": manifest.get("thinning", {}),
        "vector_layers": [
            {
                "id": "trees",
                "description": "Arbres individuals (punt)",
                "minzoom": min_zoom,
                "maxzoom": max_zoom,
                "fields": {
                    "codi": "String",
                    "ambit": "String",
                    "cientific": "String",
                    "cientific_key": "String",
                    "catala": "String",
                    "castella": "String",
                    "adreca": "String",
                    "barri": "String",
                    "districte": "String",
                    "plantacio": "String",
                    "categoria": "String",
                    "catalogacio": "String",
                    "tipus": "String",
                    "espai": "String",
                    "tipus_reg": "String",
                    "tipus_aigua": "String",
                },
            }
        ],
    }

    tiles_sorted = sorted(tiles, key=lambda item: zxy_to_tileid(item["z"], item["x"], item["y"]))
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with write(str(out_path)) as writer:
        for tile in tiles_sorted:
            data = (tiles_dir / tile["file"]).read_bytes()
            writer.write_tile(zxy_to_tileid(tile["z"], tile["x"], tile["y"]), data)
        writer.finalize(header, metadata)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--raw-dir", default=str(DEFAULT_RAW_DIR))
    parser.add_argument("--out", default=str(DEFAULT_OUT))
    parser.add_argument("--quarter", default="", help="Quarter, e.g. 2026_3T; default latest common")
    parser.add_argument("--scopes", default=",".join(SCOPES))
    parser.add_argument("--polygons", default=str(DEFAULT_POLYGONS))
    parser.add_argument("--series", default=str(DEFAULT_SERIES))
    parser.add_argument("--synonyms", default=str(DEFAULT_SYNONYMS_PATH))
    args = parser.parse_args()

    raw_dir = Path(args.raw_dir)
    out_path = Path(args.out)
    scopes = tuple(scope.strip() for scope in args.scopes.split(",") if scope.strip())
    quarter = pick_quarter(raw_dir, scopes, args.quarter)
    print(f"Building PMTiles from real inventory {quarter} ({', '.join(scopes)})")

    with tempfile.TemporaryDirectory(prefix="arbrat-tiles-") as tmp:
        tmp_path = Path(tmp)
        ndjson_path = tmp_path / "trees.ndjson"
        synonyms = load_synonyms(Path(args.synonyms))
        total, counts, bbox, skipped = build_ndjson(
            raw_dir, quarter, scopes, ndjson_path, Path(args.polygons), synonyms
        )
        print(
            f"Read {total:,} trees: "
            + ", ".join(f"{k}={v:,}" for k, v in counts.items())
            + f" ({skipped:,} rows skipped)"
        )
        validate_against_series(Path(args.series), quarter, total, skipped)

        tiles_dir = tmp_path / "tiles"
        tiles_dir.mkdir()
        manifest_path = tmp_path / "tiles.json"
        node = find_node()
        subprocess.run(
            [
                node,
                str(ENCODE_SCRIPT),
                str(ndjson_path),
                str(tiles_dir),
                str(manifest_path),
                str(MIN_ZOOM),
                str(MAX_ZOOM),
            ],
            check=True,
        )
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        pack_pmtiles(manifest, tiles_dir, out_path, quarter, counts, bbox)

    size = out_path.stat().st_size
    print(f"Wrote {out_path} ({size / 1e6:.2f} MB, {len(manifest['tiles'])} tiles)")
    print(
        "Tile zoom levels: "
        + ", ".join(
            f"z{z}={sum(1 for t in manifest['tiles'] if t['z'] == z)}"
            for z in range(MIN_ZOOM, MAX_ZOOM + 1)
        )
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
