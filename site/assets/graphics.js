const mono = '11px Consolas, monospace';
export const seriesColors = ['#9cf0ac', '#a8b8fc'];

function surface(canvas) {
  const { width, height } = canvas.getBoundingClientRect();
  if (width < 2 || height < 2) return null;
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  const pixelWidth = Math.round(width * ratio);
  const pixelHeight = Math.round(height * ratio);
  if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
  if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, width, height);
  ctx.font = mono;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.lineWidth = 1;
  return { ctx, width, height };
}

function segment(ctx, x1, y1, x2, y2, color) {
  ctx.strokeStyle = color;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

/** Draw a schematic radar scope in normalized, unitless display coordinates. */
export function drawRadar(canvas, mode, phase = .5) {
  const target = surface(canvas);
  if (!target) return;
  const { ctx, width, height } = target;
  const x = width / 2;
  const y = height - 19;
  const radius = Math.min(width * .43, height - 37);
  const start = -Math.PI * .83;
  const end = -Math.PI * .17;
  const line = '#2c5940';
  const scanAngle = start + (end - start) * (1 - Math.abs(phase * 2 - 1));
  const beamAngle = mode === 'track' ? -73 * Math.PI / 180 : scanAngle;

  const background = ctx.createRadialGradient(x, y, 4, x, y, radius * 1.35);
  background.addColorStop(0, '#173a25');
  background.addColorStop(1, '#0b1710');
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, width, height);

  for (let scan = 0; scan < height; scan += 4) {
    segment(ctx, 0, scan, width, scan, '#baffbe09');
  }
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.arc(x, y, radius, Math.max(start, beamAngle - .25), beamAngle);
  ctx.closePath();
  const sweep = ctx.createLinearGradient(x - radius, y, x + radius * .12, y);
  sweep.addColorStop(0, '#aaffad00');
  sweep.addColorStop(1, '#81f0a037');
  ctx.fillStyle = sweep;
  ctx.fill();

  for (const fraction of [.25, .5, .75, 1]) {
    const ring = radius * fraction;
    ctx.beginPath();
    ctx.strokeStyle = line;
    ctx.arc(x, y, ring, start, end);
    ctx.stroke();
    ctx.fillStyle = '#8dba98';
    ctx.fillText(`${Math.round(fraction * 100)}`, x + Math.cos(end) * ring + 5, y + Math.sin(end) * ring + 3);
  }
  for (const degrees of [-60, -40, -20, 0, 20, 40, 60]) {
    const angle = (degrees - 90) * Math.PI / 180;
    segment(ctx, x, y, x + Math.cos(angle) * radius, y + Math.sin(angle) * radius, line);
  }
  segment(ctx, x, y, x + Math.cos(beamAngle) * radius, y + Math.sin(beamAngle) * radius, '#77db92');

  const contacts = [[-28, .52], [17, .72], [43, .83], [-38, .77], [8, .36]];
  for (const [index, [degrees, distance]] of contacts.entries()) {
    const radians = (degrees - 90) * Math.PI / 180;
    const px = x + Math.cos(radians) * distance * radius;
    const py = y + Math.sin(radians) * distance * radius;
    ctx.fillStyle = index === 1 ? '#c1ffbd' : '#69ce83';
    ctx.fillRect(px - 4, py - 1.5, 8, 3);
    if (mode === 'track' && index === 1) {
      ctx.strokeStyle = '#c1ffbd';
      const inset = Math.sin(phase * Math.PI * 2) * 2;
      ctx.strokeRect(px - 10 - inset, py - 8 - inset, 20 + 2 * inset, 16 + 2 * inset);
      ctx.fillText('TRACK', px + 13, py + 4);
    }
  }
  ctx.fillStyle = '#a4edaa';
  ctx.textAlign = 'left';
  ctx.fillText(mode === 'track' ? 'TRK / CONTACT' : 'SRC / CONTACTS', 12, 19);
  ctx.fillStyle = '#789e82';
  ctx.textAlign = 'right';
  ctx.fillText('RELATIVE RANGE', width - 12, 19);
  segment(ctx, x - 5, y, x + 5, y, '#a4edaa');
  segment(ctx, x, y - 5, x, y + 5, '#a4edaa');
}

export function animateRadar(canvas, button) {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  let visible = false;
  let paused = false;
  let mode = 'search';
  let phase = .5;
  let frame = 0;
  let previous = -Infinity;
  const render = () => drawRadar(canvas, mode, phase);
  const shouldAnimate = () => visible && !document.hidden && !paused && !reduced.matches;

  function tick(time) {
    frame = 0;
    if (!shouldAnimate()) return;
    if (time - previous >= 32) {
      phase = (time % 6200) / 6200;
      previous = time;
      render();
    }
    frame = requestAnimationFrame(tick);
  }

  function update() {
    button.disabled = reduced.matches;
    button.textContent = reduced.matches ? 'Reduced motion' : paused ? 'Resume sweep' : 'Pause sweep';
    if (shouldAnimate()) {
      if (!frame) frame = requestAnimationFrame(tick);
    } else {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      render();
    }
  }

  const visibility = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    update();
  });
  visibility.observe(canvas);
  new ResizeObserver(render).observe(canvas);
  document.addEventListener('visibilitychange', update);
  reduced.addEventListener('change', update);
  button.removeAttribute('aria-pressed');
  button.addEventListener('click', () => {
    paused = !paused;
    update();
  });
  update();
  return { setMode(value) { mode = value; render(); } };
}

export function drawChart(canvas, labels, series) {
  const target = surface(canvas);
  if (!target) return;
  const { ctx, width, height } = target;
  const left = 37;
  const right = width - 19;
  const top = 13;
  const bottom = height - 26;
  const xAt = index => labels.length === 1 ? (right + left) / 2 : left + index * (right - left) / (labels.length - 1);
  const yAt = fraction => bottom - fraction * (bottom - top);
  ctx.textBaseline = 'middle';
  for (const fraction of [0, .25, .5, .75, 1]) {
    const y = yAt(fraction);
    segment(ctx, left, y, right, y, '#303c33');
    ctx.fillStyle = '#9aa79d';
    ctx.textAlign = 'right';
    ctx.fillText(`${fraction * 100}%`, left - 6, y);
  }
  for (const [index, label] of labels.entries()) {
    ctx.fillStyle = '#9aa79d';
    ctx.textAlign = index === 0 && labels.length > 1 ? 'left' : index === labels.length - 1 && labels.length > 1 ? 'right' : 'center';
    ctx.fillText(label, xAt(index), bottom + 14);
  }
  for (const [index, values] of series.entries()) {
    ctx.strokeStyle = seriesColors[index];
    ctx.fillStyle = seriesColors[index];
    ctx.lineWidth = 2;
    ctx.beginPath();
    let previous = false;
    for (const [column, value] of values.entries()) {
      if (value === null) {
        previous = false;
        continue;
      }
      if (previous) ctx.lineTo(xAt(column), yAt(value));
      else ctx.moveTo(xAt(column), yAt(value));
      previous = true;
    }
    ctx.stroke();
    for (const [column, value] of values.entries()) {
      if (value === null) continue;
      ctx.beginPath();
      ctx.arc(xAt(column), yAt(value), 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

/** Draw a generic missile silhouette as an illustrative, unitless diagram. */
export function drawSilhouette(canvas) {
  const target = surface(canvas);
  if (!target) return;
  const { ctx, width, height } = target;
  ctx.fillStyle = '#17281e';
  ctx.fillRect(0, 0, width, height);
  for (let x = 0; x < width; x += 16) segment(ctx, x, 0, x, height, '#22372a');
  for (let y = 0; y < height; y += 16) segment(ctx, 0, y, width, y, '#22372a');
  ctx.beginPath();
  const points = [[.1, .41], [.23, .41], [.26, .21], [.32, .21], [.35, .41], [.54, .41], [.61, .24], [.65, .24], [.67, .41], [.77, .41], [.9, .5], [.77, .59], [.67, .59], [.65, .76], [.61, .76], [.54, .59], [.35, .59], [.32, .79], [.26, .79], [.23, .59], [.1, .59]];
  for (const [x, y] of points) ctx.lineTo(x * width, y * height);
  ctx.closePath();
  ctx.fillStyle = '#436f50';
  ctx.strokeStyle = '#9cf0ac';
  ctx.fill();
  ctx.stroke();
}

/** Plot replay measurements on the selected pair of axes, with no flight model. */
export function drawTelemetry(canvas, traces, axes, timeS, atTime, timeWindow, referenceTimeS, differencePlot = false) {
  const target = surface(canvas);
  if (!target || !traces.length) return;
  const { ctx, width, height } = target;
  const [xField, yField] = axes;
  const x = [0, 0];
  const y = [Infinity, -Infinity];
  for (const { samples } of traces) {
    for (const point of samples) {
      x[1] = Math.max(x[1], point[xField]);
      if (Number.isFinite(point[yField])) {
        y[0] = Math.min(y[0], point[yField]);
        y[1] = Math.max(y[1], point[yField]);
      }
    }
  }
  if (differencePlot) {
    y[0] = Math.min(0, y[0]);
    y[1] = Math.max(0, y[1]);
  }
  const padding = Math.max((y[1] - y[0]) * .08, 1);
  y[0] -= padding;
  if (!differencePlot && yField !== 'altitudeM') y[0] = Math.max(0, y[0]);
  y[1] += padding;
  const left = 48;
  const right = width - 18;
  const top = 14;
  const bottom = height - 23;
  const minX = xField === 'timeS' ? timeWindow.start : 0;
  const maxX = xField === 'timeS' ? timeWindow.end : Math.max(x[1], 1);
  const spanX = maxX - minX;
  const px = value => spanX === 0 ? (left + right) / 2 : left + (value - minX) / spanX * (right - left);
  const py = value => bottom - (value - y[0]) / (y[1] - y[0]) * (bottom - top);
  const label = value => Number(value.toPrecision(3)).toString();
  for (const fraction of [0, .25, .5, .75, 1]) {
    const vertical = top + (bottom - top) * fraction;
    const horizontal = left + (right - left) * fraction;
    segment(ctx, left, vertical, right, vertical, '#304536');
    segment(ctx, horizontal, top, horizontal, bottom, '#304536');
    ctx.fillStyle = '#b3c5b7';
    ctx.textAlign = 'right';
    ctx.fillText(label(y[1] - fraction * (y[1] - y[0])), left - 5, vertical + 3);
    ctx.textAlign = 'center';
    if (spanX > 0 || fraction === .5) ctx.fillText(label(minX + spanX * fraction), horizontal, bottom + 16);
  }
  if (differencePlot) segment(ctx, left, py(0), right, py(0), '#849b89');
  if (xField === 'timeS') {
    segment(ctx, px(timeS), top, px(timeS), bottom, '#91a393');
    if (referenceTimeS != null) {
      ctx.save();
      ctx.setLineDash([4, 4]);
      segment(ctx, px(referenceTimeS), top, px(referenceTimeS), bottom, '#d6e0d6');
      ctx.restore();
    }
  }
  for (const { samples, color } of traces) {
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    let connected = false;
    for (const point of samples) {
      if (!Number.isFinite(point[yField])) {
        connected = false;
        continue;
      }
      if (!connected) ctx.moveTo(px(point[xField]), py(point[yField]));
      else ctx.lineTo(px(point[xField]), py(point[yField]));
      connected = true;
    }
    ctx.stroke();
    if (yField === 'targetRangeM') {
      for (const [index, point] of samples.entries()) {
        if (Number.isFinite(point[yField]) && !Number.isFinite(samples[index - 1]?.[yField]) && !Number.isFinite(samples[index + 1]?.[yField])) {
          ctx.fillRect(px(point[xField]) - 2, py(point[yField]) - 2, 4, 4);
        }
      }
    }
    const reference = atTime(samples, referenceTimeS);
    if (Number.isFinite(reference?.[yField])) {
      ctx.beginPath();
      ctx.arc(px(reference[xField]), py(reference[yField]), 6.5, 0, Math.PI * 2);
      ctx.stroke();
    }
    const point = atTime(samples, timeS);
    if (Number.isFinite(point?.[yField])) {
      ctx.beginPath();
      ctx.arc(px(point[xField]), py(point[yField]), 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  return xField === 'timeS' && spanX > 0 ? offset => minX + (offset - left) / (right - left) * spanX : null;
}
