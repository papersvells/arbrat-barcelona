#!/usr/bin/env python3
"""Build the notable / emblematic trees dataset for the web.

Merges four sources, deduplicating by proximity and keeping provenance:
- Municipal local-interest trees dataset (dades/arbres_interes_local.json).
- Monumental trees in the Barcelonès from the Catalan Wikipedia
  (dades/barcelones.wiki.json).
- Curated emblematic trees (pipeline/notables_curated.json).
- Inventory trees flagged `catalogacio = INTERÈS LOCAL` in the latest
  available viari quarter (data-raw/viari), used to enrich matched records
  and added as a bare complement when unmatched.

Writes public/data/notable_trees.json and annotates quality_report.json.
"""

from __future__ import annotations

import argparse
import csv
import html
import io
import json
import math
import re
import sys
import unicodedata
import zipfile
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import quote

from coords import valid_lat_lon

ROOT = Path(__file__).resolve().parent.parent
MUNICIPAL_DATASET_URL = (
    "https://opendata-ajuntament.barcelona.cat/data/ca/dataset/arbres-interes-local"
)
MUNICIPAL_LICENSE = "CC BY 4.0"
MUNICIPAL_PHOTO_LICENSE = "No especificada a la font (dataset municipal CC BY 4.0)"
WIKI_LICENSE = "CC BY-SA 4.0"
INVENTORY_URL = "https://opendata-ajuntament.barcelona.cat/data/ca/dataset/arbrat-viari"

MATCH_MUNICIPAL_M = 50.0
MATCH_WIKI_M = 40.0


def normalize_whitespace(value: str) -> str:
    return re.sub(r"\s+", " ", (value or "").strip())


def ascii_fold(value: str) -> str:
    return (
        unicodedata.normalize("NFD", value or "")
        .encode("ascii", "ignore")
        .decode()
        .lower()
    )


def slugify(value: str) -> str:
    text = re.sub(r"[^a-z0-9]+", "-", ascii_fold(value)).strip("-")
    return text or "arbre"


def haversine_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    radius = 6371000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * radius * math.asin(math.sqrt(a))


def clean_species_scientific(value: str) -> str:
    value = normalize_whitespace(value.replace("×", "x"))
    return value.lower() if value else ""


def pick(row: dict, *keys: str) -> str:
    for key in keys:
        value = row.get(key)
        if value not in (None, ""):
            return str(value).strip()
    return ""


def html_to_text(raw: str) -> str:
    if not raw:
        return ""
    text = re.sub(r"(?i)</p\s*>|<br\s*/?>|</div\s*>", "\n\n", raw)
    text = re.sub(r"<[^>]+>", "", text)
    text = html.unescape(text)
    paragraphs = []
    for chunk in re.split(r"\n\s*\n", text):
        cleaned = normalize_whitespace(chunk)
        if cleaned:
            paragraphs.append(cleaned)
    return "\n\n".join(paragraphs)


def to_float(value) -> float | None:
    if value is None:
        return None
    if isinstance(value, (int, float)):
        result = float(value)
    else:
        cleaned = str(value).replace(",", ".").strip()
        match = re.search(r"-?\d+(?:\.\d+)?", cleaned)
        if not match:
            return None
        result = float(match.group(0))
    return result if math.isfinite(result) else None


def pick_values(record: dict) -> dict:
    result: dict[str, object] = {}
    for item in record.get("values") or []:
        key = item.get("attribute_web_name") or item.get("attribute_name")
        if key:
            result.setdefault(key, item.get("value"))
    return result


def load_species_catalan(path: Path) -> dict[str, str]:
    if not path.exists():
        return {}
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return {}
    mapping: dict[str, str] = {}
    for key, entry in (data.get("species") or {}).items():
        scientific = clean_species_scientific(entry.get("scientific") or key)
        catalan = normalize_whitespace(entry.get("catalan") or "")
        if scientific and catalan and catalan not in ("-", "—"):
            mapping.setdefault(scientific, catalan)
    return mapping


def load_inventory(raw_dir: Path, out_dir: Path, quarter: str | None):
    viari_dir = raw_dir / "viari"
    if not viari_dir.exists():
        return None, []
    quarters = sorted(
        (p.stem for p in viari_dir.glob("*.zip") if re.match(r"^\d{4}_[1-4]T$", p.stem)),
        key=lambda q: (int(q[:4]), int(q[5])),
    )
    if not quarters:
        return None, []
    chosen = quarter if quarter in quarters else quarters[-1]
    if quarter and chosen != quarter:
        print(f"Warning: quarter {quarter} not cached; using {chosen}", file=sys.stderr)

    territories = {}
    territory_path = out_dir / "territories.json"
    if territory_path.exists():
        data = json.loads(territory_path.read_text(encoding="utf-8"))
        for item in data.get("barris", []):
            territories[item["codi"]] = (item["nom"], item["nom_districte"])

    rows = []
    with zipfile.ZipFile(viari_dir / f"{chosen}.zip") as archive:
        names = [n for n in archive.namelist() if n.lower().endswith(".csv")]
        if not names:
            raise RuntimeError(f"No CSV found in {viari_dir / f'{chosen}.zip'}")
        with archive.open(names[0]) as handle:
            reader = csv.DictReader(io.TextIOWrapper(handle, encoding="utf-8-sig", newline=""))
            column_names = {name.strip().lower() for name in (reader.fieldnames or [])}
            if "catalogacio" not in column_names:
                print(
                    f"Warning: l'inventari {chosen} no té columna catalogacio/CATALOGACIO; "
                    "no s'hi poden identificar arbres d'interès local.",
                    file=sys.stderr,
                )
                return chosen, []
            for row in reader:
                if "interes local" not in ascii_fold(
                    pick(row, "catalogacio", "CATALOGACIO")
                ):
                    continue

                lat = to_float(pick(row, "latitud", "LATITUD_WGS84"))
                lon = to_float(pick(row, "longitud", "LONGITUD_WGS84"))
                if not valid_lat_lon(lat, lon):
                    continue
                scientific = pick(row, "cat_nom_cientific", "nom_cientific", "NOM_CIENTIFIC")
                catalan = pick(row, "cat_nom_catala", "nom_catala", "NOM_CATALA")
                barri_code = pick(row, "codi_barri", "CODI_BARRI")
                nom_barri, nom_districte = territories.get(barri_code, ("", ""))
                rows.append(
                    {
                        "codi": pick(row, "codi", "CODI"),
                        "lat": lat,
                        "lon": lon,
                        "cientific": scientific,
                        "catala": catalan,
                        "adreca": re.sub(r"\bC\\\s*", "C. ", pick(row, "adreca", "ADRECA")),
                        "barri": nom_barri or pick(row, "nom_barri", "NOM_BARRI"),
                        "districte": nom_districte or pick(row, "nom_districte", "NOM_DISTRICTE"),
                        "catalogacio": pick(row, "catalogacio", "CATALOGACIO"),
                        "categoria": pick(row, "categoria_arbrat", "CATEGORIA_ARBRAT"),
                        "data_plantacio": pick(row, "data_plantacio", "DATA_PLANTACIO"),
                        "tipus_reg": pick(row, "tipus_reg", "TIPUS_REG"),
                        "tipus_aigua": pick(row, "tipus_aigua", "TIPUS_AIGUA"),
                    }
                )
    return chosen, rows


def municipal_photos(record: dict) -> list[dict]:
    photos: list[dict] = []
    seen: set[str] = set()
    candidates = []
    if record.get("image_data"):
        candidates.append(record["image_data"])
    candidates.extend(record.get("gallery_data") or [])
    for item in candidates:
        if not isinstance(item, dict):
            continue
        url = item.get("image_optimized") or item.get("image") or item.get("image_thumb")
        if not url or url in seen:
            continue
        seen.add(url)
        author = normalize_whitespace(item.get("author") or "")
        title = normalize_whitespace(item.get("title") or "")
        license_value = normalize_whitespace(item.get("type_license") or "")
        photos.append(
            {
                "url": url,
                "autor": author or "Ajuntament de Barcelona (Open Data BCN)",
                "llicencia": license_value or MUNICIPAL_PHOTO_LICENSE,
                "origen": "Open Data BCN",
                "origen_detall": title or None,
                "url_origen": MUNICIPAL_DATASET_URL,
            }
        )
    return photos


def municipal_records(ref_dir: Path, species_catalan: dict[str, str]) -> list[dict]:
    path = ref_dir / "arbres_interes_local.json"
    if not path.exists():
        raise RuntimeError(f"Missing reference dataset: {path}")
    raw = json.loads(path.read_text(encoding="utf-8"))
    records = []
    for record in raw:
        values = pick_values(record)
        address = (record.get("addresses") or [{}])[0]
        coords = record.get("geo_epgs_4326_latlon") or {}
        lat, lon = to_float(coords.get("lat")), to_float(coords.get("lon"))
        if not valid_lat_lon(lat, lon):
            continue
        scientific = normalize_whitespace(str(values.get("nom-llati") or ""))
        scientific_key = clean_species_scientific(scientific)
        catalan = normalize_whitespace(str(values.get("nom-catala") or ""))
        if not catalan:
            catalan = species_catalan.get(scientific_key, "")

        birth_raw = normalize_whitespace(str(values.get("Data naixement") or ""))
        any_estimat = int(birth_raw) if re.fullmatch(r"\d{4}", birth_raw) else None
        units = to_float(values.get("Unitats (nombre)"))
        address_name = normalize_whitespace(
            str(address.get("address_name") or address.get("place") or "")
        )
        street_number = (
            address.get("start_street_number")
            or address.get("street_number_1")
            or address.get("street_number_2")
            or ""
        )
        adreca = f"{address_name} {street_number}".strip() if street_number else address_name
        barri = normalize_whitespace(str(address.get("neighborhood_name") or ""))
        districte = normalize_whitespace(str(address.get("district_name") or ""))
        dimensions = {}
        for label, key in (
            ("alcada", "Alçada"),
            ("volta_cano", "Volt de canó"),
            ("capcada", "Capçada"),
        ):
            value = to_float(values.get(key))
            if value is not None:
                dimensions[label] = value
        web = normalize_whitespace(str(values.get("Web") or ""))
        number = normalize_whitespace(str(values.get("Catàleg, número") or ""))
        catalog_year = normalize_whitespace(str(values.get("Any catalogació") or ""))
        fonts = [
            {
                "nom": "Fitxa municipal d'espais i equipaments (Open Data BCN)",
                "url": MUNICIPAL_DATASET_URL,
                "llicencia": MUNICIPAL_LICENSE,
            }
        ]
        if web:
            fonts.append({"nom": "Web indicada a la fitxa municipal", "url": web, "llicencia": None})
        records.append(
            {
                "id": f"muni-{record.get('register_id')}",
                "nom": normalize_whitespace(record.get("name") or "") or scientific,
                "cientific": scientific,
                "catala": catalan,
                "lat": lat,
                "lon": lon,
                "adreca": adreca,
                "barri": barri,
                "districte": districte,
                "tipus": "lloc" if (units or 1) > 1 else "arbre",
                "unitats": int(units) if units is not None and units >= 1 else None,
                "any_estimat": any_estimat,
                "any_font": "Fitxa municipal" if any_estimat else "No informat a la fitxa municipal",
                "proteccio": "Interès local",
                "descripcio": html_to_text(str(record.get("body") or "")),
                "fotos": municipal_photos(record),
                "fonts": fonts,
                "codi_inventari": "",
                "catalog_number": number or None,
                "catalog_year": int(catalog_year) if re.fullmatch(r"\d{4}", catalog_year) else None,
                "dimensions": dimensions or None,
                "font_principal": "municipal",
            }
        )
    return records


def wiki_records(ref_dir: Path, species_catalan: dict[str, str]) -> list[dict]:
    path = ref_dir / "barcelones.wiki.json"
    if not path.exists():
        print(f"Warning: missing {path}; skipping Wikipedia monumental trees", file=sys.stderr)
        return []
    raw = json.loads(path.read_text(encoding="utf-8"))
    records = []
    for tree in raw.get("trees") or []:
        lat, lon = to_float(tree.get("lat")), to_float(tree.get("lon"))
        if not valid_lat_lon(lat, lon):
            continue
        scientific = normalize_whitespace(tree.get("especie") or "")
        photos = []
        image = normalize_whitespace(tree.get("imatge") or "")
        if image:
            encoded = quote(image.replace(" ", "_"))
            photos.append(
                {
                    "url": f"https://commons.wikimedia.org/wiki/Special:FilePath/{encoded}",
                    "thumb": f"https://commons.wikimedia.org/wiki/Special:FilePath/{encoded}?width=800",
                    "autor": "Wikimedia Commons",
                    "llicencia": WIKI_LICENSE,
                    "origen": "Wikimedia Commons",
                    "origen_detall": image,
                    "url_origen": f"https://commons.wikimedia.org/wiki/File:{encoded}",
                }
            )
        fonts = [
            {
                "nom": "Llista d'arbres monumentals de Catalunya (Viquipèdia)",
                "url": raw.get("meta", {}).get("page_url"),
                "llicencia": WIKI_LICENSE,
            }
        ]
        if tree.get("fitxa"):
            fonts.append(
                {
                    "nom": "Fitxa oficial d'arbre monumental (Generalitat, enllaç de la Viquipèdia)",
                    "url": tree["fitxa"],
                    "llicencia": None,
                }
            )
        proteccio = normalize_whitespace(tree.get("proteccio") or "Arbre monumental")
        records.append(
            {
                "id": f"wiki-{slugify(tree.get('codi') or tree.get('nom') or 'arbre')}",
                "nom": normalize_whitespace(tree.get("nom") or scientific),
                "cientific": scientific,
                "catala": species_catalan.get(clean_species_scientific(scientific), ""),
                "lat": lat,
                "lon": lon,
                "adreca": normalize_whitespace(tree.get("lloc") or ""),
                "barri": "",
                "districte": "",
                "tipus": "arbre",
                "unitats": 1,
                "any_estimat": None,
                "any_font": "No informat a la font",
                "proteccio": f"Monumental ({proteccio})" if proteccio else "Monumental",
                "descripcio": (
                    f"Arbre monumental inclòs a la llista de la Viquipèdia"
                    f" ({proteccio.lower() if proteccio else 'protecció oficial'})."
                    f" Codi de protecció: {tree.get('codi') or 'no informat'}."
                ),
                "fotos": photos,
                "fonts": fonts,
                "codi_inventari": "",
                "catalog_number": tree.get("codi") or None,
                "catalog_year": None,
                "dimensions": None,
                "font_principal": "wiki",
            }
        )
    return records


def curated_records(path: Path) -> list[dict]:
    if not path.exists():
        return []
    raw = json.loads(path.read_text(encoding="utf-8"))
    records = []
    for item in raw:
        lat = to_float(item.get("lat"))
        lon = to_float(item.get("lon"))
        if not valid_lat_lon(lat, lon):
            continue
        records.append(
            {
                "id": item.get("id") or f"cur-{slugify(item.get('nom', 'arbre'))}",
                "nom": item.get("nom", ""),
                "cientific": item.get("especie_scientific", ""),
                "catala": item.get("especie_catala", ""),
                "lat": lat,
                "lon": lon,
                "adreca": item.get("adreca", ""),
                "barri": item.get("barri", ""),
                "districte": item.get("districte", ""),
                "tipus": "arbre",
                "unitats": item.get("unitats", 1),
                "any_estimat": item.get("any_estimat"),
                "any_font": item.get("any_font", "No informat"),
                "proteccio": item.get("proteccio", "Emblemàtic"),
                "descripcio": item.get("descripcio", ""),
                "fotos": item.get("fotos") or [],
                "fonts": item.get("fonts") or [],
                "codi_inventari": item.get("codi_inventari", ""),
                "catalog_number": None,
                "catalog_year": None,
                "dimensions": None,
                "font_principal": "curadoria",
            }
        )
    return records


def enrich_from_inventory(record: dict, row: dict) -> None:
    if not record.get("codi_inventari"):
        record["codi_inventari"] = row["codi"]
    if not record.get("adreca") and row["adreca"]:
        record["adreca"] = row["adreca"]
    if not record.get("barri") and row["barri"]:
        record["barri"] = row["barri"]
    if not record.get("districte") and row["districte"]:
        record["districte"] = row["districte"]
    if not record.get("catala") and row["catala"]:
        record["catala"] = row["catala"]
    if not record.get("cientific") and row["cientific"]:
        record["cientific"] = row["cientific"]
    record["inventari"] = {
        "catalogacio": row["catalogacio"] or None,
        "categoria": row["categoria"] or None,
        "data_plantacio": row["data_plantacio"] or None,
        "tipus_reg": row["tipus_reg"] or None,
        "tipus_aigua": row["tipus_aigua"] or None,
    }
    record["fonts"].append(
        {
            "nom": "Inventari viari de l'Ajuntament de Barcelona",
            "url": INVENTORY_URL,
            "llicencia": MUNICIPAL_LICENSE,
        }
    )


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--raw-dir", default=str(ROOT / "data-raw"))
    parser.add_argument("--ref-dir", default=str(ROOT / "dades"))
    parser.add_argument("--out-dir", default=str(ROOT / "public" / "data"))
    parser.add_argument("--curated", default=str(ROOT / "pipeline" / "notables_curated.json"))
    parser.add_argument("--quarter", default="")
    args = parser.parse_args(argv)

    raw_dir = Path(args.raw_dir)
    ref_dir = Path(args.ref_dir)
    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    species_catalan = load_species_catalan(out_dir / "species_timeseries.json")
    records = municipal_records(ref_dir, species_catalan)

    # Deduplicate Wikipedia trees against municipal records: same species and
    # within MATCH_WIKI_M (40 m). (The municipal and Wikipedia names for the
    # same tree differ, and the Jardí Botànic Històric has many trees close
    # together.)
    def species_match(a: str, b: str) -> bool:
        return bool(a and b) and clean_species_scientific(a) == clean_species_scientific(b)

    wiki = wiki_records(ref_dir, species_catalan)
    wiki_merged = 0
    for record in wiki:
        match = next(
            (
                existing
                for existing in records
                if species_match(record["cientific"], existing["cientific"])
                and haversine_m(record["lat"], record["lon"], existing["lat"], existing["lon"])
                <= MATCH_WIKI_M
            ),
            None,
        )
        if match:
            wiki_merged += 1
            match["fonts"].extend(record["fonts"])
            match["codi_proteccio"] = record.get("catalog_number")
            existing_match = match.get("proteccio") or ""
            if "Monumental" not in existing_match:
                match["proteccio"] = f"{existing_match} · Monumental (AM previst)"
        else:
            records.append(record)

    curated = curated_records(Path(args.curated))
    for record in curated:
        match = next(
            (
                existing
                for existing in records
                if species_match(record["cientific"], existing["cientific"])
                and haversine_m(record["lat"], record["lon"], existing["lat"], existing["lon"])
                <= 25.0
            ),
            None,
        )
        if match:
            if record["codi_inventari"] and not match.get("codi_inventari"):
                match["codi_inventari"] = record["codi_inventari"]
            match["fonts"].extend(record["fonts"])
            if record["any_estimat"] and not match.get("any_estimat"):
                match["any_estimat"] = record["any_estimat"]
                match["any_font"] = record["any_font"]
        else:
            records.append(record)

    quarter, inventory = load_inventory(raw_dir, out_dir, args.quarter or None)
    matched_inventory = 0
    unmatched_inventory = 0
    for row in inventory:
        match = None
        best_distance = MATCH_MUNICIPAL_M
        for existing in records:
            if not species_match(row["cientific"], existing["cientific"]):
                continue
            distance = haversine_m(row["lat"], row["lon"], existing["lat"], existing["lon"])
            if distance <= best_distance:
                best_distance = distance
                match = existing
        if match:
            matched_inventory += 1
            if not match.get("codi_inventari") and row["codi"]:
                enrich_from_inventory(match, row)
            elif match.get("codi_inventari") and not match.get("inventari"):
                enrich_from_inventory(match, row)
            continue
        unmatched_inventory += 1
        scientific = normalize_whitespace(row["cientific"])
        catalan = normalize_whitespace(row["catala"])
        label = catalan or scientific or "Arbre"
        if row["adreca"]:
            label = f"{label} ({row['adreca']})"
        record = {
            "id": f"inv-{slugify(row['codi'] or label)}",
            "nom": label,
            "cientific": scientific,
            "catala": catalan,
            "lat": row["lat"],
            "lon": row["lon"],
            "adreca": row["adreca"],
            "barri": row["barri"],
            "districte": row["districte"],
            "tipus": "arbre",
            "unitats": 1,
            "any_estimat": None,
            "any_font": "No informat a l'inventari",
            "proteccio": "Interès local (inventari)",
            "descripcio": "",
            "fotos": [],
            "fonts": [
                {
                    "nom": "Inventari viari de l'Ajuntament de Barcelona",
                    "url": INVENTORY_URL,
                    "llicencia": MUNICIPAL_LICENSE,
                }
            ],
            "codi_inventari": row["codi"],
            "catalog_number": None,
            "catalog_year": None,
            "dimensions": None,
            "font_principal": "inventari",
            "inventari": {
                "catalogacio": row["catalogacio"] or None,
                "categoria": row["categoria"] or None,
                "data_plantacio": row["data_plantacio"] or None,
                "tipus_reg": row["tipus_reg"] or None,
                "tipus_aigua": row["tipus_aigua"] or None,
            },
        }
        records.append(record)

    # Stable order: records with photos and description first, then name.
    records.sort(
        key=lambda r: (
            0 if r["font_principal"] != "inventari" else 1,
            -(len(r.get("fotos") or []) > 0),
            ascii_fold(r.get("nom") or ""),
        )
    )

    counts = Counter(r["font_principal"] for r in records)
    payload = {
        "meta": {
            "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "sources": {
                "municipal": "Dataset municipal d'arbres d'interès local (Open Data BCN, CC BY 4.0)",
                "wiki": "Llista d'arbres monumentals de Catalunya, secció Barcelonès (Viquipèdia, CC BY-SA 4.0)",
                "curadoria": "Curadoria manual documentada (pipeline/notables_curated.json)",
                "inventari": (
                    f"Inventari viari {quarter} amb catalogacio = INTERÈS LOCAL "
                    "(Open Data BCN, CC BY 4.0)"
                ),
            },
            "quarter": quarter,
            "counts": {
                "total": len(records),
                "by_source": dict(counts),
                "wiki_merged": wiki_merged,
                "inventory_matched": matched_inventory,
                "inventory_unmatched": unmatched_inventory,
                "with_photos": sum(1 for r in records if r.get("fotos")),
                "with_description": sum(1 for r in records if r.get("descripcio")),
                "with_birth_year": sum(1 for r in records if r.get("any_estimat")),
            },
            "note": (
                "El dataset municipal són llocs/equipaments (de vegades arbredes o grups d'arbres), "
                "no sempre un exemplar individual. Els registres de l'inventari s'han desduplicat "
                "per proximitat (≤50 m) respecte de les altres fonts; la resta s'afegeix com a "
                "complement sense descripció ni foto."
            ),
        },
        "trees": records,
    }

    out_path = out_dir / "notable_trees.json"
    out_path.write_text(
        json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n",
        encoding="utf-8",
    )
    print(
        f"Wrote {out_path} ({out_path.stat().st_size / 1024:.1f} KiB): "
        f"{len(records)} records {dict(counts)}"
    )

    report_path = out_dir / "quality_report.json"
    if report_path.exists():
        try:
            report = json.loads(report_path.read_text(encoding="utf-8"))
        except json.JSONDecodeError:
            report = {}
        report["notables"] = {
            "generated_at": payload["meta"]["generated_at"],
            "quarter": quarter,
            "total": len(records),
            "by_source": dict(counts),
            "wiki_merged": wiki_merged,
            "inventory_rows": len(inventory),
            "inventory_matched": matched_inventory,
            "inventory_unmatched": unmatched_inventory,
            "with_photos": payload["meta"]["counts"]["with_photos"],
            "with_description": payload["meta"]["counts"]["with_description"],
            "with_birth_year": payload["meta"]["counts"]["with_birth_year"],
            "missing_coordinates": sum(
                1 for r in records if not (math.isfinite(r["lat"]) and math.isfinite(r["lon"]))
            ),
        }
        report_path.write_text(
            json.dumps(report, ensure_ascii=False, separators=(",", ":")) + "\n",
            encoding="utf-8",
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
