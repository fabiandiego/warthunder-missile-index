export const conditionFields = [
  ['launchAltitudeM', 'Launcher altitude', 'm'],
  ['launchSpeedMps', 'Launcher speed', 'm/s'],
  ['targetAltitudeM', 'Target altitude', 'm'],
  ['targetSpeedMps', 'Target speed', 'm/s'],
  ['separationM', 'Initial separation', 'm'],
];

const sampleFields = ['timeS', 'distanceM', 'altitudeM', 'speedMps'];
const finite = value => typeof value === 'number' && Number.isFinite(value);
export const readingFields = [
  ['distanceM', 'm', 'downrange_m'],
  ['altitudeM', 'm', 'altitude_m'],
  ['speedMps', 'm/s', 'speed_mps'],
  ['targetRangeM', 'm', 'target_range_m'],
];

/** Validate replay traces in SI units. Distance is horizontal downrange from launch, and altitude uses the game's display datum. */
export function readTelemetry(data, knownVariants) {
  if (data?.version !== 1 || !Array.isArray(data.scenarios) || !data.scenarios.length) {
    throw new Error('Expected a version 1 file with at least one scenario.');
  }
  return data.scenarios.map((scenario, index) => {
    const fail = message => { throw new Error(`Scenario ${index + 1}. ${message}`); };
    if (typeof scenario?.name !== 'string' || !scenario.name.trim() || scenario.name.length > 100) {
      fail('Use a name between 1 and 100 characters.');
    }
    const conditions = {};
    for (const [field, label] of conditionFields) {
      const value = scenario.conditions?.[field];
      if (!finite(value) || (!field.includes('Altitude') && value < 0)) fail(`${label} is invalid.`);
      conditions[field] = value;
    }
    if (!Array.isArray(scenario.traces) || !scenario.traces.length) fail('Add at least one variant trace.');
    const seen = new Set();
    const traces = scenario.traces.map(trace => {
      if (!knownVariants.has(trace?.variant) || seen.has(trace.variant)) {
        fail('Use a distinct catalog ID for each variant trace.');
      }
      seen.add(trace.variant);
      if (!Array.isArray(trace.samples) || trace.samples.length < 2) {
        fail('Each trace needs at least two samples.');
      }
      let previousTime = -1;
      const samples = trace.samples.map(sample => {
        if (sampleFields.some(field => !finite(sample?.[field])) ||
            sample.timeS < 0 || sample.timeS <= previousTime || sample.distanceM < 0 || sample.speedMps < 0) {
          fail('Use finite SI values and strictly increasing, non-negative times.');
        }
        previousTime = sample.timeS;
        const point = Object.fromEntries(sampleFields.map(field => [field, sample[field]]));
        if (sample.targetRangeM !== undefined) {
          if (!finite(sample.targetRangeM) || sample.targetRangeM < 0) fail('Target range must be non-negative.');
          point.targetRangeM = sample.targetRangeM;
        }
        return point;
      });
      return { variant: trace.variant, samples };
    });
    return { name: scenario.name.trim(), conditions, traces };
  });
}

/** Read the replay at a time in seconds, interpolating only between recorded samples. All outputs use SI units. */
export function telemetryAt(samples, timeS) {
  if (!Number.isFinite(timeS) || timeS < samples[0].timeS || timeS > samples.at(-1).timeS) return null;
  let left = 0;
  let right = samples.length - 1;
  while (left < right) {
    const middle = Math.floor((left + right) / 2);
    if (samples[middle].timeS < timeS) left = middle + 1;
    else right = middle;
  }
  const after = samples[left];
  if (after.timeS === timeS) return after;
  const before = samples[left - 1];
  const fraction = (timeS - before.timeS) / (after.timeS - before.timeS);
  const point = { timeS };
  for (const [field] of readingFields) {
    if (finite(before[field]) && finite(after[field])) {
      point[field] = before[field] * (1 - fraction) + after[field] * fraction;
    }
  }
  return point;
}

/** Find the interval in seconds where every visible trace has replay coverage. */
export function sharedReplayWindow(traces) {
  if (traces.length < 2) return null;
  const start = Math.max(...traces.map(trace => trace.samples[0].timeS));
  const end = Math.min(...traces.map(trace => trace.samples.at(-1).timeS));
  return start <= end ? { start, end } : null;
}

/** Keep SI replay samples within a time window in seconds, interpolating its recorded boundaries. */
export function samplesInWindow(samples, { start, end }) {
  const first = telemetryAt(samples, start);
  const last = telemetryAt(samples, end);
  if (!first || !last) return [];
  if (start === end) return [first];
  return [first, ...samples.filter(point => point.timeS > start && point.timeS < end), last];
}

/** Subtract a reference game trace at each shared sample time, in SI units. */
export function replayDifferenceSamples(trace, reference) {
  const shared = sharedReplayWindow([trace, reference]);
  if (!shared) return [];
  const times = new Set([shared.start, shared.end]);
  for (const { samples } of [trace, reference]) {
    for (const { timeS } of samples) {
      if (timeS > shared.start && timeS < shared.end) times.add(timeS);
    }
  }
  return [...times].sort((a, b) => a - b).map(timeS => {
    const current = telemetryAt(trace.samples, timeS);
    const baseline = telemetryAt(reference.samples, timeS);
    const point = { timeS };
    for (const [field] of readingFields) {
      const difference = readingChange(current[field], baseline[field]);
      if (difference !== undefined) point[field] = difference;
    }
    return point;
  });
}

/** Subtract two replay readings in the same SI units, preserving gaps in either reading. */
export function readingChange(value, reference) {
  if (!finite(value) || !finite(reference)) return undefined;
  const difference = value - reference;
  return finite(difference) ? difference : undefined;
}

function csvCell(value) {
  if (value == null) return '';
  if (typeof value !== 'string') return String(value);
  // Keep imported names literal when the CSV is opened in a spreadsheet.
  const literal = /^\s*[=+\-@]/u.test(value) ? `'${value}` : value;
  return `"${literal.replaceAll('"', '""')}"`;
}

/** Export visible replay measurements in SI units, with differences to either reference. */
export function telemetryReadoutCsv({ scenario, source, traces, timeS, referenceTimeS, comparisonTrace }) {
  const rows = [[
    'source', 'scenario', 'variant_id', 'variant_name', 'cursor_s', 'reference_s',
    ...readingFields.flatMap(([, , header]) => [header, `reference_${header}`, `change_${header}`]),
  ]];
  const baseline = comparisonTrace ? telemetryAt(comparisonTrace.samples, timeS) : null;
  if (comparisonTrace) rows[0].push('comparison_trace_id', 'comparison_trace_name',
    ...readingFields.map(([, , header]) => `vs_trace_${header}`));
  for (const trace of traces) {
    const current = telemetryAt(trace.samples, timeS);
    const reference = telemetryAt(trace.samples, referenceTimeS);
    const row = [
      source, scenario, trace.variant, trace.name, timeS, referenceTimeS,
      ...readingFields.flatMap(([field]) => [current?.[field], reference?.[field], readingChange(current?.[field], reference?.[field])]),
    ];
    if (comparisonTrace) row.push(comparisonTrace.variant, comparisonTrace.name,
      ...readingFields.map(([field]) => trace.variant === comparisonTrace.variant ? undefined : readingChange(current?.[field], baseline?.[field])));
    rows.push(row);
  }
  return rows.map(row => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
