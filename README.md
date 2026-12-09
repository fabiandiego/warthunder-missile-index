# War Thunder Missile Index

An independent War Thunder dashboard for comparing guided missile variants across air, ground, and naval roles. The December 2026 catalog uses the game-data export for live patch 2.61.0.63, released on 4 December 2026. Catalog labels come from the pinned export. Some ground and naval variants have reviewed classifications, and an entry in the files may be event-only or unused. The dashboard lists these coverage limits in **Data & sources**.

- [Dashboard](https://fabiandiego.github.io/warthunder-missile-index/)
- [Official patch changelog](https://warthunder.com/en/game/changelog/current/1926)
- [Pinned game-data export](https://github.com/gszabi99/War-Thunder-Datamine/tree/7e673f5a88e9c62a60e0cfabec08c3fa881763e6)

## Local development

Run the dashboard with Python 3.10+ and use Node 24 for the tests. The site has no runtime dependencies.

```sh
python3 -m http.server 3000 --directory site
npm test
```

Open `http://localhost:3000`. GitHub Pages deploys the `site` directory from `main` through the included GitHub Actions workflow. The repository's Pages source must be **GitHub Actions**.

## Update the catalog

Find the patch in Gaijin's changelog and its corresponding commit in the community export. Give the importer the full commit SHA, the exact game patch, and the official release date and changelog URL. The importer refuses a version mismatch or a substantially incomplete snapshot. Review the catalog diff, including the ground and naval classification list when new weapons appear, before publishing.

```sh
python3 scripts/refresh_catalog.py \
  --ref 7e673f5a88e9c62a60e0cfabec08c3fa881763e6 \
  --patch 2.61.0.63 \
  --released 2026-12-04 \
  --changelog https://warthunder.com/en/game/changelog/current/1926
npm test
```

The published catalog is generated from named rocket definitions and localized surface ammunition records. Review `scripts/surface_weapons.csv` for curated additions and `scripts/refresh_catalog.py` for role and guidance rules. Game configurations can include unused variants. The site does not index platform loadouts.

## Bring custom-battle results

Download the template from the Trial lab and use a catalog ID for each missile. Record each attempt as a JSON object and mark `hit` true or false. Keep your platform-relative bands consistent across comparable trials.

| Field | Accepted values |
| --- | --- |
| `patch` | Four-part game version |
| `mode`, `platform`, `target` | Setup labels used to keep trials comparable |
| `speed` | Low, Medium, High, Stationary |
| `altitude` | Low, Medium, High, Surface |
| `angle` | Forward, Oblique, Crossing |
| `distance` | Near, Medium, Far |
| `countermeasures` | None, Deployed |
| `hit` | JSON boolean |

Imports replace the previous browser-local log. The Trial lab reports hit proportions and two-sided 95% Wilson score intervals. A best observed scenario requires at least five trials and is ranked by its lower interval bound. The illustrative dataset is synthetic.

War Thunder is a trademark of Gaijin Entertainment.
