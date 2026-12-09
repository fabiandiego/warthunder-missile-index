const mono = '11px Consolas, monospace';
export const seriesColors = ['#9cf0ac', '#a8b8fc'];

function surface(canvas) {
  const { width, height } = canvas.getBoundingClientRect();
  if (width < 2 || height < 2) return null;
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  const ctx = canvas.getContext('2d');
  ctx.scale(ratio, ratio);
  ctx.font = mono;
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
export function drawRadar(canvas, mode) {
  const target = surface(canvas);
  if (!target) return;
  const { ctx, width, height } = target;
  const x = width / 2;
  const y = height - 19;
  const radius = Math.min(width * .43, height - 37);
  const start = -Math.PI * .83;
  const end = -Math.PI * .17;
  const line = '#2c5940';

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
  ctx.arc(x, y, radius, -.65 * Math.PI, -.51 * Math.PI);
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
  segment(ctx, x, y, x + Math.cos(-.51 * Math.PI) * radius, y + Math.sin(-.51 * Math.PI) * radius, '#77db92');

  const contacts = [[-28, .52], [17, .72], [43, .83], [-38, .77], [8, .36]];
  for (const [index, [degrees, distance]] of contacts.entries()) {
    const radians = (degrees - 90) * Math.PI / 180;
    const px = x + Math.cos(radians) * distance * radius;
    const py = y + Math.sin(radians) * distance * radius;
    ctx.fillStyle = index === 1 ? '#c1ffbd' : '#69ce83';
    ctx.fillRect(px - 4, py - 1.5, 8, 3);
    if (mode === 'track' && index === 1) {
      ctx.strokeStyle = '#c1ffbd';
      ctx.strokeRect(px - 10, py - 8, 20, 16);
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
