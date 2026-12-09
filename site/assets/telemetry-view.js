import { drawTelemetry, seriesColors } from './graphics.js';
import { conditionFields, readTelemetry, telemetryAt } from './telemetry.js';

const axesFor = {
  trajectory: [['distanceM', 'altitudeM'], 'Downrange (m) · Altitude (m)'],
  distance: [['timeS', 'distanceM'], 'Time (s) · Downrange (m)'],
  speed: [['timeS', 'speedMps'], 'Time (s) · Speed (m/s)'],
};

const demo = [{
  name: 'Illustrative replay',
  conditions: {
    launchAltitudeM: 120, launchSpeedMps: 35, targetAltitudeM: 160,
    targetSpeedMps: 25, separationM: 560,
  },
  traces: [
    { variant: 'Example A', samples: [
      { timeS: 0, distanceM: 0, altitudeM: 120, speedMps: 35, targetRangeM: 560 },
      { timeS: 2, distanceM: 90, altitudeM: 149, speedMps: 52, targetRangeM: 470 },
      { timeS: 4, distanceM: 200, altitudeM: 202, speedMps: 66, targetRangeM: 380 },
      { timeS: 6, distanceM: 340, altitudeM: 215, speedMps: 68, targetRangeM: 270 },
      { timeS: 8, distanceM: 461, altitudeM: 185, speedMps: 58, targetRangeM: 200 },
    ] },
    { variant: 'Example B', samples: [
      { timeS: 0, distanceM: 0, altitudeM: 120, speedMps: 35, targetRangeM: 560 },
      { timeS: 2, distanceM: 101, altitudeM: 133, speedMps: 58, targetRangeM: 460 },
      { timeS: 4, distanceM: 225, altitudeM: 152, speedMps: 65, targetRangeM: 355 },
      { timeS: 6, distanceM: 345, altitudeM: 162, speedMps: 57, targetRangeM: 260 },
      { timeS: 8, distanceM: 450, altitudeM: 163, speedMps: 50, targetRangeM: 200 },
      { timeS: 10, distanceM: 540, altitudeM: 162, speedMps: 43, targetRangeM: 135 },
    ] },
  ],
}];

const $ = id => document.getElementById(id);
const formatter = new Intl.NumberFormat('en', { maximumFractionDigits: 2 });
const measurement = (value, units) => value === undefined ? '—' : `${formatter.format(value)} ${units}`;

export function setupTelemetry(lookup, selected) {
  const panel = $('telemetry-panel');
  const controls = $('telemetry-setup');
  const chart = $('telemetry-chart');
  const playhead = $('telemetry-playhead');
  const status = $('telemetry-status');
  const switchDataset = $('telemetry-demo');
  let imported = [];
  let showingDemo = true;
  let traces = [];

  function renderPoint() {
    const time = playhead.valueAsNumber;
    const [axes, caption] = axesFor[$('telemetry-view').value];
    $('telemetry-axes').textContent = caption;
    $('telemetry-time').textContent = measurement(time, 's');
    const readout = $('telemetry-readout');
    readout.replaceChildren();
    for (const trace of traces) {
      const current = telemetryAt(trace.samples, time);
      const row = readout.insertRow();
      const name = row.insertCell();
      name.textContent = lookup.get(trace.variant)?.name ?? trace.variant;
      name.style.color = trace.color;
      for (const [field, units] of [
        ['distanceM', 'm'], ['altitudeM', 'm'], ['speedMps', 'm/s'], ['targetRangeM', 'm'],
      ]) row.insertCell().textContent = measurement(current?.[field], units);
    }
    drawTelemetry(chart, traces, axes, time, telemetryAt);
  }

  function renderScenario() {
    const scenario = (showingDemo ? demo : imported)[Number(controls.value)];
    const list = $('telemetry-conditions');
    list.replaceChildren();
    for (const [key, label, units] of conditionFields) {
      const term = document.createElement('dt');
      const value = document.createElement('dd');
      term.textContent = label;
      value.textContent = measurement(scenario.conditions[key], units);
      list.append(term, value);
    }
    traces = scenario.traces.filter(trace => showingDemo || selected.has(trace.variant))
      .map((trace, index) => ({ ...trace, color: [...seriesColors, '#f2c079'][index] }));
    status.textContent = showingDemo
      ? 'Illustrative curves · Explore the plots and scrubber with two fictional traces.'
      : traces.length ? `Recorded game telemetry · ${traces.length} selected ${traces.length === 1 ? 'trace' : 'traces'} in this replay.`
        : 'No selected variants in this replay. Choose variants in the library that appear in the imported file.';
    playhead.min = traces.length ? Math.min(...traces.map(trace => trace.samples[0].timeS)) : 0;
    playhead.max = Math.max(0, ...traces.map(trace => trace.samples.at(-1).timeS));
    playhead.value = playhead.min;
    playhead.disabled = !traces.length;
    renderPoint();
  }

  function renderDataset() {
    const scenarios = showingDemo ? demo : imported;
    const previous = controls.value;
    controls.replaceChildren(...scenarios.map((scenario, index) => new Option(scenario.name, index)));
    if (previous && scenarios[Number(previous)]) controls.value = previous;
    switchDataset.textContent = showingDemo && imported.length ? 'Show imported traces' : 'Show demo';
    switchDataset.disabled = showingDemo && !imported.length;
    renderScenario();
  }

  function selectView(showingFlight) {
    panel.hidden = !showingFlight;
    $('compare-content').hidden = showingFlight;
    $('compare-flight').setAttribute('aria-pressed', showingFlight);
    $('compare-outcomes').setAttribute('aria-pressed', !showingFlight);
    if (showingFlight) renderDataset();
  }

  $('compare-flight').addEventListener('click', () => selectView(true));
  $('compare-outcomes').addEventListener('click', () => selectView(false));
  controls.addEventListener('change', renderScenario);
  $('telemetry-view').addEventListener('change', renderPoint);
  playhead.addEventListener('input', renderPoint);
  switchDataset.addEventListener('click', () => {
    showingDemo = !showingDemo;
    renderDataset();
  });
  $('telemetry-file').addEventListener('change', async event => {
    const input = event.target;
    const file = input.files[0];
    if (!file) return;
    try {
      if (file.size > 5_000_000) throw new Error('Choose a JSON file smaller than 5 MB.');
      imported = readTelemetry(JSON.parse(await file.text()), lookup);
      showingDemo = false;
      renderDataset();
    } catch (error) {
      status.textContent = `Import failed. ${error.message}`;
    } finally {
      input.value = '';
    }
  });
  new ResizeObserver(() => {
    if (!panel.hidden) renderPoint();
  }).observe(chart);
  return (showFlight = false) => {
    if (showFlight) selectView(true);
    else if (!panel.hidden) renderDataset();
  };
}
