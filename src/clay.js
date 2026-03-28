const CLAY_SIZE = 300;

export function getClaySize() {
  return CLAY_SIZE;
}

export function generateClayShape(level) {
  const canvas = document.createElement('canvas');
  canvas.width = CLAY_SIZE;
  canvas.height = CLAY_SIZE;
  const ctx = canvas.getContext('2d');

  const cx = CLAY_SIZE / 2;
  const cy = CLAY_SIZE / 2;
  const baseRadius = CLAY_SIZE * 0.35;
  const complexity = Math.min(level, 15);
  const numPoints = 80;
  const points = [];

  // Seed based on level + random for variety
  const seed = level * 137.5 + Math.random() * 1000;

  for (let i = 0; i < numPoints; i++) {
    const angle = (i / numPoints) * Math.PI * 2;
    let r = baseRadius;

    // Add harmonic noise layers based on complexity
    for (let f = 1; f <= complexity; f++) {
      const amp = (baseRadius * 0.15) / (f * 0.7);
      r += amp * Math.sin(angle * (f + 2) + seed + f * 53.1);
    }

    // Additional perturbation
    const perturbSeed = Math.sin(seed + i * 3.7) * 0.5 + 0.5;
    r += baseRadius * 0.04 * (perturbSeed - 0.5) * Math.min(complexity, 8);

    r = Math.max(40, Math.min(CLAY_SIZE / 2 - 8, r));
    points.push({
      x: cx + r * Math.cos(angle),
      y: cy + r * Math.sin(angle),
    });
  }

  // Fill shape
  ctx.fillStyle = '#c8845a';
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i <= points.length; i++) {
    const p1 = points[i % points.length];
    const p2 = points[(i + 1) % points.length];
    ctx.quadraticCurveTo(p1.x, p1.y, (p1.x + p2.x) / 2, (p1.y + p2.y) / 2);
  }
  ctx.closePath();
  ctx.fill();

  // Clay texture
  ctx.globalCompositeOperation = 'source-atop';
  for (let i = 0; i < 3000; i++) {
    const x = Math.random() * CLAY_SIZE;
    const y = Math.random() * CLAY_SIZE;
    const v = 140 + Math.random() * 60;
    ctx.fillStyle = `rgba(${v}, ${v * 0.7}, ${v * 0.5}, 0.12)`;
    ctx.fillRect(x, y, 1 + Math.random(), 1 + Math.random());
  }
  ctx.globalCompositeOperation = 'source-over';

  // Outline
  ctx.strokeStyle = '#8b5e3c';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i <= points.length; i++) {
    const p1 = points[i % points.length];
    const p2 = points[(i + 1) % points.length];
    ctx.quadraticCurveTo(p1.x, p1.y, (p1.x + p2.x) / 2, (p1.y + p2.y) / 2);
  }
  ctx.closePath();
  ctx.stroke();

  return { canvas, ctx };
}

export function extendLine(line, size) {
  const dx = line.x2 - line.x1;
  const dy = line.y2 - line.y1;
  const len = Math.sqrt(dx * dx + dy * dy);
  if (len < 5) {
    return { x1: -10, y1: line.y1, x2: size + 10, y2: line.y1 };
  }
  const nx = dx / len;
  const ny = dy / len;
  const ext = size * 2;
  return {
    x1: line.x1 - nx * ext,
    y1: line.y1 - ny * ext,
    x2: line.x2 + nx * ext,
    y2: line.y2 + ny * ext,
  };
}

const REGION_COLORS = ['#e07040', '#60b060', '#5080d0'];

export function splitClayIntoRegions(clayCtx, splitLines) {
  const imgData = clayCtx.getImageData(0, 0, CLAY_SIZE, CLAY_SIZE);
  const labelData = new Int32Array(CLAY_SIZE * CLAY_SIZE);

  // Mark clay pixels as -1, background as 0
  for (let i = 0; i < CLAY_SIZE * CLAY_SIZE; i++) {
    labelData[i] = imgData.data[i * 4 + 3] > 128 ? -1 : 0;
  }

  // Draw split lines as barriers
  const lineCanvas = document.createElement('canvas');
  lineCanvas.width = CLAY_SIZE;
  lineCanvas.height = CLAY_SIZE;
  const lineCtx = lineCanvas.getContext('2d');
  lineCtx.strokeStyle = 'white';
  lineCtx.lineWidth = 3;
  for (const line of splitLines) {
    lineCtx.beginPath();
    lineCtx.moveTo(line.x1, line.y1);
    lineCtx.lineTo(line.x2, line.y2);
    lineCtx.stroke();
  }
  const lineImg = lineCtx.getImageData(0, 0, CLAY_SIZE, CLAY_SIZE);
  for (let i = 0; i < CLAY_SIZE * CLAY_SIZE; i++) {
    if (lineImg.data[i * 4] > 128) {
      labelData[i] = 0; // barrier
    }
  }

  // Flood fill to find regions
  let regionId = 0;
  const regions = [];
  for (let y = 0; y < CLAY_SIZE; y++) {
    for (let x = 0; x < CLAY_SIZE; x++) {
      const idx = y * CLAY_SIZE + x;
      if (labelData[idx] !== -1) continue;
      regionId++;
      let count = 0;
      const queue = [[x, y]];
      labelData[idx] = regionId;
      while (queue.length > 0) {
        const [cx, cy] = queue.pop();
        count++;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (nx < 0 || nx >= CLAY_SIZE || ny < 0 || ny >= CLAY_SIZE) continue;
          const ni = ny * CLAY_SIZE + nx;
          if (labelData[ni] === -1) {
            labelData[ni] = regionId;
            queue.push([nx, ny]);
          }
        }
      }
      regions.push({ id: regionId, pixels: count });
    }
  }

  // Need at least 3 regions
  regions.sort((a, b) => b.pixels - a.pixels);
  if (regions.length < 3) return null;

  const top3 = regions.slice(0, 3);

  // Check minimum area
  const totalPixels = top3.reduce((s, r) => s + r.pixels, 0);
  for (const r of top3) {
    if (r.pixels / totalPixels < 0.05) return null; // too small
  }

  // Generate colored region canvases
  const canvases = [];
  for (let r = 0; r < 3; r++) {
    const rc = document.createElement('canvas');
    rc.width = CLAY_SIZE;
    rc.height = CLAY_SIZE;
    const rctx = rc.getContext('2d');
    const rd = rctx.createImageData(CLAY_SIZE, CLAY_SIZE);
    const rid = top3[r].id;
    const col = hexToRgb(REGION_COLORS[r]);
    for (let i = 0; i < CLAY_SIZE * CLAY_SIZE; i++) {
      if (labelData[i] === rid) {
        rd.data[i * 4] = col.r;
        rd.data[i * 4 + 1] = col.g;
        rd.data[i * 4 + 2] = col.b;
        rd.data[i * 4 + 3] = 200;
      }
    }
    rctx.putImageData(rd, 0, 0);
    canvases.push(rc);
  }

  return { regions: top3, canvases };
}

function hexToRgb(hex) {
  return {
    r: parseInt(hex.slice(1, 3), 16),
    g: parseInt(hex.slice(3, 5), 16),
    b: parseInt(hex.slice(5, 7), 16),
  };
}

export { REGION_COLORS };
