#!/usr/bin/env python3
"""Refresh the dashboard's named War Thunder game entries from a pinned export."""

import argparse
import csv
import io
import json
import os
import re
import tempfile
from pathlib import Path
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
UPSTREAM = "gszabi99/War-Thunder-Datamine"
ROCKETS = "aces.vromfs.bin_u/gamedata/weapons/rocketguns"
LOCALIZATION = "lang.vromfs.bin_u/lang/units_weaponry.csv"
ROLES = {
    "air-to-air": "Air-to-air",
    "surface-to-air": "Surface-to-air",
    "air-to-ground": "Air-to-ground",
    "anti-ship": "Anti-ship",
    "anti-tank guided": "Anti-tank",
    "anti-radiation": "Anti-radiation",
}
GUIDANCE = {
    "Active radar": r"aim[- ]?120|aim[- ]?54|r[- ]?77|r[- ]?37m|mica[- ]?em|pl[- ]?12|pl[- ]?15|pl[- ]?17|aam[- ]?4|derby|meteor|sd[- ]?10|rb 99",
    "Semi-active radar": r"aim[- ]?7[a-z]|r[- ]?27e?r|r[- ]?23r|r[- ]?24r|r[- ]?98mr|aspide|skyflash|r530f|530d|r[- ]?3r|pl[- ]?11",
    "Infrared": r"aim[- ]?9[a-z]|aim[- ]?132|sidewinder|r[- ]?60|r[- ]?73|r[- ]?74|r[- ]?27e?t|r[- ]?23t|r[- ]?24t|r[- ]?98mt|magic [12]|mica[- ]?ir|pl[- ]?[2589][a-z]*\b|iris[- ]?t|mistral|stinger|aam[- ]?[35]|firestreak|red top",
}
COUNTRIES = {
    "us": "USA", "su": "USSR", "uk": "Britain", "fr": "France", "il": "Israel",
    "is": "Israel", "jp": "Japan", "cn": "China", "ch": "China",
    "swd": "Sweden", "it": "Italy", "germ": "Germany", "de": "Germany",
    "tr": "Türkiye", "euro": "Europe", "rs": "Sweden", "br": "Brazil",
}
EXCEPTIONS = {
    "atam_mistral": "Air-to-air",
    "uk_sea_eagle": "Anti-ship",
    "us_agm_119a_penguin": "Anti-ship",
    "us_aim92_stinger": "Air-to-air",
}
LABEL_SUFFIX = re.compile(
    r"\s+(?:(?:air-to-air|air-to-ground|surface-to-air|anti-ship|anti-tank guided|anti-radiation)\s+)?missiles?\s*$",
    re.IGNORECASE,
)


def get(url, token=None):
    """Read an upstream text response with a finite timeout."""
    headers = {"User-Agent": "warthunder-missile-index"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    with urlopen(Request(url, headers=headers), timeout=35) as response:
        return response.read().decode("utf-8-sig")


def make_id(name, role):
    slug = re.sub(r"[^a-z0-9]+", "-", name.casefold()).strip("-")
    return f"{role.casefold()}-{slug}"


def guidance_for(name, role):
    if role == "Anti-radiation":
        return "Passive radar"
    if role == "Air-to-air":
        for label, pattern in GUIDANCE.items():
            if re.search(pattern, name, re.IGNORECASE):
                return label
    return "Unclassified"


def build(labels_csv, file_names, supplement):
    """Extract localized game names and labels, with curated ground and naval additions."""
    labels = {
        row[0]: row[1].strip()
        for row in csv.reader(io.StringIO(labels_csv), delimiter=";")
        if len(row) > 1 and row[1].strip()
    }
    entries = {}
    for filename in sorted(file_names, key=lambda item: (len(item), item)):
        if not filename.endswith(".blkx"):
            continue
        key = filename.removesuffix(".blkx")
        label = labels.get(f"weapons/{key}", "")
        if not LABEL_SUFFIX.search(label):
            continue
        lower = label.lower()
        role = next((role for token, role in ROLES.items() if token in lower), None)
        role = role or next((role for prefix, role in EXCEPTIONS.items() if key.startswith(prefix)), "Air-to-ground")
        name = labels.get(f"weapons/{key}/short") or LABEL_SUFFIX.sub("", label)
        country = COUNTRIES.get(key.split("_")[0], "—")
        entries.setdefault(make_id(name, role), {
            "id": make_id(name, role), "name": name, "role": role,
            "guidance": guidance_for(name, role), "family": country,
            "gameKey": key, "origin": "Game data",
        })

    for line in supplement:
        key, role, guidance, family = (line[field] for field in ("gameKey", "role", "guidance", "family"))
        name = labels.get(key) or labels.get(f"weapons/{key}/short")
        if not name:
            continue
        entry_id = make_id(name, role)
        entries[entry_id] = {
            "id": entry_id, "name": name, "role": role, "guidance": guidance,
            "family": family, "gameKey": key, "origin": "Game data + reviewed classification",
        }
    return sorted(entries.values(), key=lambda entry: (entry["role"], entry["name"].casefold()))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--ref", required=True, help="40-character commit SHA of the patch export")
    parser.add_argument("--patch", required=True, help="Exact in-game patch version")
    parser.add_argument("--released", required=True, help="Patch date in YYYY-MM-DD format")
    parser.add_argument("--changelog", required=True, help="Official patch changelog URL")
    parser.add_argument("--output", type=Path, default=ROOT / "site/data/catalog.json")
    args = parser.parse_args()
    if not re.fullmatch(r"[a-f0-9]{40}", args.ref):
        parser.error("--ref must be a full lowercase commit SHA")
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", args.released):
        parser.error("--released must use YYYY-MM-DD")
    if not args.changelog.startswith("https://warthunder.com/"):
        parser.error("--changelog must be an official War Thunder URL")

    raw = f"https://raw.githubusercontent.com/{UPSTREAM}/{args.ref}"
    version = get(f"{raw}/version").strip()
    if version != args.patch:
        parser.error(f"{args.ref} contains patch {version}, expected {args.patch}")
    tree = json.loads(get(
        f"https://api.github.com/repos/{UPSTREAM}/contents/{ROCKETS}?ref={args.ref}",
        os.environ.get("GH_TOKEN"),
    ))
    with (ROOT / "scripts/surface_weapons.csv").open(newline="", encoding="utf-8") as file:
        entries = build(get(f"{raw}/{LOCALIZATION}"), (item["name"] for item in tree), csv.DictReader(file))
    counts = {role: sum(entry["role"] == role for entry in entries) for role in ROLES.values()}
    if not isinstance(tree, list) or len(tree) >= 1000 or len(entries) < 150 or min(counts.values()) < 2:
        parser.error(f"unexpected catalog coverage, refusing to replace the snapshot: {counts}")
    payload = {
        "patch": version, "released": args.released, "commit": args.ref,
        "changelog": args.changelog, "roles": list(ROLES.values()),
        "source": f"https://github.com/{UPSTREAM}/tree/{args.ref}",
        "missiles": entries,
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile("w", dir=args.output.parent, delete=False, encoding="utf-8") as file:
        json.dump(payload, file, ensure_ascii=False, indent=2)
        file.write("\n")
    Path(file.name).replace(args.output)
    print(f"{version}: {len(entries)} entries {counts}")


if __name__ == "__main__":
    main()
