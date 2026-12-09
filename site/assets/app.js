import { comparisonResult, bestBands, bestObserved, contextKey, hudSpeedSummary, matchedConditions, minimumTrials, outcomes, sampleTrials, summarize, validateTrials, variables } from './trials.js';
import { animateRadar, drawChart, drawSilhouette, seriesColors } from './graphics.js';
import { setupTelemetry } from './telemetry-view.js';

const $ = id => document.getElementById(id);
const pageSize = 10;
const storageKey = 'missile-index-trials-v1';
const number = new Intl.NumberFormat('en');
const percent = new Intl.NumberFormat('en', { style: 'percent', maximumFractionDigits: 1 });
const roleColors = ['#9cf0ac', '#a8b8fc', '#e3b18d', '#88c9d6', '#d2bcf0', '#efc77f'];
const preferred = ['air-to-air-aim-120c-7', 'air-to-air-r-77-1', 'air-to-air-aim-9m', 'air-to-air-mica-em'];
let catalog;
let lookup;
let sampleIds;
let demo;
let imported = [];
let role = '';
let page = 0;
let alphabetical = false;
let ascending = true;
let radarMode = 'search';
let labRows = [];
const selected = new Set();
const matchedSelection = new Map();

function element(tag, value = '', className = '') {
  const node = document.createElement(tag);
  node.textContent = value;
  if (className) node.className = className;
  return node;
}

function appendRow(body, cells, className = '') {
  const row = element('tr', '', className);
  for (const value of cells) {
    const cell = element('td');
    if (value instanceof Node) cell.append(value);
    else cell.textContent = value;
    row.append(cell);
  }
  body.append(row);
  return row;
}

function option(label, value) {
  return new Option(label, value);
}

function showView(refreshTelemetry) {
  const requested = location.hash.slice(1);
  const isComparison = ['flight-graphs', 'trial-comparison'].includes(requested);
  const showFlight = requested === 'flight-graphs';
  const view = isComparison ? 'comparison' : ['lab', 'sources'].includes(requested) ? requested : 'overview';
  for (const id of ['overview', 'comparison', 'lab', 'sources']) $(id).hidden = id !== view;
  for (const anchor of document.querySelectorAll('.topbar nav a')) {
    if (anchor.hash === (isComparison ? '#flight-graphs' : `#${view}`)) anchor.setAttribute('aria-current', 'page');
    else anchor.removeAttribute('aria-current');
  }
  $('telemetry-panel').hidden = !showFlight;
  $('compare-content').hidden = requested !== 'trial-comparison';
  for (const [id, active] of [['compare-flight', showFlight], ['compare-outcomes', requested === 'trial-comparison']]) {
    if (active) $(id).setAttribute('aria-current', 'page');
    else $(id).removeAttribute('aria-current');
  }
  refreshTelemetry(showFlight);
  if (requested === 'trial-comparison') renderComparison();
  if (isComparison) $('compare-title').focus({ preventScroll: true });
  if (view === 'lab') renderLab();
  if (requested === 'catalog') {
    requestAnimationFrame(() => $('catalog').scrollIntoView());
  } else window.scrollTo(0, 0);
}

function fillSummary() {
  const date = new Date(`${catalog.released}T12:00:00Z`);
  const dateFormat = options => new Intl.DateTimeFormat('en-GB', { ...options, timeZone: 'UTC' }).format(date);
  const patchDate = dateFormat({ day: 'numeric', month: 'long', year: 'numeric' });
  $('hero-date').textContent = dateFormat({ month: 'long', year: 'numeric' }).toUpperCase();
  $('top-patch').textContent = `PATCH ${catalog.patch}`;
  $('total-count').textContent = number.format(catalog.missiles.length);
  $('role-count').textContent = catalog.roles.length;
  $('air-count').textContent = number.format(catalog.missiles.filter(item => item.role === 'Air-to-air').length);
  $('patch-count').textContent = catalog.patch;
  $('patch-date').textContent = patchDate;
  $('source-description').textContent = `War Thunder patch ${catalog.patch}, released ${patchDate}. The game data is pinned to commit ${catalog.commit.slice(0, 12)}.`;
  $('official-source').href = catalog.changelog;
  $('export-source').href = catalog.source;
}

function renderTabs() {
  const tabs = $('category-tabs');
  tabs.replaceChildren();
  for (const name of ['', ...catalog.roles]) {
    const count = catalog.missiles.filter(item => !name || item.role === name).length;
    const button = element('button', name || 'All roles');
    button.type = 'button';
    button.setAttribute('aria-label', `${name || 'All roles'}, ${number.format(count)} variants`);
    button.setAttribute('aria-pressed', String(role === name));
    button.append(element('span', number.format(count)));
    button.addEventListener('click', () => {
      role = name;
      page = 0;
      renderTabs();
      renderCatalog();
      tabs.children[catalog.roles.indexOf(name) + 1].focus();
    });
    tabs.append(button);
  }
}

function renderCatalog() {
  const query = $('catalog-search').value.toLowerCase().trim();
  const guidance = $('guidance-filter').value;
  const items = catalog.missiles.filter(item =>
    (!role || item.role === role) && (!guidance || item.guidance === guidance) &&
    `${item.name} ${item.role} ${item.guidance} ${item.family}`.toLowerCase().includes(query),
  );
  items.sort((a, b) => {
    if (!alphabetical && !query && !role && !guidance) {
      const indexA = preferred.includes(a.id) ? preferred.indexOf(a.id) : preferred.length;
      const indexB = preferred.includes(b.id) ? preferred.indexOf(b.id) : preferred.length;
      if (indexA !== indexB) return indexA - indexB;
    }
    return a.name.localeCompare(b.name, 'en', { numeric: true }) * (ascending ? 1 : -1);
  });
  const start = page * pageSize;
  const rows = $('catalog-rows');
  rows.replaceChildren();
  for (const item of items.slice(start, start + pageSize)) {
    const checkbox = element('input');
    checkbox.type = 'checkbox';
    checkbox.checked = selected.has(item.id);
    checkbox.disabled = selected.size >= 3 && !checkbox.checked;
    checkbox.setAttribute('aria-label', `Compare ${item.name} (${item.role})`);
    checkbox.dataset.missile = item.id;
    checkbox.addEventListener('change', () => {
      if (checkbox.checked) selected.add(item.id);
      else selected.delete(item.id);
      renderSelection();
      for (const control of rows.querySelectorAll('input')) {
        control.disabled = selected.size >= 3 && !control.checked;
        control.closest('tr').classList.toggle('is-selected', control.checked);
      }
    });
    const badge = element('span', item.role, 'role-badge');
    badge.style.setProperty('--role-color', roleColors[catalog.roles.indexOf(item.role)]);
    appendRow(rows, [checkbox, element('strong', item.name), badge, item.guidance, item.family], checkbox.checked ? 'is-selected' : '');
  }
  if (!items.length) appendRow(rows, ['No matching variants.']).firstChild.colSpan = 5;
  $('page-status').textContent = items.length
    ? `${start + 1}–${Math.min(start + pageSize, items.length)} of ${number.format(items.length)} variants`
    : '0 variants';
  $('prev-page').disabled = page === 0;
  $('next-page').disabled = start + pageSize >= items.length;
}

function renderSelection() {
  $('compare-count').textContent = selected.size;
  $('compare-dock').hidden = !selected.size;
  $('open-comparison').disabled = !selected.size;
  const variants = $('selected-variants');
  variants.replaceChildren();
  for (const id of selected) {
    const button = element('button', `${lookup.get(id).name} ×`);
    button.setAttribute('aria-label', `Remove ${lookup.get(id).name} from comparison`);
    button.addEventListener('click', () => {
      selected.delete(id);
      renderSelection();
      renderCatalog();
      if (selected.size) $('dock-comparison').focus();
      else $('catalog-search').focus();
    });
    variants.append(button);
  }
}

function graph() {
  const key = $('chart-variable').value;
  const labels = variables[key].values.filter(value => demo.some(trial => trial[key] === value));
  const series = sampleIds.map(id => labels.map(value => {
    const points = demo.filter(trial => trial.missile === id && trial[key] === value);
    return points.length ? points.filter(trial => trial.hit).length / points.length : null;
  }));
  const chart = $('outcomes-canvas');
  chart.setAttribute('aria-label', sampleIds.map((id, seriesIndex) =>
    `${lookup.get(id).name}: ${labels.map((label, index) => `${label} ${percent.format(series[seriesIndex][index])}`).join(', ')}`,
  ).join('. '));
  drawChart(chart, labels, series);
}

function contextOptions(trials) {
  return [...new Set(trials.map(contextKey))].sort().map(key => option(JSON.parse(key).join(' · '), key));
}

function defineTrialSelection(missileId, setupKey) {
  const data = $('dataset').value === 'sample' ? demo : imported;
  const menu = $('trial-missile');
  const current = missileId ?? menu.value;
  const available = new Set(data.map(trial => trial.missile));
  menu.replaceChildren(...[...available].sort().map(id => {
    const item = lookup.get(id);
    return option(item ? `${item.name} · ${item.role}` : id, id);
  }));
  if (!available.size) menu.add(option('No missile trials', ''));
  if (available.has(current)) menu.value = current;
  $('export-log').disabled = !imported.length;
  renderLab(setupKey);
}

function conditionsText(conditions) {
  return Object.entries(variables).map(([field, { label }]) => `${label.toLowerCase()} ${conditions[field].toLowerCase()}`).join(' · ');
}

function renderSpeed(group) {
  const winners = bestBands(group);
  const result = $('speed-result');
  const sample = $('dataset').value === 'sample';
  $('speed-evidence').textContent = sample ? 'ILLUSTRATIVE' : 'OBSERVED';
  result.replaceChildren();
  if (!winners.length) {
    result.append(element('p', 'Insufficient matched trials', 'speed-value'),
      element('p', `Record at least ${minimumTrials} trials in each of two speed bands with the same altitude, angle, distance, and countermeasures.`, 'muted'));
    return;
  }
  const controls = group.controls.map(([name, value]) => `${variables[name].label} ${value.toLowerCase()}`).join(' · ');
  result.append(element('p', winners.map(row => row.conditions.speed).join(' / '), 'speed-value'),
    element('p', winners.length === 1 ? 'Best observed speed band' : 'Tied speed bands', 'speed-label'));
  for (const row of winners) {
    const telemetry = hudSpeedSummary(row.hudSpeedsMps);
    result.append(element('p', `${row.conditions.speed} · ${row.hits}/${row.total} hits (${percent.format(row.fraction)}) · 95% interval ${percent.format(row.lower)}–${percent.format(row.upper)}`, 'speed-evidence'));
    if (telemetry) {
      const kmh = value => number.format(Math.round(value * 3.6));
      result.append(element('p', `${kmh(telemetry.median)} km/h median game HUD IAS · ${kmh(telemetry.low)}–${kmh(telemetry.high)} km/h recorded across ${telemetry.count} of ${row.total} trials`, 'muted'));
    }
  }
  result.append(element('p', controls, 'muted compact'));
}

function renderFactors() {
  const field = $('lab-factor').value;
  const menu = $('lab-stratum');
  const groups = matchedConditions(labRows, field);
  menu.replaceChildren(...groups.map(group => option(
    group.controls.map(([name, value]) => `${variables[name].label} ${value.toLowerCase()}`).join(' · '), group.id,
  )));
  const group = groups.find(item => item.id === matchedSelection.get(field)) ?? groups[0];
  menu.disabled = !group;
  if (group) menu.value = group.id;

  const speedGroups = field === 'speed' ? groups : matchedConditions(labRows, 'speed');
  renderSpeed(speedGroups.find(item => item.id === matchedSelection.get('speed')) ?? speedGroups[0]);

  const result = $('factor-results');
  result.replaceChildren();
  if (!group) return;
  const winners = bestBands(group);
  const caption = winners.length
    ? `Compared ${group.eligible} eligible bands. The highest lower confidence bound ranks first.`
    : `A ranked comparison needs two bands with at least ${minimumTrials} trials each.`;
  result.append(element('p', caption, 'factor-caption muted'));
  const bands = element('ul', '', 'factor-bands');
  for (const value of variables[field].values) {
    const row = group.bands.find(band => band.conditions[field] === value);
    if (!row) continue;
    const item = element('li', '', 'factor-band');
    const heading = element('div', '', 'factor-band-label');
    heading.append(element('strong', value));
    if (winners.includes(row)) heading.append(element('span', winners.length === 1 ? 'BEST OBSERVED' : 'TIED', 'status-chip'));
    const track = element('div', '', 'factor-track');
    track.setAttribute('aria-hidden', 'true');
    const bar = element('span', '', 'factor-fill');
    bar.style.setProperty('--fraction', row.fraction);
    const interval = element('span', '', 'factor-interval');
    interval.style.left = `${row.lower * 100}%`;
    interval.style.width = `${(row.upper - row.lower) * 100}%`;
    track.append(bar, interval);
    item.append(heading, track, element('span', `${row.hits}/${row.total} hits · ${percent.format(row.fraction)} · 95% interval ${percent.format(row.lower)}–${percent.format(row.upper)}`, 'muted'));
    bands.append(item);
  }
  result.append(bands);
}

function renderOutcomes(trials, sample) {
  const counts = new Map(outcomes.map(outcome => [outcome, 0]));
  for (const trial of trials) {
    const outcome = trial.outcome ?? (trial.hit ? 'Hit' : 'Unspecified');
    counts.set(outcome, counts.get(outcome) + 1);
  }
  const list = element('ul', '', 'outcome-list');
  for (const [outcome, count] of counts) {
    if (!count) continue;
    const item = element('li');
    item.append(element('span', outcome), element('strong', `${number.format(count)} · ${percent.format(count / trials.length)}`));
    list.append(item);
  }
  $('outcome-breakdown').replaceChildren(element('p', `${number.format(trials.length)} ${sample ? 'illustrative' : 'recorded'} attempts`, 'muted'), list);
}

function renderLab(setupKey) {
  const sample = $('dataset').value === 'sample';
  const data = (sample ? demo : imported).filter(item => item.missile === $('trial-missile').value);
  const context = $('trial-context');
  const current = typeof setupKey === 'string' ? setupKey : context.value;
  context.replaceChildren(...contextOptions(data));
  if ([...context.options].some(item => item.value === current)) context.value = current;
  if (!data.length) context.add(option('No recorded setup', ''));
  const all = data.filter(item => contextKey(item) === context.value);
  const rows = summarize(all);
  labRows = rows;
  const summary = $('trial-summary');
  const results = $('trial-results');
  $('trial-eyebrow').textContent = sample ? 'ILLUSTRATIVE SAMPLE' : 'IMPORTED OBSERVATIONS';
  summary.replaceChildren();
  results.replaceChildren();
  $('lab-analysis').hidden = !rows.length;
  if (!rows.length) {
    const empty = element('div', '', 'empty-state');
    const button = element('button', 'Load illustrative trials', 'button secondary compact');
    button.type = 'button';
    button.addEventListener('click', () => {
      $('dataset').value = 'sample';
      defineTrialSelection();
      $('dataset').focus();
    });
    empty.append(element('p', 'Import a trial log or load the illustrative sample to explore the launch-speed comparison.', 'muted'), button);
    summary.append(empty);
    return;
  }
  renderFactors();
  renderOutcomes(all, sample);
  const note = element('div', '', 'trial-note muted');
  const best = bestObserved(rows);
  note.append(element('p', `${number.format(all.length)} trials across ${rows.length} scenarios in this setup.`));
  if (best) {
    const paragraph = element('p');
    paragraph.append(element('strong', 'Best observed setup '), document.createTextNode(conditionsText(best.conditions)));
    note.append(paragraph);
  } else note.append(element('p', 'A scenario needs at least five trials to qualify as best observed.'));
  summary.append(note);

  const scroll = element('div', '', 'table-scroll');
  const table = element('table');
  const head = table.createTHead().insertRow();
  for (const label of [...Object.values(variables).map(({ label }) => label), 'Hits / trials', 'Hit rate', '95% interval']) {
    const cell = element('th', label);
    cell.scope = 'col';
    head.append(cell);
  }
  const body = table.createTBody();
  for (const row of rows) {
    appendRow(body, [
      ...Object.keys(variables).map(key => row.conditions[key]),
      `${row.hits} / ${row.total}`, percent.format(row.fraction),
      `${percent.format(row.lower)}–${percent.format(row.upper)}`,
    ], row === best ? 'best' : '');
  }
  scroll.append(table);
  results.append(scroll);
}

function renderComparison(sample = false) {
  const container = $('compare-content');
  const ids = sample ? sampleIds : [...selected];
  const data = (sample ? demo : imported).filter(trial => ids.includes(trial.missile));
  const setup = element('select');
  const scenario = element('select');
  const controls = element('div', '', 'factor-controls');
  const verdict = element('section', '', 'comparison-verdict');
  verdict.setAttribute('aria-live', 'polite');
  const details = new Map();
  const scenarios = new Map();
  container.replaceChildren(verdict, controls);
  for (const [label, menu] of [['Test setup', setup], ['Matched scenario', scenario]]) {
    const wrapper = element('label', label);
    wrapper.append(menu);
    controls.append(wrapper);
  }
  setup.replaceChildren(...contextOptions(data));
  controls.hidden = !data.length;

  function updateVerdict() {
    const rows = scenarios.get(scenario.value) ?? new Map();
    const result = comparisonResult(ids, rows);
    const names = result.leaders.map(id => lookup.get(id).name).join(' / ');
    const descriptions = {
      single: ['Choose a second variant', 'Select two or three variants in the library to compare their outcomes.'],
      missing: ['More matched trials needed', 'Each selected variant needs at least five attempts in this exact setup and scenario.'],
      tied: ['Tied observed hit rates', names],
      uncertain: ['No clear winner', names + ' leads on observed hit rate, but the 95% intervals overlap.'],
      leading: [names + ' leads', 'Highest observed hit rate, with its 95% interval above every other selected variant’s interval.'],
    };
    const [title, reason] = descriptions[result.state];
    verdict.replaceChildren(element('div', sample ? 'ILLUSTRATIVE COMPARISON' : 'RECORDED GAME TRIALS', 'eyebrow'),
      element('h3', title), element('p', reason, 'muted'));
    if (!data.length && !sample) {
      const example = element('button', 'Explore a sample comparison', 'button secondary compact');
      example.onclick = () => renderComparison(true);
      verdict.append(example);
    } else if (sample) {
      const back = element('button', 'Back to my variants', 'text-button compact');
      back.onclick = () => renderComparison();
      verdict.append(back);
    }
    for (const id of ids) {
      const row = rows.get(id);
      const detail = details.get(id);
      detail.replaceChildren(element('strong', row ? percent.format(row.fraction) + ' hit rate' : 'No matched attempts'),
        element('p', row ? row.hits + '/' + row.total + ' hits · 95% interval ' + percent.format(row.lower) + '–' + percent.format(row.upper) : 'Record this scenario in the Trial Lab.', 'muted'));
      detail.closest('article').classList.toggle('comparison-leader', result.state === 'leading' && result.leaders.includes(id));
    }
  }

  function updateScenarios() {
    scenarios.clear();
    for (const id of ids) {
      const trials = data.filter(trial => trial.missile === id && contextKey(trial) === setup.value);
      for (const row of summarize(trials)) {
        const key = JSON.stringify(row.conditions);
        if (!scenarios.has(key)) scenarios.set(key, new Map());
        scenarios.get(key).set(id, row);
      }
    }
    const coverage = rows => [...rows.values()].filter(row => row.total >= minimumTrials).length;
    const sorted = [...scenarios].sort(([keyA, a], [keyB, b]) =>
      coverage(b) - coverage(a) || b.size - a.size || keyA.localeCompare(keyB));
    scenario.replaceChildren(...sorted.map(([key]) => option(conditionsText(JSON.parse(key)), key)));
    updateVerdict();
  }
  setup.onchange = updateScenarios;
  scenario.onchange = updateVerdict;
  const grid = element('div', '', 'comparison-grid compact');
  for (const id of ids) {
    const item = lookup.get(id);
    const card = element('article', '', 'comparison-card');
    const diagram = element('canvas');
    diagram.setAttribute('aria-hidden', 'true');
    const list = element('dl');
    for (const [label, value] of [
      ['ROLE', item.role],
      ['GUIDANCE', item.guidance],
      ['GAME-DATA FAMILY', item.family],
      ['SOURCE ID', item.gameKey],
    ]) list.append(element('dt', label), element('dd', value));
    const detail = element('div', '', 'comparison-score');
    details.set(id, detail);
    card.append(element('h3', item.name), detail, diagram, list);
    grid.append(card);
    requestAnimationFrame(() => drawSilhouette(diagram));
  }
  container.append(grid);
  updateScenarios();
}

function loadSavedTrials() {
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved) {
      const document = JSON.parse(saved);
      const knownIds = new Set([...lookup.keys(), ...(document.trials ?? []).map(trial => trial?.missile)
        .filter(id => typeof id === 'string' && /^[a-z0-9-]+$/.test(id))]);
      imported = validateTrials(document, knownIds);
    }
  } catch {
    $('import-status').textContent = 'The saved trial log could not be loaded.';
  }
}

async function importFile(event) {
  const file = event.target.files[0];
  if (!file) return;
  try {
    if (file.size > 5_000_000) throw new Error('Choose a JSON file smaller than 5 MB.');
    const next = validateTrials(JSON.parse(await file.text()), lookup);
    if (storeTrials(next)) {
      $('import-status').textContent = `Loaded ${number.format(next.length)} trials and replaced the previous imported log.`;
    } else {
      $('import-status').textContent = `Loaded ${number.format(next.length)} trials for this session. Browser storage is unavailable or full.`;
    }
    $('dataset').value = 'observed';
    defineTrialSelection();
  } catch (error) {
    $('import-status').textContent = `Import failed. ${error.message}`;
  } finally {
    event.target.value = '';
  }
}

function storeTrials(trials) {
  imported = trials;
  try {
    localStorage.setItem(storageKey, JSON.stringify({ schema: 1, trials }));
    return true;
  } catch {
    return false;
  }
}

function setupRecorder() {
  const form = $('trial-form');
  form.elements.namedItem('missile').replaceChildren(...catalog.missiles.map(item => option(`${item.name} · ${item.role}`, item.id)));
  form.elements.namedItem('patch').value = catalog.patch;
  form.elements.namedItem('outcome').replaceChildren(...outcomes.map(value => option(value, value)));
  for (const [field, { label, values }] of Object.entries(variables)) {
    $('lab-factor').add(option(label, field));
    const control = element('select');
    control.name = field;
    control.replaceChildren(...values.map(value => option(value, value)));
    const wrapper = element('label', label);
    wrapper.append(control);
    $('recorder-factors').append(wrapper);
  }
  form.addEventListener('submit', event => {
    event.preventDefault();
    const trial = Object.fromEntries(new FormData(form));
    if (trial.hudIasKmh === '') delete trial.hudIasKmh;
    else trial.hudIasKmh = Number(trial.hudIasKmh);
    trial.hit = trial.outcome === 'Hit';
    try {
      const [record] = validateTrials({ schema: 1, trials: [trial] }, lookup);
      const saved = storeTrials([...imported, record]);
      $('import-status').textContent = saved ? 'Trial saved in this browser.' : 'Trial saved for this session. Browser storage is unavailable or full.';
      $('dataset').value = 'observed';
      defineTrialSelection(record.missile, contextKey(record));
    } catch (error) {
      $('import-status').textContent = error.message;
    }
  });
}

function exportTrials() {
  const file = new Blob([JSON.stringify({ schema: 1, trials: imported }, null, 2)], { type: 'application/json' });
  const link = element('a');
  link.href = URL.createObjectURL(file);
  link.download = 'war-thunder-trials.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

function attachEvents() {
  for (const [id, event] of [['catalog-search', 'input'], ['guidance-filter', 'change']]) {
    $(id).addEventListener(event, () => { page = 0; renderCatalog(); });
  }
  $('sort-name').closest('th').setAttribute('aria-sort', 'none');
  $('sort-name').addEventListener('click', () => {
    ascending = alphabetical ? !ascending : true;
    alphabetical = true;
    $('sort-name').closest('th').setAttribute('aria-sort', ascending ? 'ascending' : 'descending');
    $('sort-name').querySelector('span').textContent = ascending ? '↑' : '↓';
    page = 0;
    renderCatalog();
  });
  $('prev-page').addEventListener('click', () => { page -= 1; renderCatalog(); });
  $('next-page').addEventListener('click', () => { page += 1; renderCatalog(); });
  const refreshTelemetry = setupTelemetry(lookup, selected);
  for (const id of ['open-comparison', 'dock-comparison']) {
    $(id).addEventListener('click', () => { location.hash = 'flight-graphs'; });
  }
  const updateView = () => showView(refreshTelemetry);
  window.addEventListener('hashchange', updateView);
  const radar = animateRadar($('radar-canvas'), $('radar-motion'));
  for (const button of $('radar-modes').querySelectorAll('button')) {
    button.addEventListener('click', () => {
      radarMode = button.dataset.mode;
      for (const control of $('radar-modes').querySelectorAll('button')) {
        control.setAttribute('aria-pressed', String(control === button));
      }
      $('radar-description').textContent = radarMode === 'track' ? 'Track mode · selected example contact' : 'Search mode · example contacts';
      radar.setMode(radarMode);
    });
  }
  $('chart-variable').addEventListener('change', graph);
  $('dataset').addEventListener('change', () => defineTrialSelection());
  for (const id of ['trial-context', 'trial-missile']) $(id).addEventListener('change', renderLab);
  $('lab-factor').addEventListener('change', renderFactors);
  $('lab-stratum').addEventListener('change', event => {
    matchedSelection.set($('lab-factor').value, event.target.value);
    renderFactors();
  });
  $('import-file').addEventListener('change', importFile);
  $('export-log').addEventListener('click', exportTrials);
  $('clear-log').addEventListener('click', () => {
    try {
      localStorage.removeItem(storageKey);
      $('import-status').textContent = 'Cleared imported trials.';
    } catch {
      $('import-status').textContent = 'Cleared this session. Browser storage could not be updated.';
    }
    imported = [];
    defineTrialSelection();
  });
  const observer = new ResizeObserver(graph);
  observer.observe($('overview-chart'));
  return updateView;
}

async function start() {
  const response = await fetch(new URL('../data/catalog.json', import.meta.url));
  if (!response.ok) throw new Error(`Catalog returned HTTP ${response.status}.`);
  catalog = await response.json();
  lookup = new Map(catalog.missiles.map(item => [item.id, item]));
  sampleIds = [...new Set([...preferred.filter(id => lookup.has(id)), ...catalog.missiles.map(item => item.id)])].slice(0, 2);
  demo = sampleTrials(catalog.patch, sampleIds);
  fillSummary();
  for (const guidance of [...new Set(catalog.missiles.map(item => item.guidance))].sort()) {
    $('guidance-filter').add(option(guidance, guidance));
  }
  for (const [index, id] of sampleIds.entries()) {
    const swatch = element('i');
    swatch.style.background = seriesColors[index];
    const label = element('span');
    label.append(swatch, lookup.get(id).name);
    $('chart-key').append(label);
  }
  const chart = element('canvas');
  chart.id = 'outcomes-canvas';
  chart.setAttribute('role', 'img');
  $('overview-chart').append(chart);
  setupRecorder();
  loadSavedTrials();
  defineTrialSelection();
  renderTabs();
  renderCatalog();
  renderSelection();
  const updateView = attachEvents();
  $('load-status').hidden = true;
  updateView();
}

start().catch(error => {
  $('load-status').textContent = `The game catalog could not be loaded. ${error.message}`;
});
