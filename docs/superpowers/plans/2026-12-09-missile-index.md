# Missile Index Implementation Plan

See [the dashboard design](../specs/2026-12-09-missile-index-design.md).

1. Build the patch-pinned catalog importer and validate that the snapshot contains unique role–variant pairs, correct patch provenance, and examples from each role. Confirm that invalid or incomplete inputs fail without replacing the snapshot.
2. Build the static dashboard, original canvas diagrams, and the comparison tray, filterable table, and patch-aware trial analysis. Verify empty, all-miss, all-hit, mixed-context, and low-sample cases.
3. Exercise search, category tabs, pagination, comparison, radar modes, and JSON import in Chromium. Check the desktop and mobile layouts and the behavior of deployed base-relative assets.
4. Commit to the authorized public GitHub repository, enable GitHub Pages, and verify the resulting deployment and data requests.
