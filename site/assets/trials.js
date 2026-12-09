export const variables = {
  speed: { label: 'Launch speed', values: ['Low', 'Medium', 'High', 'Stationary'] },
  altitude: { label: 'Launch altitude', values: ['Low', 'Medium', 'High', 'Surface'] },
  angle: { label: 'Launch angle', values: ['Forward', 'Oblique', 'Crossing'] },
  distance: { label: 'Target distance', values: ['Near', 'Medium', 'Far'] },
  countermeasures: { label: 'Countermeasures', values: ['None', 'Deployed'] },
};

export function validateTrials(document, allowedMissiles) {
  if (document?.schema !== 1 || !Array.isArray(document.trials)) {
    throw new Error('Use a JSON document with schema 1 and a trials array.');
  }

  return document.trials.map((trial, index) => {
    const fail = field => { throw new Error(`Trial ${index + 1} has an invalid ${field}.`); };
    if (!trial || typeof trial !== 'object') fail('record');
    if (!allowedMissiles.has(trial.missile)) fail('missile ID');
    const record = { missile: trial.missile };
    for (const field of ['patch', 'mode', 'platform', 'target']) {
      if (typeof trial[field] !== 'string' || !trial[field].trim() || trial[field].length > 120) fail(field);
      record[field] = trial[field].trim();
    }
    if (!/^\d+\.\d+\.\d+\.\d+$/.test(record.patch)) fail('patch version');
    for (const [field, { values }] of Object.entries(variables)) {
      if (!values.includes(trial[field])) fail(field);
      record[field] = trial[field];
    }
    if (typeof trial.hit !== 'boolean') fail('hit outcome');
    return { ...record, hit: trial.hit };
  });
}

export function contextKey(trial) {
  return JSON.stringify([trial.patch, trial.mode, trial.platform, trial.target]);
}

/** A two-sided 95% Wilson score interval for a binomial proportion. */
export function wilson(hits, total) {
  if (!Number.isInteger(hits) || !Number.isInteger(total) || total < 1 || hits < 0 || hits > total) {
    return null;
  }
  const fraction = hits / total;
  const z = 1.959963984540054;
  const denominator = 1 + z ** 2 / total;
  const center = (fraction + z ** 2 / (2 * total)) / denominator;
  const margin = z * Math.sqrt(fraction * (1 - fraction) / total + z ** 2 / (4 * total ** 2)) / denominator;
  return { fraction, lower: hits === 0 ? 0 : center - margin, upper: hits === total ? 1 : center + margin };
}

/** Summarize game-only observations in distinct test contexts and scenario bands. */
export function summarize(trials) {
  const groups = new Map();
  for (const trial of trials) {
    const conditions = Object.fromEntries(Object.keys(variables).map(key => [key, trial[key]]));
    const key = JSON.stringify([trial.missile, contextKey(trial), conditions]);
    const group = groups.get(key) ?? { conditions, hits: 0, total: 0 };
    group.total += 1;
    group.hits += Number(trial.hit);
    groups.set(key, group);
  }
  return [...groups.values()].map(group => ({ ...group, ...wilson(group.hits, group.total) }))
    .sort((a, b) => b.lower - a.lower || b.total - a.total);
}

export function bestObserved(rows) {
  return rows.find(row => row.total >= 5);
}

export function sampleTrials(patch, ids) {
  const matrices = [
    [[3, 5, 6], [4, 7, 8], [5, 7, 7]],
    [[2, 4, 5], [4, 5, 7], [5, 7, 8]],
  ];
  return ids.flatMap((missile, index) => {
    const baseline = {
      missile, patch, mode: 'Example custom battle', platform: 'Illustrative fighter',
      target: 'Example AI setup', speed: 'Medium', altitude: 'Medium',
      angle: 'Forward', distance: 'Medium', countermeasures: 'None',
    };
    const attempts = (conditions, hits) => Array.from({ length: 10 }, (_, trial) => ({
      ...baseline, ...conditions, hit: trial < hits,
    }));
    const speedAltitude = matrices[index].flatMap((column, speedIndex) =>
      column.flatMap((hits, altitudeIndex) => attempts({
        speed: variables.speed.values[speedIndex], altitude: variables.altitude.values[altitudeIndex],
      }, hits)),
    );
    return [
      ...speedAltitude,
      ...attempts({ angle: 'Oblique' }, 5 + index),
      ...attempts({ angle: 'Crossing' }, 4 + index),
      ...attempts({ distance: 'Near' }, 7 + index),
      ...attempts({ distance: 'Far' }, 3 + index),
      ...attempts({ countermeasures: 'Deployed' }, 3 + index),
    ];
  });
}
