import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { bestBands, bestObserved, contextKey, hudSpeedSummary, matchedConditions, sampleTrials, summarize, validateTrials, wilson } from '../site/assets/trials.js';

const catalog = JSON.parse(await readFile(new URL('../site/data/catalog.json', import.meta.url)));
const template = JSON.parse(await readFile(new URL('../site/data/trial-template.json', import.meta.url)));
const known = new Set(catalog.missiles.map(missile => missile.id));
const example = template.trials[0];

test('catalog has unique IDs and named variants across all listed roles', () => {
  assert.match(catalog.patch, /^\d+\.\d+\.\d+\.\d+$/);
  assert.match(catalog.commit, /^[a-f0-9]{40}$/);
  assert.equal(known.size, catalog.missiles.length);
  assert.equal(new Set(catalog.missiles.map(item => item.role)).size, catalog.roles.length);
  assert.ok(catalog.missiles.length > 150);
  for (const role of catalog.roles) {
    assert.ok(catalog.missiles.filter(item => item.role === role).length >= 2);
  }
  assert.ok(known.has('surface-to-air-aster-30'));
  assert.ok(known.has('air-to-air-r-98mr'));
});

test('accepts the downloadable template and rejects invalid import records', () => {
  assert.deepEqual(validateTrials(template, known), template.trials);
  assert.deepEqual(validateTrials({ schema: 1, trials: [] }, known), []);
  for (const [field, value] of [['hit', 'true'], ['missile', 'invented'], ['patch', 'December'], ['altitude', 5000], ['target', ' ']]) {
    assert.throws(() => validateTrials({ schema: 1, trials: [{ ...example, [field]: value }] }, known));
  }
  assert.throws(() => validateTrials({ schema: 1, trials: [null] }, known));
});

test('95 percent intervals cover all-miss, all-hit and mixed trials', () => {
  assert.equal(wilson(0, 0), null);
  assert.equal(wilson(2, 1), null);
  assert.equal(wilson(.5, 1), null);
  const none = wilson(0, 5);
  const every = wilson(5, 5);
  const mixed = wilson(5, 10);
  assert.equal(none.lower, 0);
  assert.equal(every.upper, 1);
  assert.ok(Math.abs(none.upper + every.lower - 1) < 1e-12);
  assert.ok(Math.abs(mixed.lower - 0.23659309) < 1e-7);
  assert.ok(Math.abs(mixed.upper - 0.76340691) < 1e-7);
});

test('groups by every test condition and excludes low sample sizes', () => {
  const high = { ...example, speed: 'High' };
  const miss = { ...example, hit: false };
  assert.deepEqual(summarize([]), []);
  assert.equal(bestObserved(summarize([high])), undefined);
  const rows = summarize([high, ...Array(4).fill(example), miss]);
  assert.equal(rows.length, 2);
  assert.equal(bestObserved(rows).hits, 4);
  assert.equal(bestObserved(rows).total, 5);
  for (const [field, value] of [['patch', '1.2.3.4'], ['mode', 'AB'], ['platform', 'Other'], ['target', 'Moved']]) {
    const different = { ...example, [field]: value };
    assert.notEqual(contextKey(example), contextKey(different));
    assert.equal(summarize([example, different]).length, 2);
  }
});

test('sample observations are reproducible and ready for the catalog patch', () => {
  const sample = sampleTrials(catalog.patch, ['air-to-air-aim-9m', 'air-to-air-r-98mr']);
  assert.ok(sample.length > 100);
  assert.equal(new Set(sample.map(contextKey)).size, 1);
  assert.equal(validateTrials({ schema: 1, trials: sample }, known).length, sample.length);
});

test('matches speed bands only within identical controls and requires two eligible bands', () => {
  const attempts = (speed, altitude, hits, total) => Array.from({ length: total }, (_, index) => ({
    ...example, speed, altitude, hit: index < hits,
  }));
  const rows = summarize([
    ...attempts('Low', 'Low', 6, 10), ...attempts('Medium', 'Low', 8, 10),
    ...attempts('High', 'Low', 4, 4), ...attempts('High', 'High', 10, 10),
  ]);
  const [matched, unmatched] = matchedConditions(rows, 'speed');
  assert.equal(matched.eligible, 2);
  assert.deepEqual(bestBands(matched).map(row => row.conditions.speed), ['Medium']);
  assert.deepEqual(bestBands(unmatched), []);
  const ties = summarize([...attempts('Low', 'Low', 0, 5), ...attempts('High', 'Low', 0, 5)]);
  assert.equal(bestBands(matchedConditions(ties, 'speed')[0]).length, 2);
  assert.deepEqual(bestBands(undefined), []);
});

test('retains old logs and validates optional HUD readings and outcome detail', () => {
  const { sensorMode, outcome, ...legacy } = example;
  assert.deepEqual(validateTrials({ schema: 1, trials: [legacy] }, known), [legacy]);
  assert.notEqual(contextKey(example), contextKey(legacy));
  const observations = [
    { ...example, hudIasKmh: 360 },
    { ...example, hudIasKmh: 720, hit: false, outcome: 'Lost track' },
    legacy,
  ];
  const valid = validateTrials({ schema: 1, trials: observations }, known);
  const readings = summarize(valid).find(row => row.total === 2).hudSpeedsMps;
  assert.deepEqual(hudSpeedSummary(readings), { count: 2, median: 150, low: 100, high: 200 });
  assert.deepEqual(hudSpeedSummary([0]), { count: 1, median: 0, low: 0, high: 0 });
  assert.equal(hudSpeedSummary([]), null);
  for (const bad of [{ hudIasKmh: -1 }, { hudIasKmh: '360' }, { hudIasKmh: Infinity }, { outcome: 'No lock' }]) {
    assert.throws(() => validateTrials({ schema: 1, trials: [{ ...example, ...bad }] }, known));
  }
});

test('compares identical scenarios conservatively across the whole selection', async () => {
  const { comparisonResult } = await import('../site/assets/trials.js');
  const row = (hits, total) => ({ total, ...wilson(hits, total) });
  const result = (...rows) => comparisonResult(rows.map((_, i) => i), new Map(rows.entries()));
  assert.equal(result(row(4, 5)).state, 'single');
  assert.equal(result(row(10, 10), undefined).state, 'missing');
  assert.equal(result(row(10, 10), row(2, 4)).state, 'missing');
  assert.deepEqual(result(row(50, 50), row(0, 50)), { state: 'leading', leaders: [0] });
  assert.equal(result(row(4, 5), row(3, 5)).state, 'uncertain');
  assert.equal(result(row(4, 5), row(8, 10), row(1, 5)).state, 'tied');
});

test('reads shared replay conditions and interpolates recorded SI measurements', async () => {
  const { readTelemetry, telemetryAt } = await import('../site/assets/telemetry.js');
  const raw = {
    version: 1,
    scenarios: [{
      name: 'Test replay',
      conditions: {
        launchAltitudeM: -10, launchSpeedMps: 0, targetAltitudeM: 0,
        targetSpeedMps: 0, separationM: 50,
      },
      traces: [{
        variant: 'test',
        samples: [
          { timeS: 0, distanceM: 0, altitudeM: -10, speedMps: 0, targetRangeM: 50 },
          { timeS: 2, distanceM: 20, altitudeM: 10, speedMps: 20 },
        ],
      }],
    }],
  };
  const ids = new Set(['test']);
  const [scenario] = readTelemetry(raw, ids);
  const points = scenario.traces[0].samples;
  assert.equal(scenario.conditions.launchAltitudeM, -10);
  assert.deepEqual(telemetryAt(points, 1), { timeS: 1, distanceM: 10, altitudeM: 0, speedMps: 10 });
  assert.equal(telemetryAt(points, 0).targetRangeM, 50);
  assert.equal(telemetryAt(points, -1), null);
  assert.equal(telemetryAt(points, 3), null);
  assert.throws(() => readTelemetry(raw, new Set()), /catalog ID/);
  const duplicate = structuredClone(raw);
  duplicate.scenarios[0].traces.push(duplicate.scenarios[0].traces[0]);
  assert.throws(() => readTelemetry(duplicate, ids), /distinct catalog ID/);
  raw.scenarios[0].traces[0].samples[1].timeS = 0;
  assert.throws(() => readTelemetry(raw, ids), /strictly increasing/);
});

test('exports a replay snapshot with signed changes and blank missing values', async () => {
  const { readingChange, telemetryReadoutCsv } = await import('../site/assets/telemetry.js');
  const traces = [{
    variant: 'test',
    name: 'Example "A"',
    samples: [
      { timeS: 0, distanceM: 0, altitudeM: 10, speedMps: 25, targetRangeM: 100 },
      { timeS: 2, distanceM: 20, altitudeM: 10, speedMps: 18 },
    ],
  }];
  assert.equal(readingChange(0, 0), 0);
  assert.equal(readingChange(18, 25), -7);
  assert.equal(readingChange(undefined, 100), undefined);
  const options = { scenario: '=demo, one', source: 'illustrative_game_demo', traces, timeS: 2, referenceTimeS: 0 };
  const [header, row] = telemetryReadoutCsv(options).split('\r\n');
  assert.ok(header.includes('"downrange_m","reference_downrange_m","change_downrange_m"'));
  assert.equal(row, `"illustrative_game_demo","'=demo, one","test","Example ""A""",2,0,20,0,20,10,10,0,18,25,-7,,100,`);
  const later = telemetryReadoutCsv({ ...options, timeS: 3, referenceTimeS: null }).split('\r\n')[1];
  assert.ok(later.endsWith(',3,,,,,,,,,,,,,'));
});

test('ships ten fictional game comparisons with catalog variants and documented guidance categories', async () => {
  const { exampleTechnologies, gameExamples } = await import('../site/assets/examples.js');
  const { readTelemetry } = await import('../site/assets/telemetry.js');
  const catalog = JSON.parse(await readFile(new URL('../site/data/catalog.json', import.meta.url), 'utf8'));
  const lookup = new Map(catalog.missiles.map(missile => [missile.id, missile]));
  const cases = gameExamples(lookup);
  assert.equal(cases.length, 10);
  assert.equal(new Set(cases.map(item => item.name)).size, 10);
  assert.equal(exampleTechnologies.length, 4);
  assert.equal(readTelemetry({version: 1, scenarios: cases}, lookup).length, cases.length);
  for (const example of cases) {
    const variants = example.traces.map(trace => lookup.get(trace.variant));
    assert.equal(new Set(variants.map(item => item.family)).size, 2);
    const guidance = new Set(variants.map(item => item.guidance));
    if (example.technology === 'Mixed guidance') assert.equal(guidance.size, 2);
    else assert.deepEqual([...guidance], [example.technology]);
    assert.ok(example.insight);
  }
});

test('aligns replay traces on common time without filling missing measurements', async () => {
  const { samplesInWindow, sharedReplayWindow } = await import('../site/assets/telemetry.js');
  const point = (timeS, range) => ({ timeS, distanceM: timeS * 5, altitudeM: 0, speedMps: 5, targetRangeM: range });
  const first = { samples: [point(0, 40), point(2), point(4, 20), point(8, 0)] };
  const partial = { samples: [point(3, 25), point(6, 12)] };
  const window = sharedReplayWindow([first, partial]);
  assert.deepEqual(window, { start: 3, end: 6 });
  const samples = samplesInWindow(first.samples, window);
  assert.deepEqual(samples.map(point => point.timeS), [3, 4, 6]);
  assert.equal(samples[0].targetRangeM, undefined);
  assert.equal(samples.at(-1).targetRangeM, 10);
  assert.deepEqual(samplesInWindow(first.samples, { start: 4, end: 4 }), [first.samples[2]]);
  assert.deepEqual(sharedReplayWindow([first, { samples: [point(8), point(10)] }]), { start: 8, end: 8 });
  assert.equal(sharedReplayWindow([first, { samples: [point(9), point(10)] }]), null);
  assert.equal(sharedReplayWindow([first]), null);
});

test('exports same-time differences only when a comparison trace is selected', async () => {
  const { telemetryReadoutCsv } = await import('../site/assets/telemetry.js');
  const baseline = { variant: 'a', name: 'A', samples: [
    { timeS: 0, distanceM: 0, altitudeM: 100, speedMps: 10 },
    { timeS: 2, distanceM: 40, altitudeM: 100, speedMps: 20 },
  ] };
  const comparison = { variant: 'b', name: 'B', samples: [
    { timeS: 0, distanceM: 0, altitudeM: 110, speedMps: 10, targetRangeM: 50 },
    { timeS: 2, distanceM: 20, altitudeM: 115, speedMps: 20, targetRangeM: 35 },
  ] };
  const data = { source: 'imported_game_replay', scenario: 'Shared', traces: [baseline, comparison], timeS: 2 };
  assert.ok(!telemetryReadoutCsv(data).includes('comparison_trace_id'));
  const [header, a, b] = telemetryReadoutCsv({ ...data, comparisonTrace: baseline }).split('\r\n');
  assert.match(header, /"comparison_trace_id","comparison_trace_name","vs_trace_downrange_m"/);
  assert.ok(a.endsWith('"a","A",,,,'));
  assert.ok(b.endsWith('"a","A",-20,15,0,'));
  const late = telemetryReadoutCsv({ ...data, timeS: 3, comparisonTrace: baseline }).split('\r\n')[2];
  assert.ok(late.endsWith('"a","A",,,,'));
});

test('difference curves use irregular replay timestamps and preserve signs and gaps', async () => {
  const { replayDifferenceSamples, telemetryAt } = await import('../site/assets/telemetry.js');
  const reference = { samples: [
    { timeS: 0, speedMps: 10, targetRangeM: 50 },
    { timeS: 4, speedMps: 30 },
  ] };
  const tracked = { samples: [
    { timeS: 1, speedMps: 20, targetRangeM: 45 },
    { timeS: 3, speedMps: 20, targetRangeM: 35 },
    { timeS: 5, speedMps: 15, targetRangeM: 25 },
  ] };
  const differences = replayDifferenceSamples(tracked, reference);
  assert.deepEqual(differences, [
    { timeS: 1, speedMps: 5 },
    { timeS: 3, speedMps: -5 },
    { timeS: 4, speedMps: -12.5 },
  ]);
  assert.equal(telemetryAt(differences, 2).speedMps, 0);
  assert.equal(telemetryAt(differences, 4.5), null);
  const disjoint = { samples: [{ timeS: 6, speedMps: 10 }, { timeS: 7, speedMps: 15 }] };
  assert.deepEqual(replayDifferenceSamples(disjoint, reference), []);
});
