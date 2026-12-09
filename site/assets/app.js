import { bestObserved, contextKey, sampleTrials, summarize, validateTrials, variables } from './trials.js';
import { drawChart, drawRadar, drawSilhouette, seriesColors } from './graphics.js';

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
const selected = new Set();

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

function showView() {
  const requested = location.hash.slice(1);
  const view = ['lab', 'sources'].includes(requested) ? requested : 'overview';
  for (const id of ['overview', 'lab', 'sources']) $(id).hidden = id !== view;
  for (const anchor of document.querySelectorAll('nav a')) {
    if (anchor.hash === `#${view}`) anchor.setAttribute('aria-current', 'page');
    else anchor.removeAttribute('aria-current');
  }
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

function defineTrialSelection() {
  const data = $('dataset').value === 'sample' ? demo : imported;
  const menu = $('trial-missile');
  const current = menu.value;
  const available = new Set(data.map(trial => trial.missile));
  menu.replaceChildren(...[...available].sort().map(id => {
    const item = lookup.get(id);
    return option(item ? `${item.name} · ${item.role}` : id, id);
  }));
  if (!available.size) menu.add(option('No missile trials', ''));
  if (available.has(current)) menu.value = current;
  renderLab();
}

function conditionsText(conditions) {
  return Object.entries(variables).map(([field, { label }]) => `${label.toLowerCase()} ${conditions[field].toLowerCase()}`).join(' · ');
}

function renderLab() {
  const sample = $('dataset').value === 'sample';
  const data = (sample ? demo : imported).filter(item => item.missile === $('trial-missile').value);
  const context = $('trial-context');
  const current = context.value;
  context.replaceChildren(...contextOptions(data));
  if ([...context.options].some(item => item.value === current)) context.value = current;
  if (!data.length) context.add(option('No recorded setup', ''));
  const all = data.filter(item => contextKey(item) === context.value);
  const rows = summarize(all);
  const summary = $('trial-summary');
  const results = $('trial-results');
  $('trial-eyebrow').textContent = sample ? 'ILLUSTRATIVE SAMPLE' : 'IMPORTED OBSERVATIONS';
  summary.replaceChildren();
  results.replaceChildren();
  if (!rows.length) {
    summary.append(element('p', 'Import a trial log or select the illustrative sample to see results here.', 'empty-state muted'));
    return;
  }
  const note = element('div', '', 'trial-note muted');
  const best = bestObserved(rows);
  note.append(element('p', `${number.format(all.length)} trials across ${rows.length} scenarios in this setup.`));
  if (best) {
    const paragraph = element('p');
    paragraph.append(element('strong', 'Best observed setup '), document.createTextNode(conditionsText(best.conditions)));
    note.append(paragraph);
  } else note.append(element('p', 'A scenario needs at least five trials to qualify as best observed.'));
  summary.append(note);

  const bars = element('div', '', 'trial-bars');
  for (const [index, row] of rows.slice(0, 4).entries()) {
    const bar = element('div');
    const meter = element('meter');
    meter.max = 1;
    meter.value = row.fraction;
    meter.setAttribute('aria-label', conditionsText(row.conditions));
    bar.append(element('span', `Scenario ${index + 1}`), meter, element('span', percent.format(row.fraction)));
    bars.append(bar);
  }
  summary.append(bars);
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

function renderComparison(open = false) {
  const container = $('compare-content');
  const previous = container.querySelector('select')?.value;
  container.replaceChildren();
  const comparable = imported.filter(trial => selected.has(trial.missile));
  const menu = element('select');
  menu.setAttribute('aria-label', 'Comparison test setup');
  menu.replaceChildren(...contextOptions(comparable));
  if ([...menu.options].some(item => item.value === previous)) menu.value = previous;
  if (menu.options.length) {
    const label = element('label', 'Imported test setup ', 'muted');
    label.append(menu);
    container.append(label);
    menu.addEventListener('change', () => {
      renderComparison();
      container.querySelector('select').focus();
    });
  }
  const grid = element('div', '', 'comparison-grid compact');
  for (const id of selected) {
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
    const trials = comparable.filter(trial => trial.missile === id && contextKey(trial) === menu.value);
    const best = bestObserved(summarize(trials));
    const detail = best
      ? `${best.hits}/${best.total} hits · ${percent.format(best.fraction)} observed. ${conditionsText(best.conditions)}.`
      : trials.length ? `${trials.length} trials. No scenario has five trials yet.` : 'No imported results for this setup.';
    card.append(element('h3', item.name), diagram, list, element('p', detail, 'muted'));
    grid.append(card);
    requestAnimationFrame(() => drawSilhouette(diagram));
  }
  container.append(grid);
  if (open && !$('compare-dialog').open) $('compare-dialog').showModal();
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
    try {
      localStorage.setItem(storageKey, JSON.stringify({ schema: 1, trials: next }));
      $('import-status').textContent = `Loaded ${number.format(next.length)} trials and replaced the previous imported log.`;
    } catch {
      $('import-status').textContent = `Loaded ${number.format(next.length)} trials for this session. Browser storage is unavailable or full.`;
    }
    imported = next;
    $('dataset').value = 'observed';
    defineTrialSelection();
  } catch (error) {
    $('import-status').textContent = `Import failed. ${error.message}`;
  } finally {
    event.target.value = '';
  }
}

function attachEvents() {
  window.addEventListener('hashchange', showView);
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
  for (const id of ['open-comparison', 'dock-comparison']) $(id).addEventListener('click', () => renderComparison(true));
  for (const button of $('radar-modes').querySelectorAll('button')) {
    button.addEventListener('click', () => {
      radarMode = button.dataset.mode;
      for (const control of $('radar-modes').querySelectorAll('button')) {
        control.setAttribute('aria-pressed', String(control === button));
      }
      $('radar-description').textContent = radarMode === 'track' ? 'Track mode · selected example contact' : 'Search mode · example contacts';
      drawRadar($('radar-canvas'), radarMode);
    });
  }
  $('chart-variable').addEventListener('change', graph);
  $('dataset').addEventListener('change', defineTrialSelection);
  for (const id of ['trial-context', 'trial-missile']) $(id).addEventListener('change', renderLab);
  $('import-file').addEventListener('change', importFile);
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
  const observer = new ResizeObserver(() => {
    drawRadar($('radar-canvas'), radarMode);
    graph();
  });
  observer.observe($('radar-canvas'));
  observer.observe($('overview-chart'));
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
  loadSavedTrials();
  defineTrialSelection();
  renderTabs();
  renderCatalog();
  renderSelection();
  attachEvents();
  $('load-status').hidden = true;
  showView();
}

start().catch(error => {
  $('load-status').textContent = `The game catalog could not be loaded. ${error.message}`;
});
