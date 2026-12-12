const cases = [
  ['USA vs USSR', 'Active radar', ['aim-120c-7', 'r-77-1'], 'Compare both speed curves at the same replay time.'],
  ['Japan vs China', 'Active radar', ['aam-4', 'pl-12'], 'Pin a reference time to compare changes in distance and speed.'],
  ['France vs Israel', 'Active radar', ['mica-em', 'derby'], 'Use the trajectory view to compare altitude at similar downrange distances.'],
  ['Britain vs USA', 'Semi-active radar', ['skyflash', 'aim-7m'], 'Switch between distance and target range to examine different measurements.'],
  ['USSR vs USA', 'Semi-active radar', ['r-27er', 'aim-7p'], 'Scrub near the end and check how much of each trace is available.'],
  ['France vs Japan', 'Infrared', ['matra-r550-magic-2', 'aam-3'], 'Toggle a trace in the legend to isolate its curve.'],
  ['USA vs USSR', 'Infrared', ['aim-9m', 'r-73'], 'Pin an earlier time and inspect the signed altitude change for each trace.'],
  ['Sweden vs Britain', 'Mixed guidance', ['rb-99', 'skyflash-supertemp'], 'Compare the two guidance tags alongside the same set of plotted readings.'],
  ['Japan vs France', 'Mixed guidance', ['surface-to-air-type-81c-arh', 'surface-to-air-mistral'], 'Inspect how a gap in target-range samples appears on the graph.'],
  ['USA vs Israel', 'Mixed guidance', ['anti-tank-tow-2a', 'anti-tank-spike-lr-ii'], 'Compare the samples and time spans before reading the curves.'],
];

// Hand-authored demo shapes. These values illustrate the UI and encode no missile model or measured ranking.
const shapes = [
  [[0, 0, 0, 35, 560], [2, 90, 29, 52, 470], [4, 200, 82, 66, 380], [6, 340, 95, 68, 270], [8, 461, 65, 58, 200]],
  [[0, 0, 0, 35, 560], [2, 101, 13, 58, 460], [4, 225, 32, 65, 355], [6, 345, 42, 57, 260], [8, 450, 43, 50, 200], [10, 540, 42, 43, 135]],
  [[0, 0, 0, 35, 560], [2, 82, 37, 45, 490], [4, 190, 53, 61, 390], [6, 315, 33, 65, 300], [8, 435, 18, 54, 220]],
  [[0, 0, 0, 35, 560], [2, 92, 12, 49, 480], [4, 210, 26, 64, 375], [6, 335, 56, 61, 280], [8, 455, 56, 54, 195], [10, 550, 44, 41, 143]],
];

export const exampleTechnologies = [...new Set(cases.map(([, technology]) => technology))];

export function gameExamples(lookup) {
  return cases.map(([nations, technology, names, insight], index) => {
    const variants = names.map(name => name.startsWith('surface-to-air-') || name.startsWith('anti-tank-') ? name : `air-to-air-${name}`);
    const labels = variants.map(id => lookup.get(id)?.name ?? id);
    const ground = index >= 8;
    const conditions = {
      launchAltitudeM: ground ? 0 : 120,
      launchSpeedMps: ground ? 0 : 35,
      targetAltitudeM: index === 9 ? 0 : 160,
      targetSpeedMps: 25,
      separationM: 560,
    };
    return {
      name: `${nations} · ${technology}`,
      variants: labels.join(' / '),
      technology,
      insight,
      conditions,
      traces: variants.map((variant, slot) => ({
        variant,
        samples: shapes[(index + slot) % shapes.length].map(([timeS, distanceM, altitudeOffset, speedMps, targetRangeM], sampleIndex) => ({
          timeS, distanceM, altitudeM: conditions.launchAltitudeM + altitudeOffset,
          speedMps: timeS === 0 ? conditions.launchSpeedMps : speedMps,
          ...(index === 8 && slot === 1 && sampleIndex === 2 ? {} : { targetRangeM }),
        })),
      })),
    };
  });
}
