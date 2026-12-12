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

Record an attempt in the Trial Lab or download the JSON template and use a catalog ID for each missile. Keep your platform-relative bands consistent across comparable trials. An attempt can include a failure to acquire a lock, and the reported rate is hits per attempt.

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
| `hudIasKmh` | Optional non-negative indicated airspeed reading in km/h from the War Thunder HUD |
| `sensorMode` | Optional HUD sensor mode used to keep trials in separate setups |
| `outcome` | Optional Hit, No lock, Lost track, Miss, or Unspecified. The value must agree with `hit`. |

Imports replace the previous browser-local log. You can export the recorded and imported trials together. The original schema 1 format remains supported.

In **Launch conditions**, choose a variable and hold the other recorded variables fixed. Each band shows the observed hit proportion and a two-sided 95% Wilson score interval. A comparison can rank bands once at least two have five or more trials. It ranks by the lower confidence bound, then by observed hit rate, and shows ties. **Optimal launch speed** reports the best observed speed band in the matched setup and summarizes any game HUD IAS readings for that band. The illustrative dataset is synthetic.

- [Airborne radar modes and controls](https://wiki.warthunder.com/mechanics/198-airborne-radars)
- [Reading the in-game radar display](https://wiki.warthunder.com/video/7468-how-to-read-radar)
- [Radar and weapon-selector HUD changes](https://wiki.warthunder.com/video/4918-new-aircraft-ui)

War Thunder is a trademark of Gaijin Entertainment.

## Replay flight graphs

This dashboard is intended exclusively for the War Thunder video game and uses game catalog data and in-game replay observations for gameplay analysis. Open **Flight analysis** to see the fictional demo, or select up to three catalog variants and open **Compare**. Import recorded War Thunder telemetry with the JSON template. **Choose traces** lets you select up to three variants directly from the imported scenario. The last valid replay, its active scenario, and its selected traces are saved in this browser when storage is available. Use **Forget saved replay** to clear the local copy.

**Explore comparison examples** contains ten War Thunder matchups across active radar, semi-active radar, infrared, and mixed guidance. Variant names and guidance labels come from the game catalog. The curves are synthetic illustrations of the interface. **Trace coverage** shows the sample count and lets you jump to the beginning or end of each visible trace in both examples and imported replays.

Each scenario contains the shared launcher and target altitude and speed, plus initial separation. Record all its traces under the same game conditions and patch. Use one trace per variant and enter its catalog ID. Each trace needs at least two samples with increasing elapsed time in seconds. Use metres for horizontal downrange distance and in-game altitude, and metres per second for speed. Include `targetRangeM` on samples where the game replay supplies that measurement. The scrubber interpolates between samples and displays a dash outside each trace's recorded time span.

Use the legend to isolate traces. The Play button and scrubber keep the cursor and readout synchronized. You can also seek by clicking a time-based graph. The target range view shows gaps when a replay omits that measurement.

**Shared time only** restricts the graph and playback to the replay time covered by every visible trace. If there is a single shared instant, the readout stays at that instant. Optional measurements still show gaps wherever the source omits them.

**Set reference time** marks the cursor position and adds signed changes to the readout as you scrub. The CSV download includes the current and reference measurements, changes in SI units, and the game replay or demo label for each visible trace. Missing measurements appear as blank cells in the CSV.

**Compare readings with** adds differences from a visible reference trace at the current replay time. The CSV includes that reference trace and the same-time differences when selected.

**Plot differences** graphs the same-time differences for speed, altitude, downrange distance, or target range against a zero line. Curves cover the overlap of each trace and the reference. Missing replay measurements leave gaps.

References for the interface include [War Thunder's missile comparison development article](https://warthunder.com/en/news/10061-development-comparison-of-missile-parameters-improved-tracking-on-the-minimap-en), [WarThunder Plotter Plus](https://github.com/EvergardenRoxy/WarThunder-Plotter-Plus), and [WTRTI](https://github.com/MeSoftHorny/WTRTI).
