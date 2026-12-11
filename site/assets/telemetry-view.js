import { drawTelemetry, seriesColors } from './graphics.js';
import { conditionFields, readTelemetry, readingChange, readingFields, telemetryAt, telemetryReadoutCsv } from './telemetry.js';

const axesFor = {
  trajectory: [['distanceM', 'altitudeM'], 'Downrange (m) · Altitude (m)'],
  distance: [['timeS', 'distanceM'], 'Time (s) · Downrange (m)'],
  speed: [['timeS', 'speedMps'], 'Time (s) · Speed (m/s)'],
  range: [['timeS', 'targetRangeM'], 'Time (s) · Target range (m)'],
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
const signedFormatter = new Intl.NumberFormat('en', { maximumFractionDigits: 2, signDisplay: 'exceptZero' });
const measurement = (value, units) => value === undefined ? '—' : `${formatter.format(value)} ${units}`;

export function setupTelemetry(lookup, selected) {
  const panel = $('telemetry-panel');
  const controls = $('telemetry-setup');
  const chart = $('telemetry-chart');
  const playhead = $('telemetry-playhead');
  const status = $('telemetry-status');
  const switchDataset = $('telemetry-demo');
  const playButton = $('telemetry-play');
  const legend = $('telemetry-legend');
  const graphButtons = panel.querySelectorAll('[data-telemetry-view]');
  const referenceStatus = $('telemetry-reference');
  const clearReference = $('telemetry-clear-pin');
  const colors = [...seriesColors, '#f2c079'];
  const visible = new Set();
  let imported = [];
  let showingDemo = true;
  let traces = [];
  let selectedIds = '';
  let view = 'trajectory';
  let xToTime = null;
  let frame = 0;
  let referenceTimeS = null;

  $('telemetry-condition-details').open = window.matchMedia('(min-width: 760px)').matches;

  function pause() {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    playButton.textContent = 'Play';
  }

  function getVisibleTraces() {
    return traces.filter(trace => visible.has(trace.variant));
  }

  function setReferenceTime(time) {
    referenceTimeS = time;
    clearReference.hidden = time == null;
    referenceStatus.hidden = time == null;
    referenceStatus.textContent = time == null ? '' : `Reference at ${measurement(time, 's')}. Changes show the current reading minus the reference.`;
  }

  function renderPoint() {
    const time = playhead.valueAsNumber;
    const [axes, caption] = axesFor[view];
    const visibleTraces = getVisibleTraces();
    $('telemetry-axes').textContent = axes[0] === 'timeS' ? `${caption} · Click the plot to seek` : caption;
    $('telemetry-time').textContent = measurement(time, 's');
    playhead.setAttribute('aria-valuetext', measurement(time, 's'));
    const readout = $('telemetry-readout');
    readout.replaceChildren();
    for (const trace of visibleTraces) {
      const current = telemetryAt(trace.samples, time);
      const reference = telemetryAt(trace.samples, referenceTimeS);
      const row = readout.insertRow();
      const name = document.createElement('th');
      name.scope = 'row';
      name.textContent = trace.name;
      name.style.color = trace.color;
      row.append(name);
      for (const [field, units] of readingFields) {
        const cell = row.insertCell();
        cell.textContent = measurement(current?.[field], units);
        if (referenceTimeS != null) {
          const change = readingChange(current?.[field], reference?.[field]);
          const label = document.createElement('span');
          label.className = 'telemetry-change';
          label.textContent = change === undefined ? 'Change —' : `Change ${signedFormatter.format(change)} ${units}`;
          cell.append(label);
        }
      }
    }
    const empty = $('telemetry-empty');
    const hasData = visibleTraces.some(trace => trace.samples.some(point => Number.isFinite(point[axes[1]])));
    empty.hidden = hasData;
    chart.hidden = !hasData;
    chart.classList.toggle('can-seek', hasData && axes[0] === 'timeS');
    if (!hasData) {
      empty.textContent = 'The visible traces have no recorded target-range samples.';
      xToTime = null;
      return;
    }
    xToTime = drawTelemetry(chart, visibleTraces, axes, time, telemetryAt, Number(playhead.max), referenceTimeS);
  }

  function updateLegend() {
    for (const button of legend.querySelectorAll('button')) {
      const active = visible.has(button.dataset.variant);
      button.setAttribute('aria-pressed', active);
      button.setAttribute('aria-disabled', active && visible.size === 1);
    }
  }

  function makeLegend() {
    legend.replaceChildren();
    for (const trace of traces) {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.variant = trace.variant;
      button.style.setProperty('--trace-color', trace.color);
      button.textContent = trace.name;
      button.addEventListener('click', () => {
        if (button.getAttribute('aria-disabled') === 'true') return;
        if (visible.has(trace.variant)) visible.delete(trace.variant);
        else visible.add(trace.variant);
        updateLegend();
        renderPoint();
      });
      legend.append(button);
    }
    updateLegend();
  }

  function renderScenario() {
    pause();
    setReferenceTime(null);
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
    const matching = scenario.traces.filter(trace => selected.has(trace.variant));
    const included = showingDemo || !matching.length ? scenario.traces.slice(0, 3) : matching;
    traces = included.map((trace, index) => ({
      ...trace, color: colors[index], name: lookup.get(trace.variant)?.name ?? trace.variant,
    }));
    visible.clear();
    for (const trace of traces) visible.add(trace.variant);
    makeLegend();
    const traceCount = `${traces.length} of ${scenario.traces.length} ${scenario.traces.length === 1 ? 'trace' : 'traces'}`;
    status.textContent = showingDemo
      ? 'Illustrative game demo · Synthetic traces'
      : `Recorded game telemetry · Showing ${traceCount}`;
    playhead.min = Math.min(...traces.map(trace => trace.samples[0].timeS));
    playhead.max = Math.max(...traces.map(trace => trace.samples.at(-1).timeS));
    playhead.value = playhead.min;
    renderPoint();
  }

  function renderDataset() {
    const scenarios = showingDemo ? demo : imported;
    controls.replaceChildren(...scenarios.map((scenario, index) => new Option(scenario.name, index)));
    switchDataset.textContent = showingDemo ? 'Show imported traces' : 'Show demo';
    switchDataset.hidden = !imported.length;
    renderScenario();
  }

  function play() {
    if (frame) {
      pause();
      return;
    }
    const end = Number(playhead.max);
    if (playhead.valueAsNumber >= end) playhead.value = playhead.min;
    const initial = playhead.valueAsNumber;
    let start;
    let last = -Infinity;
    playButton.textContent = 'Pause';
    function advance(now) {
      start ??= now;
      const next = Math.min(end, initial + (now - start) / 1000);
      if (now - last >= 64 || next === end) {
        playhead.value = next;
        renderPoint();
        last = now;
      }
      if (next === end) pause();
      else frame = requestAnimationFrame(advance);
    }
    frame = requestAnimationFrame(advance);
  }

  graphButtons.forEach(button => button.addEventListener('click', () => {
    view = button.dataset.telemetryView;
    for (const control of graphButtons) control.setAttribute('aria-pressed', control === button);
    renderPoint();
  }));
  controls.addEventListener('change', renderScenario);
  playButton.addEventListener('click', play);
  $('telemetry-pin').addEventListener('click', () => {
    pause();
    setReferenceTime(playhead.valueAsNumber);
    renderPoint();
  });
  clearReference.addEventListener('click', () => {
    $('telemetry-pin').focus();
    setReferenceTime(null);
    renderPoint();
  });
  $('telemetry-export').addEventListener('click', () => {
    pause();
    const csv = telemetryReadoutCsv({
      scenario: controls.selectedOptions[0].textContent,
      source: showingDemo ? 'illustrative_game_demo' : 'imported_game_replay',
      traces: getVisibleTraces(),
      timeS: playhead.valueAsNumber,
      referenceTimeS,
    });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    link.download = 'war-thunder-flight-readings.csv';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  });
  playhead.addEventListener('input', () => {
    pause();
    renderPoint();
  });
  chart.addEventListener('click', event => {
    if (!xToTime) return;
    pause();
    playhead.value = xToTime(event.clientX - chart.getBoundingClientRect().left);
    renderPoint();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pause();
  });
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
    if (!panel.hidden && traces.length) renderPoint();
  }).observe(chart);
  return active => {
    if (!active) {
      pause();
      return;
    }
    const selection = [...selected].join(',');
    if (!traces.length || (!showingDemo && selectedIds !== selection)) renderDataset();
    else renderPoint();
    selectedIds = selection;
  };
}
