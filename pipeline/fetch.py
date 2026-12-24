#!/usr/bin/env python3
"""Download quarterly CSV ZIP files for Barcelona tree inventories.

Usage examples:
    python pipeline/fetch.py --list
    python pipeline/fetch.py --datasets viari --quarters 2018_1T,2026_3T
    python pipeline/fetch.py
"""

from __future__ import annotations

import argparse
import json
import re
import sys
import time
import zipfile
from datetime import datetime, timezone
from pathlib import Path

import requests

CKAN_BASE = "https://opendata-ajuntament.barcelona.cat/data/api/3/action"
DATASETS = {
    "viari": {"package": "arbrat-viari", "label": "Arbrat viari"},
    "zona": {"package": "arbrat-zona", "label": "Arbrat zona"},
    "parcs": {"package": "arbrat-parcs", "label": "Arbrat parcs"},
}
QUARTER_RE = re.compile(r"^(\d{4})_([1-4])T.*\.csv\.zip$", re.IGNORECASE)
ROOT = Path(__file__).resolve().parent.parent
RAW_DIR = ROOT / "data-raw"


def package_show(package_id: str, session: requests.Session) -> dict:
    """Consulta CKAN amb reintents (el portal retorna 503 esporàdicament)."""
    last_error: Exception | None = None
    for attempt in range(1, 4):
        try:
            response = session.get(
                f"{CKAN_BASE}/package_show",
                params={"id": package_id},
                timeout=60,
            )
            response.raise_for_status()
            payload = response.json()
            if not payload.get("success"):
                raise RuntimeError(f"CKAN error for {package_id}")
            return payload["result"]
        except Exception as error:  # noqa: BLE001 - retried below
            last_error = error
            if attempt < 3:
                time.sleep(2 * attempt)
    raise RuntimeError(f"CKAN package_show failed for {package_id}: {last_error}")


def discover_resources(dataset_key: str, session: requests.Session) -> list[dict]:
    package_id = DATASETS[dataset_key]["package"]
    package = package_show(package_id, session)

    resources = []
    seen_quarters: set[str] = set()
    for resource in package.get("resources", []):
        name = resource.get("name") or ""
        match = QUARTER_RE.match(name)
        if not match:
            continue
        year, quarter = int(match.group(1)), int(match.group(2))
        quarter_key = f"{year}_{quarter}T"
        if quarter_key in seen_quarters:
            continue
        seen_quarters.add(quarter_key)
        resources.append(
            {
                "quarter": quarter_key,
                "year": year,
                "quarter_number": quarter,
                "name": name,
                "url": resource.get("url"),
                "format": resource.get("format"),
                "size": resource.get("size"),
                "modified": resource.get("last_modified") or resource.get("created"),
            }
        )
    resources.sort(key=lambda r: (r["year"], r["quarter_number"]))
    return resources


def expected_size(resource: dict) -> int | None:
    value = resource.get("size")
    if value in (None, ""):
        return None
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


def valid_cached_zip(path: Path, resource: dict) -> bool:
    if not path.exists() or path.stat().st_size == 0:
        return False
    expected = expected_size(resource)
    if expected is not None and path.stat().st_size != expected:
        return False
    if not zipfile.is_zipfile(path):
        return False
    try:
        with zipfile.ZipFile(path) as archive:
            return archive.testzip() is None
    except (OSError, zipfile.BadZipFile):
        return False


def download_file(url: str, destination: Path, session: requests.Session) -> None:
    destination.parent.mkdir(parents=True, exist_ok=True)
    temporary = destination.with_suffix(destination.suffix + ".part")
    last_error: Exception | None = None
    for attempt in range(1, 4):
        try:
            with session.get(url, stream=True, timeout=180) as response:
                response.raise_for_status()
                with temporary.open("wb") as handle:
                    for chunk in response.iter_content(chunk_size=1024 * 1024):
                        if chunk:
                            handle.write(chunk)
            if not temporary.exists() or temporary.stat().st_size == 0:
                raise RuntimeError("empty download")
            temporary.replace(destination)
            return
        except Exception as error:  # noqa: BLE001 - retried below
            last_error = error
            if temporary.exists():
                temporary.unlink()
            if attempt < 3:
                time.sleep(2 * attempt)
    raise RuntimeError(f"Failed to download {url}: {last_error}")


def load_manifest(path: Path) -> dict:
    if path.exists():
        return json.loads(path.read_text(encoding="utf-8"))
    return {"updated_at": None, "files": {}}


def save_manifest(path: Path, manifest: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    manifest["updated_at"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
    path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--datasets",
        default="viari,zona,parcs",
        help="Comma-separated datasets: viari,zona,parcs",
    )
    parser.add_argument(
        "--quarters",
        default="",
        help="Optional comma-separated quarters, e.g. 2018_1T,2026_3T",
    )
    parser.add_argument("--list", action="store_true", help="List resources without downloading")
    parser.add_argument("--force", action="store_true", help="Re-download existing files")
    args = parser.parse_args()

    dataset_keys = [key.strip() for key in args.datasets.split(",") if key.strip()]
    unknown = [key for key in dataset_keys if key not in DATASETS]
    if unknown:
        parser.error(f"Unknown dataset(s): {', '.join(unknown)}")
    selected_quarters = {
        quarter.strip() for quarter in args.quarters.split(",") if quarter.strip()
    }

    session = requests.Session()
    session.headers.update({"User-Agent": "arbrat-barcelona-pipeline/0.1"})
    manifest_path = RAW_DIR / "manifest.json"
    manifest = load_manifest(manifest_path)
    failures = []

    for dataset_key in dataset_keys:
        try:
            resources = discover_resources(dataset_key, session)
        except Exception as error:  # noqa: BLE001
            failures.append((dataset_key, str(error)))
            print(f"ERROR discovering {dataset_key}: {error}", file=sys.stderr)
            continue

        if selected_quarters:
            resources = [r for r in resources if r["quarter"] in selected_quarters]

        print(f"## {dataset_key} ({DATASETS[dataset_key]['package']}): {len(resources)} quarters")
        for resource in resources:
            if args.list:
                print(f"  {resource['quarter']}  {resource['name']}  {resource['url']}")
                continue

            destination = RAW_DIR / dataset_key / f"{resource['quarter']}.zip"
            key = f"{dataset_key}/{resource['quarter']}"
            previous = manifest.get("files", {}).get(key, {})
            cached = False
            if destination.exists() and not args.force:
                if valid_cached_zip(destination, resource):
                    cached = True
                    print(f"  = {destination.relative_to(ROOT)} (cached)")
                else:
                    print(f"  ! {destination.relative_to(ROOT)} (cached invàlid, es torna a baixar)")
            if not cached:
                print(f"  + {dataset_key}/{resource['quarter']}.zip")
                try:
                    download_file(resource["url"], destination, session)
                except Exception as error:  # noqa: BLE001
                    failures.append((key, str(error)))
                    print(f"    ERROR: {error}", file=sys.stderr)
                    continue
            manifest["files"][key] = {
                "dataset": dataset_key,
                "quarter": resource["quarter"],
                "resource_name": resource["name"],
                "url": resource["url"],
                "size": destination.stat().st_size if destination.exists() else None,
                "downloaded_at": previous.get("downloaded_at")
                if cached
                else datetime.now(timezone.utc).isoformat(timespec="seconds"),
            }

    if not args.list:
        save_manifest(manifest_path, manifest)
    if failures:
        print(f"\n{len(failures)} error(s):", file=sys.stderr)
        for item, error in failures:
            print(f"  - {item}: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
