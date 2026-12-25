#!/usr/bin/env python3
"""Download small persistent reference datasets into dades/.

Currently downloads:
- Official administrative units polygon layer (barris, districtes, etc.)
- Local-interest trees dataset (JSON)
- Population registry 2026 and 2018 by age (CSV)
- Public green spaces larger than 0.5 ha (GPKG)
- Proximity deficit to public green spaces by age group (six GPKG, 2018)
- Monthly rainfall and temperature series of Barcelona (since 1786 / 1780)
- Air-quality immission maps by street section (2024), noise exposure (2022),
  mobility gauges (2025) and the 2022 population registry
"""

from __future__ import annotations

import io
import json
import re
import time
import zipfile
from datetime import datetime, timezone
from pathlib import Path

import requests

CKAN_BASE = "https://opendata-ajuntament.barcelona.cat/data/api/3/action"
ROOT = Path(__file__).resolve().parent.parent
REF_DIR = ROOT / "dades"


def package_resources(package_id: str, session: requests.Session) -> list[dict]:
    last_error: Exception | None = None
    for attempt in range(1, 4):
        try:
            response = session.get(
                f"{CKAN_BASE}/package_show", params={"id": package_id}, timeout=60
            )
            response.raise_for_status()
            payload = response.json()
            if not payload.get("success"):
                raise RuntimeError(f"CKAN error for {package_id}")
            return payload["result"].get("resources", [])
        except Exception as error:  # noqa: BLE001 - retried below
            last_error = error
            if attempt < 3:
                time.sleep(2 * attempt)
    raise RuntimeError(f"CKAN package_show failed for {package_id}: {last_error}")


def find_resource(resources: list[dict], name: str) -> dict:
    for resource in resources:
        if resource.get("name") == name:
            return resource
    raise KeyError(f"Resource not found: {name}")


def download_bytes(url: str, session: requests.Session) -> bytes:
    last_error: Exception | None = None
    for attempt in range(1, 4):
        try:
            response = session.get(url, timeout=180)
            response.raise_for_status()
            return response.content
        except Exception as error:  # noqa: BLE001 - retried below
            last_error = error
            if attempt < 3:
                time.sleep(2 * attempt)
    raise RuntimeError(f"Failed to download {url}: {last_error}")


WIKI_API = "https://ca.wikipedia.org/w/api.php"
WIKI_TITLE = "Llista d'arbres monumentals de Catalunya"
WIKI_SECTION = "Barcelonès"


def clean_wiki_markup(value: str) -> str:
    value = value.strip()
    value = re.sub(r"\[\[(?:[^|\]]*\|)?([^\]]*)\]\]", r"\1", value)
    value = re.sub(r"<br\s*/?>", " ", value, flags=re.I)
    value = value.replace("'''", "").replace("''", "")
    value = re.sub(r"<[^>]+>", " ", value)
    return re.sub(r"\s+", " ", value).strip()


def parse_wiki_templates(section: str) -> list[dict]:
    trees = []
    pattern = re.compile(r"\{\{\s*Filera patrimoni natural\b(.*?)\n\}\}", re.S)
    for match in pattern.finditer(section):
        body = match.group(1)
        params: dict[str, str] = {}
        last_key: str | None = None
        for line in body.splitlines():
            line = line.strip()
            if not line:
                continue
            if line.startswith("|"):
                if "=" in line:
                    key, value = line[1:].split("=", 1)
                    last_key = key.strip()
                    params[last_key] = value.strip()
                elif last_key:
                    params[last_key] += " " + line
            elif last_key:
                params[last_key] += " " + line
        lat = params.get("lat", "").strip()
        lon = params.get("lon", "").strip()
        try:
            lat_f, lon_f = float(lat), float(lon)
        except ValueError:
            continue
        image = clean_wiki_markup(params.get("imatge", ""))
        trees.append(
            {
                "nom": clean_wiki_markup(params.get("nom", "")),
                "especie": clean_wiki_markup(params.get("tipus", "").split("<br")[0]),
                "proteccio": clean_wiki_markup(params.get("protecció", "")),
                "lloc": clean_wiki_markup(params.get("lloc", "")),
                "municipi": clean_wiki_markup(params.get("municipi", "")),
                "lat": lat_f,
                "lon": lon_f,
                "codi": clean_wiki_markup(params.get("codi", "")),
                "fitxa": clean_wiki_markup(params.get("fitxa", "")),
                "imatge": image,
                "commons": clean_wiki_markup(params.get("commonscat", "")),
            }
        )
    return trees


def fetch_wiki_barcelones(session: requests.Session) -> dict:
    last_error: Exception | None = None
    for attempt in range(1, 4):
        try:
            response = session.get(
                WIKI_API,
                params={
                    "action": "query",
                    "prop": "revisions",
                    "titles": WIKI_TITLE,
                    "rvslots": "main",
                    "rvprop": "content",
                    "format": "json",
                    "formatversion": "2",
                },
                timeout=60,
            )
            response.raise_for_status()
            payload = response.json()
            pages = payload.get("query", {}).get("pages", [])
            if not pages or "revisions" not in pages[0]:
                raise RuntimeError(f"Wikipedia page not found: {WIKI_TITLE}")
            content = pages[0]["revisions"][0]["slots"]["main"]["content"]
            section_match = re.search(
                rf"^==\s*{re.escape(WIKI_SECTION)}\s*==\s*$(.*?)(?=^==\s*|\Z)",
                content,
                flags=re.M | re.S,
            )
            if not section_match:
                raise RuntimeError(f"Section not found in Wikipedia page: {WIKI_SECTION}")
            trees = parse_wiki_templates(section_match.group(1))
            if not trees:
                raise RuntimeError(f"No trees parsed from Wikipedia section: {WIKI_SECTION}")
            now = datetime.now(timezone.utc).isoformat(timespec="seconds")
            return {
                "meta": {
                    "fetched_at": now,
                    "title": WIKI_TITLE,
                    "section": WIKI_SECTION,
                    "page_url": f"https://ca.wikipedia.org/wiki/{WIKI_TITLE.replace(' ', '_')}",
                    "license": "CC BY-SA 4.0 (text i imatges segons cada fitxa de Wikimedia Commons)",
                    "note": "Llista extreta de la Viquipèdia; les fitxes oficials de la Generalitat no són descarregables.",
                },
                "trees": trees,
            }
        except Exception as error:  # noqa: BLE001 - retried below
            last_error = error
            if attempt < 3:
                time.sleep(2 * attempt)
    raise RuntimeError(f"Failed to fetch Wikipedia list: {last_error}")


def write_files_atomic(files: dict[Path, bytes | str]) -> None:
    staged: list[tuple[Path, Path]] = []
    try:
        for path, content in files.items():
            path.parent.mkdir(parents=True, exist_ok=True)
            temporary = path.with_name(path.name + ".part")
            if isinstance(content, bytes):
                temporary.write_bytes(content)
            else:
                temporary.write_text(content, encoding="utf-8")
            staged.append((temporary, path))
        for temporary, path in staged:
            temporary.replace(path)
    finally:
        for temporary, _ in staged:
            if temporary.exists():
                temporary.unlink()


def main() -> int:
    session = requests.Session()
    session.headers.update({"User-Agent": "arbrat-barcelona-pipeline/0.1"})
    REF_DIR.mkdir(parents=True, exist_ok=True)
    manifest = {"updated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"), "files": {}}
    pending: dict[Path, bytes | str] = {}

    # 1. Administrative units (zip containing JSON layers)
    resources = package_resources("20170706-districtes-barris", session)
    resource = find_resource(resources, "Unitats_Administratives_BCN.geojson")
    archive_bytes = download_bytes(resource["url"], session)
    with zipfile.ZipFile(io.BytesIO(archive_bytes)) as archive:
        json_names = [n for n in archive.namelist() if n.lower().endswith(".json")]
        if not json_names:
            raise RuntimeError("No JSON found in unitats-admin.zip")
        polygon_name = next(
            (n for n in json_names if "POLIGONS" in n.upper()), json_names[0]
        )
        polygon_bytes = archive.read(polygon_name)
    archive_path = REF_DIR / "unitats-admin.zip"
    polygons_path = REF_DIR / "unitats_admin_poligons.json"
    pending[archive_path] = archive_bytes
    pending[polygons_path] = polygon_bytes
    manifest["files"]["unitats_admin_poligons.json"] = {
        "source": resource["url"],
        "resource_name": resource["name"],
        "size": len(polygon_bytes),
    }

    # 2. Local interest trees
    resources = package_resources("arbres-interes-local", session)
    resource = find_resource(resources, "opendatabcn_arbres.json")
    local_trees_bytes = download_bytes(resource["url"], session)
    local_trees_path = REF_DIR / "arbres_interes_local.json"
    pending[local_trees_path] = local_trees_bytes
    manifest["files"]["arbres_interes_local.json"] = {
        "source": resource["url"],
        "resource_name": resource["name"],
        "size": len(local_trees_bytes),
    }

    # 3. Population registry 2026 by barri and census section
    resources = package_resources("pad_mdbas", session)
    resource = find_resource(resources, "2026_pad_mdbas.csv")
    population_bytes = download_bytes(resource["url"], session)
    population_path = REF_DIR / "pad_mdbas_2026.csv"
    pending[population_path] = population_bytes
    manifest["files"]["pad_mdbas_2026.csv"] = {
        "source": resource["url"],
        "resource_name": resource["name"],
        "size": len(population_bytes),
    }

    # 4. Public green spaces larger than 0.5 ha (2019, GeoPackage).
    resources = package_resources("espais-verds-publics", session)
    resource = find_resource(resources, "2019_pev_parcs_od.gpkg")
    green_bytes = download_bytes(resource["url"], session)
    green_path = REF_DIR / "pev_parcs_od.gpkg"
    pending[green_path] = green_bytes
    manifest["files"]["pev_parcs_od.gpkg"] = {
        "source": resource["url"],
        "resource_name": resource["name"],
        "size": len(green_bytes),
        "license": "CC BY 4.0",
        "source_year": 2019,
    }

    # 5. Population registry 2018 by age, barri and census section (denominator
    #    for the 2018 proximity deficit dataset).
    resources = package_resources("pad_mdbas_edat-1", session)
    resource = find_resource(resources, "2018_pad_mdbas_edat-1.csv")
    age_population_bytes = download_bytes(resource["url"], session)
    age_population_path = REF_DIR / "pad_mdbas_edat_2018.csv"
    pending[age_population_path] = age_population_bytes
    manifest["files"]["pad_mdbas_edat_2018.csv"] = {
        "source": resource["url"],
        "resource_name": resource["name"],
        "size": len(age_population_bytes),
        "license": "CC BY 4.0",
        "source_year": 2018,
    }

    # 6. Proximity deficit to public green spaces by age group (2018, six
    #    GeoPackages, one per age group).
    proximity_groups = ["0-4", "5-14", "15-19", "20-34", "35-74", "75"]
    resources = package_resources("deficit-proximitat-espai-verd", session)
    proximity_saved: list[tuple[Path, int]] = []
    for group in proximity_groups:
        resource = find_resource(resources, f"2018_pev_risc_{group}_od.gpkg")
        proximity_bytes = download_bytes(resource["url"], session)
        proximity_path = REF_DIR / f"pev_risc_{group}_od.gpkg"
        pending[proximity_path] = proximity_bytes
        proximity_saved.append((proximity_path, len(proximity_bytes)))
        manifest["files"][proximity_path.name] = {
            "source": resource["url"],
            "resource_name": resource["name"],
            "size": len(proximity_bytes),
            "license": "CC BY 4.0",
            "source_year": 2018,
        }

    # 7. Monumental trees in the Barcelonès from the Catalan Wikipedia list.
    #    There is no official downloadable dataset from the Generalitat; the
    #    Wikipedia list is the most complete structured source (CC BY-SA).
    wiki = fetch_wiki_barcelones(session)
    wiki_text = json.dumps(wiki, ensure_ascii=False, indent=2) + "\n"
    wiki_path = REF_DIR / "barcelones.wiki.json"
    pending[wiki_path] = wiki_text
    manifest["files"]["barcelones.wiki.json"] = {
        "source": wiki["meta"]["page_url"],
        "resource_name": wiki["meta"]["title"],
        "size": len(wiki_text.encode("utf-8")),
    }

    # 8. Monthly rainfall series of Barcelona since 1786 (Meteo.cat, CC BY 4.0).
    resources = package_resources("precipitacio-hist-bcn", session)
    resource = find_resource(resources, "PrecipitacionsBCNDesDe1786_long.csv")
    precipitation_bytes = download_bytes(resource["url"], session)
    precipitation_path = REF_DIR / "precipitacio_hist_bcn.csv"
    pending[precipitation_path] = precipitation_bytes
    manifest["files"][precipitation_path.name] = {
        "source": resource["url"],
        "resource_name": resource["name"],
        "dataset": "precipitacio-hist-bcn",
        "size": len(precipitation_bytes),
        "license": "CC BY 4.0",
        "source_institution": "Servei Meteorològic de Catalunya (Meteo.cat)",
    }

    # 9. Monthly mean temperature series of Barcelona since 1780 (Meteo.cat,
    #    CC BY 4.0).
    resources = package_resources("temperatures-hist-bcn", session)
    resource = find_resource(resources, "TemperaturesBCNDesDe1780_long.csv")
    temperature_bytes = download_bytes(resource["url"], session)
    temperature_path = REF_DIR / "temperatures_hist_bcn.csv"
    pending[temperature_path] = temperature_bytes
    manifest["files"][temperature_path.name] = {
        "source": resource["url"],
        "resource_name": resource["name"],
        "dataset": "temperatures-hist-bcn",
        "size": len(temperature_bytes),
        "license": "CC BY 4.0",
        "source_institution": "Servei Meteorològic de Catalunya (Meteo.cat)",
    }

    # 10. Annual air-quality immission maps by street section (2024, three
    #     pollutants, GeoPackage in EPSG:25831).
    air_resources = package_resources("mapes-immissio-qualitat-aire", session)
    air_sources = [
        ("2024_Tramer_NO2_Mapa_Qualitat_Aire_BCN.gpkg", "aire_tramer_no2_2024.gpkg"),
        ("2024_Tramer_PM10_Mapa_Qualitat_Aire_BCN.gpkg", "aire_tramer_pm10_2024.gpkg"),
        ("2024_Tramer_PM2-5_Mapa_Qualitat_Aire_BCN.gpkg", "aire_tramer_pm25_2024.gpkg"),
    ]
    air_saved: list[tuple[Path, int]] = []
    for resource_name, filename in air_sources:
        resource = find_resource(air_resources, resource_name)
        air_bytes = download_bytes(resource["url"], session)
        air_path = REF_DIR / filename
        pending[air_path] = air_bytes
        air_saved.append((air_path, len(air_bytes)))
        manifest["files"][air_path.name] = {
            "source": resource["url"],
            "resource_name": resource["name"],
            "dataset": "mapes-immissio-qualitat-aire",
            "size": len(air_bytes),
            "license": "CC BY 4.0",
            "source_year": 2024,
        }

    # 11. Population exposed to environmental noise from the Strategic Noise
    #     Map (2022, barris, districtes and city, CSV).
    noise_resources = package_resources(
        "poblacio-exposada-mapa-estrategic-soroll", session
    )
    noise_sources = [
        ("2022_Poblacio_exposada_barris_Mapa_Estrategic_Soroll_BCN.csv",
         "soroll_poblacio_barris_2022.csv"),
        ("2022_Poblacio_exposada_districtes_Mapa_Estrategic_Soroll_BCN.csv",
         "soroll_poblacio_districtes_2022.csv"),
        ("2022_Poblacio_exposada_ciutat_Mapa_Estrategic_Soroll_BCN.csv",
         "soroll_poblacio_ciutat_2022.csv"),
    ]
    noise_saved: list[tuple[Path, int]] = []
    for resource_name, filename in noise_sources:
        resource = find_resource(noise_resources, resource_name)
        noise_bytes = download_bytes(resource["url"], session)
        noise_path = REF_DIR / filename
        pending[noise_path] = noise_bytes
        noise_saved.append((noise_path, len(noise_bytes)))
        manifest["files"][noise_path.name] = {
            "source": resource["url"],
            "resource_name": resource["name"],
            "dataset": "poblacio-exposada-mapa-estrategic-soroll",
            "size": len(noise_bytes),
            "license": "CC BY 4.0",
            "source_year": 2022,
        }

    # 12. Mobility gauges: device descriptions and 2025 detail (average daily
    #     traffic by month and day type).
    traffic_sources = [
        ("aforaments-descriptiu", "2025_aforament_descripcio.csv",
         "aforaments_descripcio_2025.csv"),
        ("aforaments-detall", "2025_aforament_detall_valor.csv",
         "aforaments_detall_2025.csv"),
    ]
    traffic_saved: list[tuple[Path, int]] = []
    for package_id, resource_name, filename in traffic_sources:
        resources = package_resources(package_id, session)
        resource = find_resource(resources, resource_name)
        traffic_bytes = download_bytes(resource["url"], session)
        traffic_path = REF_DIR / filename
        pending[traffic_path] = traffic_bytes
        traffic_saved.append((traffic_path, len(traffic_bytes)))
        manifest["files"][traffic_path.name] = {
            "source": resource["url"],
            "resource_name": resource["name"],
            "dataset": package_id,
            "size": len(traffic_bytes),
            "license": "CC BY 4.0",
            "source_year": 2025,
        }

    # 13. Population registry 2022 by barri (denominator for 2022 noise
    #     exposure percentages).
    resources = package_resources("pad_mdbas", session)
    resource = find_resource(resources, "2022_pad_mdbas.csv")
    population_2022_bytes = download_bytes(resource["url"], session)
    population_2022_path = REF_DIR / "pad_mdbas_2022.csv"
    pending[population_2022_path] = population_2022_bytes
    manifest["files"][population_2022_path.name] = {
        "source": resource["url"],
        "resource_name": resource["name"],
        "size": len(population_2022_bytes),
        "license": "CC BY 4.0",
        "source_year": 2022,
    }

    manifest_path = REF_DIR / "manifest.json"
    manifest_text = json.dumps(manifest, ensure_ascii=False, indent=2) + "\n"
    pending[manifest_path] = manifest_text
    write_files_atomic(pending)
    print(f"Saved {polygons_path.relative_to(ROOT)} ({len(polygon_bytes)} bytes)")
    print(f"Saved {local_trees_path.relative_to(ROOT)} ({len(local_trees_bytes)} bytes)")
    print(f"Saved {population_path.relative_to(ROOT)} ({len(population_bytes)} bytes)")
    print(f"Saved {green_path.relative_to(ROOT)} ({len(green_bytes)} bytes)")
    print(
        f"Saved {age_population_path.relative_to(ROOT)} "
        f"({len(age_population_bytes)} bytes)"
    )
    for proximity_path, proximity_size in proximity_saved:
        print(f"Saved {proximity_path.relative_to(ROOT)} ({proximity_size} bytes)")
    print(
        f"Saved {wiki_path.relative_to(ROOT)} "
        f"({len(wiki_text.encode('utf-8'))} bytes, {len(wiki['trees'])} trees)"
    )
    print(f"Saved {precipitation_path.relative_to(ROOT)} ({len(precipitation_bytes)} bytes)")
    print(f"Saved {temperature_path.relative_to(ROOT)} ({len(temperature_bytes)} bytes)")
    for air_path, air_size in air_saved:
        print(f"Saved {air_path.relative_to(ROOT)} ({air_size} bytes)")
    for noise_path, noise_size in noise_saved:
        print(f"Saved {noise_path.relative_to(ROOT)} ({noise_size} bytes)")
    for traffic_path, traffic_size in traffic_saved:
        print(f"Saved {traffic_path.relative_to(ROOT)} ({traffic_size} bytes)")
    print(
        f"Saved {population_2022_path.relative_to(ROOT)} "
        f"({len(population_2022_bytes)} bytes)"
    )
    print(f"Saved {manifest_path.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
