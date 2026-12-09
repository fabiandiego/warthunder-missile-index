# War Thunder Missile Index

The dashboard is a public, game-specific reference for comparing guided missile variants from the December 2026 War Thunder game data. It opens on a searchable catalog with role and guidance filters and supports a side-by-side comparison of three variants.

## Approaches

A hosted database would support shared submissions and accounts, with a service to run and moderate. A single static site can ship a reproducible catalog, accept local test logs, and deploy using GitHub Pages. The static approach fits the requested repository workflow and keeps test logs on the viewer's device.

## Data and interface

- Start from the December 4 live patch identified in Gaijin's changelog and its corresponding pinned community game-data export.
- Classify guided missile entries and show provenance and gaps. Actual loadout availability and unmapped variants can differ from the export.
- Let players compare controlled custom-battle trials by game patch, platform, mode, target setup, and scenario bands. Show trial counts and Wilson intervals. Present the best observed scenario when there are at least five trials in a setup.
- Label sample observations as illustrative. The diagrams show generic game display concepts, and the dashboard leaves empty results visible.
- Draw original charts, a radar scope, and an aircraft illustration for an independent fan-site layout.
- Publish the static site at `fabiandiego/warthunder-missile-index` with GitHub Pages.
