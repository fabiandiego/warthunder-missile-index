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
const replayKey = 'missile-index-replay-v1';
const replaySelectionKey = 'missile-index-replay-selection-v1';
const traceLimit = 3;

export function setupTelemetry(lookup, selected) {
  const panel = $('telemetry-panel');
  const controls = $('telemetry-setup');
  const chart = $('telemetry-chart');
  const playhead = $('telemetry-playhead');
  const status = $('telemetry-status');
  const switchDataset = $('telemetry-demo');
  const forgetReplay = $('telemetry-forget');
  const tracePicker = $('telemetry-trace-picker');
  const traceOptions = $('telemetry-trace-options');
  const playButton = $('telemetry-play');
  const legend = $('telemetry-legend');
  const graphButtons = panel.querySelectorAll('[data-telemetry-view]');
  const referenceStatus = $('telemetry-reference');
  const clearReference = $('telemetry-clear-pin');
  const colors = [...seriesColors, '#f2c079'];
  const visible = new Set();
  const scenarioSelections = new Map();
  let imported = [];
  let savedReplayId = null;
  let importedScenario = 0;
  let storageNotice = '';
  let showingDemo = true;
  let traces = [];
  let selectedIds = '';
  let view = 'trajectory';
  let xToTime = null;
  let frame = 0;
  let referenceTimeS = null;

  $('telemetry-condition-details').open = window.matchMedia('(min-width: 760px)').matches;

  try {
    const saved = JSON.parse(localStorage.getItem(replayKey));
    if (saved && typeof saved.id === 'string') {
      imported = readTelemetry(saved.replay, lookup);
      savedReplayId = saved.id;
      showingDemo = false;
    }
  } catch {
    storageNotice = 'The saved replay could not be opened. Import a valid replay JSON file to replace it.';
  }
  if (savedReplayId) {
    try {
      const saved = JSON.parse(localStorage.getItem(replaySelectionKey));
      if (saved?.id === savedReplayId && Number.isInteger(saved.scenario) && imported[saved.scenario] && Array.isArray(saved.traces)) {
        importedScenario = saved.scenario;
        scenarioSelections.set(importedScenario, new Set(saved.traces));
      }
    } catch { /* The replay remains usable with its default selection. */ }
  }

  function rememberSelection() {
    if (!savedReplayId || showingDemo) return;
    try {
      const traces = [...scenarioSelections.get(importedScenario)];
      localStorage.setItem(replaySelectionKey, JSON.stringify({ id: savedReplayId, scenario: importedScenario, traces }));
    } catch {
      storageNotice = 'The replay is saved. The current trace selection could not be saved.';
    }
  }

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

  function renderTraces(scenario, included, reset) {
    pause();
    const previousPosition = playhead.valueAsNumber;
    const previousIds = new Set(traces.map(trace => trace.variant));
    traces = included.map((trace, index) => ({
      ...trace, color: colors[index], name: lookup.get(trace.variant)?.name ?? trace.variant,
    }));
    const active = traces.filter(trace => reset || visible.has(trace.variant) || !previousIds.has(trace.variant));
    visible.clear();
    for (const trace of active.length ? active : traces.slice(0, 1)) visible.add(trace.variant);
    makeLegend();
    const traceCount = `${traces.length} of ${scenario.traces.length} ${scenario.traces.length === 1 ? 'trace' : 'traces'}`;
    const source = showingDemo ? 'Illustrative game demo · Synthetic traces' : `Recorded game telemetry · Showing ${traceCount}`;
    const storage = storageNotice || (savedReplayId && !showingDemo ? 'Replay saved in this browser.' : '');
    status.textContent = [source, storage].filter(Boolean).join(' · ');
    const start = Math.min(...traces.map(trace => trace.samples[0].timeS));
    const end = Math.max(...traces.map(trace => trace.samples.at(-1).timeS));
    playhead.min = start;
    playhead.max = end;
    playhead.value = reset ? start : Math.min(end, Math.max(start, previousPosition));
    if (reset || (referenceTimeS != null && (referenceTimeS < start || referenceTimeS > end))) setReferenceTime(null);
    renderPoint();
  }

  function renderTracePicker(scenario, choices) {
    tracePicker.hidden = showingDemo || scenario.traces.length < 2;
    traceOptions.replaceChildren();
    if (tracePicker.hidden) return;
    const updateControls = () => {
      $('telemetry-trace-count').textContent = `${choices.size} of ${scenario.traces.length}`;
      for (const checkbox of traceOptions.querySelectorAll('input')) {
        checkbox.disabled = checkbox.checked ? choices.size === 1 : choices.size >= traceLimit;
      }
    };
    for (const trace of scenario.traces) {
      const label = document.createElement('label');
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.checked = choices.has(trace.variant);
      checkbox.addEventListener('change', () => {
        if (checkbox.checked) choices.add(trace.variant);
        else choices.delete(trace.variant);
        updateControls();
        rememberSelection();
        renderTraces(scenario, scenario.traces.filter(item => choices.has(item.variant)), false);
      });
      label.append(checkbox, lookup.get(trace.variant)?.name ?? trace.variant);
      traceOptions.append(label);
    }
    updateControls();
  }

  function renderScenario() {
    const scenario = (showingDemo ? demo : imported)[Number(controls.value)];
    if (!showingDemo) importedScenario = Number(controls.value);
    const list = $('telemetry-conditions');
    list.replaceChildren();
    for (const [key, label, units] of conditionFields) {
      const term = document.createElement('dt');
      const value = document.createElement('dd');
      term.textContent = label;
      value.textContent = measurement(scenario.conditions[key], units);
      list.append(term, value);
    }
    const preferred = scenarioSelections.get(importedScenario) ?? selected;
    const matching = showingDemo ? [] : scenario.traces.filter(trace => preferred.has(trace.variant));
    const included = (matching.length ? matching : scenario.traces).slice(0, traceLimit);
    const choices = new Set(included.map(trace => trace.variant));
    if (!showingDemo) scenarioSelections.set(importedScenario, choices);
    rememberSelection();
    renderTracePicker(scenario, choices);
    renderTraces(scenario, included, true);
  }

  function renderDataset() {
    const scenarios = showingDemo ? demo : imported;
    controls.replaceChildren(...scenarios.map((scenario, index) => new Option(scenario.name, index)));
    if (!showingDemo) controls.value = importedScenario;
    switchDataset.textContent = showingDemo ? 'Show imported traces' : 'Show demo';
    switchDataset.hidden = !imported.length;
    forgetReplay.textContent = savedReplayId ? 'Forget saved replay' : 'Discard session replay';
    forgetReplay.hidden = showingDemo || !imported.length;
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
  forgetReplay.addEventListener('click', () => {
    if (savedReplayId) {
      try {
        localStorage.removeItem(replaySelectionKey);
        localStorage.removeItem(replayKey);
      } catch {
        status.textContent = 'This browser could not remove the local replay. Check its storage access and try again.';
        return;
      }
    }
    imported = [];
    savedReplayId = null;
    importedScenario = 0;
    storageNotice = '';
    scenarioSelections.clear();
    showingDemo = true;
    $('telemetry-file').focus();
    renderDataset();
  });
  $('telemetry-file').addEventListener('change', async event => {
    const input = event.target;
    const file = input.files[0];
    if (!file) return;
    input.disabled = true;
    forgetReplay.disabled = true;
    try {
      if (file.size > 5_000_000) throw new Error('Choose a JSON file smaller than 5 MB.');
      imported = readTelemetry(JSON.parse(await file.text()), lookup);
      savedReplayId = null;
      importedScenario = 0;
      scenarioSelections.clear();
      storageNotice = '';
      try {
        const id = crypto.randomUUID();
        const replay = { version: 1, scenarios: imported };
        localStorage.setItem(replayKey, JSON.stringify({ id, replay }));
        savedReplayId = id;
      } catch {
        storageNotice = 'Replay available for this session. This browser could not save it.';
      }
      showingDemo = false;
      renderDataset();
    } catch (error) {
      status.textContent = `Import failed. ${error.message}`;
    } finally {
      input.value = '';
      input.disabled = false;
      forgetReplay.disabled = false;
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
    const catalogChanged = !showingDemo && selectedIds !== selection;
    if (catalogChanged) scenarioSelections.delete(importedScenario);
    if (!traces.length || catalogChanged) renderDataset();
    else renderPoint();
    selectedIds = selection;
  };
}
