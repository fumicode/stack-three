import * as THREE from 'three';

// ============================================================
// DALL-E 3 によるスケール参照画像の生成と表示
//
// 段が増えるごとに指数的に大きくなるスケール参照オブジェクトを
// OpenAI DALL-E 3 で生成して背景パネルに表示する。
// 生成中はプロシージャル描画をフォールバックとして表示し、
// 画像が届いたらテクスチャをシームレスに差し替える。
// ============================================================

// ------------------------------------------------------------
// スケールテーブル
// ------------------------------------------------------------
const SCALE_OBJECTS = [
  {
    name: 'アリ',
    sub: '体長 約2mm',
    skyTop: '#1c1a0e', skyBot: '#2e2a16', stars: 5,
    prompt:
      'An extremely close-up macro photograph of a single ant standing on dark soil, ' +
      'dramatic low side lighting, pitch-black background, hyper-detailed, no text, ' +
      'cinematic dark atmosphere, professional nature photography',
  },
  {
    name: 'ネコ',
    sub: '肩高 約50cm',
    skyTop: '#0d1a0a', skyBot: '#162212', stars: 12,
    prompt:
      'Silhouette of a sitting cat on a moonlit rooftop at night, ' +
      'very dark atmospheric scene, deep indigo sky, minimal city lights in far distance, ' +
      'no text, cinematic mood, dark tones',
  },
  {
    name: 'ゾウ',
    sub: '体高 約4m',
    skyTop: '#0a0f1a', skyBot: '#121828', stars: 30,
    prompt:
      'Dark silhouette of a lone elephant against a deep indigo night sky on the African savanna, ' +
      'stars faintly visible, minimal horizon line, very dark moody atmosphere, ' +
      'no text, wide cinematic shot',
  },
  {
    name: '東京スカイツリー',
    sub: '高さ 634m',
    skyTop: '#060a14', skyBot: '#0c1020', stars: 55,
    prompt:
      'Tokyo Skytree tower glowing faintly against a pitch-black night sky, ' +
      'distant city lights blurred below, dramatic dark atmosphere, no other tall structures, ' +
      'no text, wide cinematic composition, dark blue and black tones',
  },
  {
    name: '富士山',
    sub: '標高 3,776m',
    skyTop: '#04060f', skyBot: '#080c1c', stars: 85,
    prompt:
      'Mount Fuji dark silhouette against a star-filled night sky, ' +
      'snow cap barely visible, deep black sky, serene and grand, ' +
      'no text, wide panoramic shot, ultra-dark tones, minimalist',
  },
  {
    name: 'エベレスト',
    sub: '標高 8,849m',
    skyTop: '#030408', skyBot: '#060810', stars: 110,
    prompt:
      'Mount Everest and Himalayan peaks at extreme altitude at night, ' +
      'jet stream blowing from the summit, dark sky filled with stars, ' +
      'no text, no moon, very dark dramatic atmosphere, wide panoramic shot',
  },
  {
    name: '成層圏',
    sub: '高度 約50km',
    skyTop: '#010102', skyBot: '#03030c', stars: 140,
    prompt:
      'View from 50km altitude in the stratosphere, Earth\'s curved blue horizon glowing at the bottom, ' +
      'pitch-black space above, a tiny weather balloon silhouette, ' +
      'no text, dark space photography aesthetic, ultra-wide cinematic',
  },
  {
    name: 'ISS の軌道',
    sub: '高度 約400km',
    skyTop: '#000001', skyBot: '#020208', stars: 170,
    prompt:
      'The International Space Station silhouette against absolute black space, ' +
      'Earth\'s thin glowing limb visible at the bottom edge, solar panels spread wide, ' +
      'bright stars, no text, dramatic space photography, wide format',
  },
  {
    name: '月',
    sub: '距離 約38万km',
    skyTop: '#000000', skyBot: '#000004', stars: 200,
    prompt:
      'View from the Moon\'s barren grey surface, craters in the foreground, ' +
      'Earth floating in absolute black space above, sharp and detailed, ' +
      'no text, no astronaut, dramatic dark space photography',
  },
  {
    name: '太陽',
    sub: '距離 約1.5億km',
    skyTop: '#000000', skyBot: '#000000', stars: 220,
    prompt:
      'The Sun with brilliant white-orange corona and solar prominences against absolute black space, ' +
      'no planets visible, dramatic stellar photography, no text, ' +
      'dark space background, wide panoramic shot, vivid but surrounded by darkness',
  },
];

// ------------------------------------------------------------
// OpenAI DALL-E 3 呼び出し
// インメモリキャッシュ（ページリロードまで保持）
// sessionStorage は 5〜10MB 制限があり画像 1 枚で溢れるため使わない
// ------------------------------------------------------------
const _aiImageCache = new Map(); // layerIndex → Promise<dataUrl|null>

function fetchAIImage(layerIndex) {
  if (_aiImageCache.has(layerIndex)) return _aiImageCache.get(layerIndex);

  const apiKey = import.meta.env.OPENAI_API_KEY;
  if (!apiKey) {
    const p = Promise.resolve(null);
    _aiImageCache.set(layerIndex, p);
    return p;
  }

  const obj = SCALE_OBJECTS[Math.min(layerIndex, SCALE_OBJECTS.length - 1)];

  const promise = fetch('https://api.openai.com/v1/images/generate', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: 'dall-e-3',
      prompt: obj.prompt,
      n: 1,
      size: '1792x1024',
      response_format: 'b64_json',
      quality: 'standard',
      style: 'vivid',
    }),
  })
    .then(res => {
      if (!res.ok) return null;
      return res.json();
    })
    .then(data => {
      if (!data) return null;
      return `data:image/png;base64,${data.data[0].b64_json}`;
    })
    .catch(() => null);

  _aiImageCache.set(layerIndex, promise);
  return promise;
}

// ============================================================
// プロシージャルフォールバック描画（AI生成が届くまで表示）
// canvas: 512×256、メッシュは 16×4 なので横2倍に引き伸ばされる
// ============================================================

function rnd(min, max) { return Math.random() * (max - min) + min; }

function drawStars(ctx, w, h, count, seed) {
  const s = seed * 7919;
  for (let i = 0; i < count; i++) {
    const t = (s * (i + 1) * 0.6180339887) % 1;
    const u = (s * (i + 1) * 0.3819660112 + 0.1) % 1;
    const x = t * w;
    const y = u * h * 0.82;
    const r = ((s * i * 0.9999) % 1) * 1.2 + 0.3;
    const a = ((s * i * 0.1234) % 1) * 0.5 + 0.3;
    ctx.fillStyle = `rgba(255,255,255,${a})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawLabel(ctx, w, h, name, sub, loading = false) {
  ctx.save();
  ctx.textAlign = 'right';
  ctx.shadowColor = 'rgba(0,0,0,0.9)';
  ctx.shadowBlur = 8;
  ctx.font = 'bold 22px "Helvetica Neue", sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.fillText(name, w - 10, 28);
  ctx.font = '13px "Helvetica Neue", sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.fillText(sub, w - 10, 46);
  if (loading) {
    ctx.font = '11px sans-serif';
    ctx.fillStyle = 'rgba(255,220,100,0.5)';
    ctx.fillText('AI 生成中...', w - 10, 62);
  }
  ctx.shadowBlur = 0;
  ctx.restore();
}

// アリ
function drawAnt(ctx, w, h) {
  const gGrad = ctx.createLinearGradient(0, h - 45, 0, h);
  gGrad.addColorStop(0, '#3a2510'); gGrad.addColorStop(1, '#1e1005');
  ctx.fillStyle = gGrad; ctx.fillRect(0, h - 45, w, 45);
  for (let i = 0; i < 30; i++) {
    ctx.fillStyle = `rgba(80,50,20,${rnd(0.2, 0.5)})`;
    ctx.beginPath();
    ctx.ellipse(rnd(0, w), rnd(h - 42, h), rnd(2, 6), rnd(1, 3), rnd(0, Math.PI), 0, Math.PI * 2);
    ctx.fill();
  }
  const cx = w / 2, cy = h - 50, sc = 30;
  ctx.fillStyle = '#1a0e04';
  ctx.beginPath(); ctx.ellipse(cx, cy - sc * 0.7, sc * 0.27, sc * 0.68, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(cx, cy - sc * 1.6, sc * 0.18, sc * 0.22, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(cx, cy - sc * 2.08, sc * 0.16, sc * 0.18, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#1a0e04'; ctx.lineWidth = 2;
  for (let i = 0; i < 3; i++) {
    const py = cy - sc * (1.45 + i * 0.22), px = sc * 0.18;
    ctx.beginPath(); ctx.moveTo(cx - px, py); ctx.quadraticCurveTo(cx - px * 2.2, py + sc * 0.15, cx - px * 2.8, py + sc * 0.45); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx + px, py); ctx.quadraticCurveTo(cx + px * 2.2, py + sc * 0.15, cx + px * 2.8, py + sc * 0.45); ctx.stroke();
  }
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(cx - sc * 0.1, cy - sc * 2.22); ctx.quadraticCurveTo(cx - sc * 0.4, cy - sc * 2.88, cx - sc * 0.55, cy - sc * 2.65); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(cx + sc * 0.1, cy - sc * 2.22); ctx.quadraticCurveTo(cx + sc * 0.4, cy - sc * 2.88, cx + sc * 0.55, cy - sc * 2.65); ctx.stroke();
}

// ネコ
function drawCat(ctx, w, h) {
  const gGrad = ctx.createLinearGradient(0, h - 55, 0, h);
  gGrad.addColorStop(0, '#0d1a0a'); gGrad.addColorStop(1, '#050d04');
  ctx.fillStyle = gGrad; ctx.fillRect(0, h - 55, w, 55);
  ctx.strokeStyle = '#152510'; ctx.lineWidth = 2;
  for (let i = 0; i < 25; i++) {
    const gx = rnd(0, w), gy = h - rnd(5, 38);
    ctx.beginPath(); ctx.moveTo(gx, gy + 15); ctx.quadraticCurveTo(gx + rnd(-8, 8), gy, gx + rnd(-5, 5), gy - 12); ctx.stroke();
  }
  const cx = w / 2, cy = h - 60, sc = 85;
  ctx.fillStyle = '#1a1508';
  ctx.beginPath(); ctx.ellipse(cx, cy - sc * 0.5, sc * 0.25, sc * 0.5, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(cx - sc * 0.04, cy - sc * 1.15, sc * 0.2, sc * 0.19, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.moveTo(cx - sc * 0.2, cy - sc * 1.22); ctx.lineTo(cx - sc * 0.13, cy - sc * 1.52); ctx.lineTo(cx - sc * 0.02, cy - sc * 1.28); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(cx + sc * 0.07, cy - sc * 1.26); ctx.lineTo(cx + sc * 0.16, cy - sc * 1.48); ctx.lineTo(cx + sc * 0.14, cy - sc * 1.15); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#1a1508'; ctx.lineWidth = 8; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(cx + sc * 0.23, cy - sc * 0.12); ctx.quadraticCurveTo(cx + sc * 0.65, cy - sc * 0.05, cx + sc * 0.55, cy - sc * 0.6); ctx.stroke();
}

// ゾウ
function drawElephant(ctx, w, h) {
  const gGrad = ctx.createLinearGradient(0, h - 55, 0, h);
  gGrad.addColorStop(0, '#1a1205'); gGrad.addColorStop(1, '#0d0a03');
  ctx.fillStyle = gGrad; ctx.fillRect(0, h - 55, w, 55);
  for (const [tx, th] of [[w*0.15,55],[w*0.78,40],[w*0.92,48]]) {
    ctx.fillStyle = '#0f0b04';
    ctx.fillRect(tx - 3, h - th - 50, 6, th);
    ctx.beginPath(); ctx.ellipse(tx, h - th - 55, 20, 10, 0, 0, Math.PI * 2); ctx.fill();
  }
  const cx = w * 0.42, cy = h - 58, sc = 130;
  ctx.fillStyle = '#111111';
  ctx.beginPath(); ctx.ellipse(cx, cy - sc * 0.5, sc * 0.32, sc * 0.48, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(cx + sc * 0.34, cy - sc * 0.68, sc * 0.22, sc * 0.2, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(cx + sc * 0.42, cy - sc * 0.68, sc * 0.16, sc * 0.24, -0.4, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#111111'; ctx.lineWidth = 14; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(cx + sc * 0.5, cy - sc * 0.56); ctx.quadraticCurveTo(cx + sc * 0.72, cy - sc * 0.32, cx + sc * 0.62, cy - sc * 0.04); ctx.stroke();
  ctx.strokeStyle = '#111111'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(cx + sc * 0.52, cy - sc * 0.53); ctx.quadraticCurveTo(cx + sc * 0.78, cy - sc * 0.44, cx + sc * 0.74, cy - sc * 0.24); ctx.stroke();
  ctx.fillStyle = '#111111';
  for (const lx of [-0.22, -0.06, 0.1, 0.26]) {
    ctx.beginPath(); ctx.roundRect(cx + lx * sc - sc * 0.07, cy - sc * 0.08, sc * 0.13, sc * 0.1, 4); ctx.fill();
  }
}

// 東京スカイツリー
function drawSkytree(ctx, w, h) {
  const skylineY = h - 28;
  for (let b = 0; b < 18; b++) {
    const bw = rnd(18, 42), bh = rnd(12, 45), bx = (b * 31 + 5) % (w - 10);
    ctx.fillStyle = ['#0a0a12','#0c0c18','#080810'][b % 3];
    ctx.fillRect(bx, skylineY - bh, bw, bh + 30);
    for (let wy = 0; wy < bh; wy += 8) {
      for (let wx = 3; wx < bw - 3; wx += 7) {
        if (Math.random() > 0.45) { ctx.fillStyle = `rgba(255,230,150,${rnd(0.15,0.35)})`; ctx.fillRect(bx + wx, skylineY - bh + wy + 2, 4, 4); }
      }
    }
  }
  const tx = w * 0.5, ground = h - 26, tH = h * 0.86;
  const baseW = 70;
  ctx.fillStyle = '#101018';
  ctx.beginPath(); ctx.moveTo(tx - baseW, ground); ctx.lineTo(tx - 4, ground - tH * 0.38); ctx.lineTo(tx + 4, ground - tH * 0.38); ctx.lineTo(tx + baseW, ground); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#0e0e18'; ctx.lineWidth = 6;
  ctx.beginPath(); ctx.moveTo(tx - baseW * 0.55, ground); ctx.lineTo(tx - 3, ground - tH * 0.38); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(tx + baseW * 0.55, ground); ctx.lineTo(tx + 3, ground - tH * 0.38); ctx.stroke();
  ctx.fillStyle = '#131320';
  ctx.beginPath(); ctx.moveTo(tx - 4, ground - tH * 0.38); ctx.lineTo(tx - 2.5, ground - tH * 0.68); ctx.lineTo(tx + 2.5, ground - tH * 0.68); ctx.lineTo(tx + 4, ground - tH * 0.38); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.ellipse(tx, ground - tH * 0.57, 16, 6, 0, 0, Math.PI * 2); ctx.fillStyle = '#14141e'; ctx.fill();
  ctx.beginPath(); ctx.ellipse(tx, ground - tH * 0.69, 10, 4, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#131320'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(tx, ground - tH * 0.68); ctx.lineTo(tx, ground - tH * 1.06); ctx.stroke();
  for (const ly of [0.15,0.28,0.42,0.55,0.70,0.85]) {
    ctx.fillStyle = 'rgba(255,160,60,0.5)'; ctx.beginPath(); ctx.arc(tx, ground - tH * ly, 2, 0, Math.PI * 2); ctx.fill();
  }
}

// 富士山
function drawFuji(ctx, w, h) {
  const ground = h - 3, px = w / 2, py = h * 0.07;
  const hazeGrad = ctx.createLinearGradient(0, h * 0.55, 0, ground);
  hazeGrad.addColorStop(0, 'rgba(15,15,30,0)'); hazeGrad.addColorStop(1, 'rgba(10,10,22,0.55)');
  ctx.fillStyle = hazeGrad; ctx.fillRect(0, h * 0.55, w, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(-10, ground); ctx.lineTo(px - w * 0.44, ground);
  ctx.quadraticCurveTo(px - w * 0.32, ground - 22, px - w * 0.2, ground - h * 0.32);
  ctx.quadraticCurveTo(px - w * 0.08, py + 30, px, py);
  ctx.quadraticCurveTo(px + w * 0.08, py + 30, px + w * 0.2, ground - h * 0.32);
  ctx.quadraticCurveTo(px + w * 0.32, ground - 22, px + w * 0.44, ground);
  ctx.lineTo(w + 10, ground); ctx.closePath(); ctx.fillStyle = '#151525'; ctx.fill();
  ctx.beginPath();
  ctx.moveTo(px, py); ctx.lineTo(px - 52, py + 38);
  ctx.quadraticCurveTo(px - 24, py + 30, px, py + 34);
  ctx.quadraticCurveTo(px + 24, py + 30, px + 52, py + 38);
  ctx.closePath(); ctx.fillStyle = '#1e1e30'; ctx.fill();
}

// エベレスト
function drawEverest(ctx, w, h) {
  const ground = h + 8;
  const drawRange = (peaks, color) => {
    ctx.beginPath(); ctx.moveTo(-10, ground);
    for (const [px, py, pl, pr] of peaks) { ctx.lineTo(px - pl, ground); ctx.lineTo(px, py); ctx.lineTo(px + pr, ground); }
    ctx.lineTo(w + 10, ground); ctx.closePath(); ctx.fillStyle = color; ctx.fill();
  };
  drawRange([[w*0.12,h*0.42,w*0.1,w*0.09],[w*0.35,h*0.28,w*0.14,w*0.12],[w*0.65,h*0.22,w*0.13,w*0.11],[w*0.85,h*0.38,w*0.1,w*0.08]], '#0a0a12');
  drawRange([[w*0.22,h*0.55,w*0.12,w*0.1],[w*0.5,h*0.04,w*0.18,w*0.16],[w*0.75,h*0.42,w*0.12,w*0.1]], '#0e0e1a');
  const ex = w * 0.5, ey = h * 0.04;
  ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(ex - 50, ey + 42); ctx.quadraticCurveTo(ex - 20, ey + 32, ex, ey + 36); ctx.quadraticCurveTo(ex + 20, ey + 32, ex + 50, ey + 42); ctx.closePath(); ctx.fillStyle = '#161625'; ctx.fill();
  ctx.strokeStyle = 'rgba(200,200,220,0.12)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(ex + 48, ey + 20); ctx.quadraticCurveTo(ex + 100, ey + 8, ex + 170, ey + 25); ctx.stroke();
}

// 成層圏
function drawStratosphere(ctx, w, h) {
  ctx.fillStyle = '#060a14';
  ctx.beginPath(); ctx.arc(w / 2, h + 130, 300, Math.PI, Math.PI * 2); ctx.fill();
  const atmGrad = ctx.createRadialGradient(w/2, h+130, 290, w/2, h+130, 330);
  atmGrad.addColorStop(0, 'rgba(20,80,160,0.55)'); atmGrad.addColorStop(1, 'rgba(0,20,60,0)');
  ctx.fillStyle = atmGrad; ctx.beginPath(); ctx.arc(w / 2, h + 130, 330, Math.PI, Math.PI * 2); ctx.fill();
  for (let c = 0; c < 6; c++) {
    ctx.fillStyle = `rgba(10,15,30,${rnd(0.3,0.55)})`;
    ctx.beginPath(); ctx.ellipse(rnd(0,w), h * 0.78 + rnd(-8,8), rnd(35,70), rnd(6,12), 0, 0, Math.PI * 2); ctx.fill();
  }
  const bx = w * 0.3, by = h * 0.3;
  ctx.fillStyle = '#0a0a1a';
  ctx.beginPath(); ctx.ellipse(bx, by, 12, 16, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillRect(bx - 6, by + 18, 12, 7);
  ctx.strokeStyle = '#0a0a1a'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(bx-5, by+15); ctx.lineTo(bx-5, by+18); ctx.moveTo(bx+5, by+15); ctx.lineTo(bx+5, by+18); ctx.stroke();
}

// ISS
function drawISS(ctx, w, h) {
  const atmGrad = ctx.createLinearGradient(0, h * 0.7, 0, h);
  atmGrad.addColorStop(0, 'rgba(5,20,60,0)'); atmGrad.addColorStop(0.6, 'rgba(8,25,70,0.45)'); atmGrad.addColorStop(1, 'rgba(5,15,45,0.8)');
  ctx.fillStyle = atmGrad; ctx.beginPath(); ctx.arc(w/2, h+200, 440, Math.PI, Math.PI*2); ctx.fill();
  ctx.fillStyle = '#050a18'; ctx.beginPath(); ctx.arc(w/2, h+200, 428, Math.PI, Math.PI*2); ctx.fill();
  const ix = w/2, iy = h*0.35, issW = 100;
  ctx.fillStyle = '#181828'; ctx.fillRect(ix-22, iy-7, 44, 14);
  ctx.fillStyle = '#101020'; ctx.fillRect(ix-issW/2, iy-3, issW, 6);
  ctx.fillStyle = '#0c0c1c';
  ctx.fillRect(ix-issW/2-38, iy-9, 32, 7); ctx.fillRect(ix-issW/2-38, iy+2, 32, 7);
  ctx.fillRect(ix+issW/2+6, iy-9, 32, 7); ctx.fillRect(ix+issW/2+6, iy+2, 32, 7);
  ctx.fillStyle = '#121222'; ctx.fillRect(ix-8, iy-24, 16, 17); ctx.fillRect(ix-8, iy+7, 16, 17);
}

// 月
function drawMoon(ctx, w, h) {
  const mx = w*0.55, my = h*0.45, mr = h*0.3;
  ctx.fillStyle = '#131320'; ctx.beginPath(); ctx.arc(mx, my, mr, 0, Math.PI*2); ctx.fill();
  const craters = [
    {rx:-0.32,ry:-0.1,rr:0.19},{rx:0.1,ry:0.28,rr:0.14},{rx:0.28,ry:-0.22,rr:0.09},
    {rx:-0.1,ry:0.22,rr:0.07},{rx:-0.38,ry:0.28,rr:0.11},{rx:0.22,ry:-0.38,rr:0.08},
    {rx:0.4,ry:0.2,rr:0.06},
  ];
  for (const c of craters) {
    ctx.fillStyle = 'rgba(5,5,12,0.65)'; ctx.beginPath(); ctx.arc(mx+c.rx*mr, my+c.ry*mr, c.rr*mr, 0, Math.PI*2); ctx.fill();
    ctx.strokeStyle = 'rgba(30,30,45,0.7)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(mx+c.rx*mr, my+c.ry*mr, c.rr*mr, 0, Math.PI*2); ctx.stroke();
  }
  const ex = w*0.15, ey = h*0.22, er = h*0.09;
  ctx.fillStyle = '#06101e'; ctx.beginPath(); ctx.arc(ex, ey, er, 0, Math.PI*2); ctx.fill();
  const earthGlow = ctx.createRadialGradient(ex, ey, er*0.9, ex, ey, er*1.15);
  earthGlow.addColorStop(0, 'rgba(10,50,120,0.3)'); earthGlow.addColorStop(1, 'rgba(5,20,60,0)');
  ctx.fillStyle = earthGlow; ctx.beginPath(); ctx.arc(ex, ey, er*1.15, 0, Math.PI*2); ctx.fill();
}

// 太陽
function drawSun(ctx, w, h) {
  const sx = w/2, sy = h*0.52, sr = h*0.27;
  for (let i = 4; i >= 0; i--) {
    const rad = sr*(1.3+i*0.45);
    const cg = ctx.createRadialGradient(sx, sy, sr, sx, sy, rad);
    cg.addColorStop(0, `rgba(255,200,80,${0.18-i*0.03})`); cg.addColorStop(0.5, `rgba(255,120,20,${0.06-i*0.01})`); cg.addColorStop(1, 'rgba(255,60,0,0)');
    ctx.fillStyle = cg; ctx.beginPath(); ctx.arc(sx, sy, rad, 0, Math.PI*2); ctx.fill();
  }
  const sg = ctx.createRadialGradient(sx-sr*0.1, sy-sr*0.1, 0, sx, sy, sr);
  sg.addColorStop(0, '#1a0f00'); sg.addColorStop(1, '#0d0800');
  ctx.fillStyle = sg; ctx.beginPath(); ctx.arc(sx, sy, sr, 0, Math.PI*2); ctx.fill();
  for (const s of [{rx:0.22,ry:0.1},{rx:-0.3,ry:-0.15},{rx:0.08,ry:-0.3}]) {
    ctx.fillStyle = '#090500'; ctx.beginPath(); ctx.ellipse(sx+s.rx*sr*0.5, sy+s.ry*sr, sr*0.06*0.5, sr*0.06, 0, 0, Math.PI*2); ctx.fill();
  }
  ctx.strokeStyle = 'rgba(20,5,0,0.7)'; ctx.lineWidth = 5; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(sx+sr*0.52, sy-sr*0.1); ctx.quadraticCurveTo(sx+sr*0.67, sy-sr*0.45, sx+sr*0.57, sy-sr*0.7); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(sx-sr*0.5, sy+sr*0.2); ctx.quadraticCurveTo(sx-sr*0.65, sy+sr*0.5, sx-sr*0.55, sy+sr*0.75); ctx.stroke();
}

const FALLBACK_DRAW_FNS = [drawAnt, drawCat, drawElephant, drawSkytree, drawFuji, drawEverest, drawStratosphere, drawISS, drawMoon, drawSun];

/** プロシージャルキャンバスを作成してテクスチャを返す */
function buildFallbackTexture(layerIndex) {
  const W = 512, H = 256;
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  const obj = SCALE_OBJECTS[Math.min(layerIndex, SCALE_OBJECTS.length - 1)];

  const skyGrad = ctx.createLinearGradient(0, 0, 0, H);
  skyGrad.addColorStop(0, obj.skyTop); skyGrad.addColorStop(1, obj.skyBot);
  ctx.fillStyle = skyGrad; ctx.fillRect(0, 0, W, H);

  drawStars(ctx, W, H, obj.stars, layerIndex + 1);

  ctx.save();
  const fnIdx = Math.min(layerIndex, FALLBACK_DRAW_FNS.length - 1);
  FALLBACK_DRAW_FNS[fnIdx](ctx, W, H);
  ctx.restore();

  const hasKey = !!import.meta.env.OPENAI_API_KEY;
  drawLabel(ctx, W, H, obj.name, obj.sub, hasKey);

  return { canvas, texture: new THREE.CanvasTexture(canvas) };
}

// ============================================================
// BackgroundLayer クラス
// ============================================================
export class BackgroundLayer {
  /**
   * @param {THREE.Scene} scene
   */
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.name = 'background-layer';
    this.group.position.set(0, 0, -6);
    this.scene.add(this.group);
    this.time = 0;
    this.panels = [];

    this._createStarfield();
  }

  _createStarfield() {
    const W = 512, H = 512;
    const canvas = document.createElement('canvas');
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext('2d');
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#08081a'); grad.addColorStop(0.5, '#111128'); grad.addColorStop(1, '#181830');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < 220; i++) {
      const x = Math.random()*W, y = Math.random()*H, r = Math.random()*1.5+0.3, a = Math.random()*0.6+0.2;
      ctx.fillStyle = `rgba(255,255,255,${a})`; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI*2); ctx.fill();
    }
    const texture = new THREE.CanvasTexture(canvas);
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(26, 26),
      new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide }),
    );
    mesh.position.set(0, 10, -4);
    this.group.add(mesh);
  }

  /**
   * 段が成功するたびに呼ばれる
   * @param {number} layerIndex  0始まりの段インデックス
   * @param {number} towerHeight 現在の塔の高さ（3D単位）
   */
  onLayerAdded(layerIndex, towerHeight) {
    // 1. プロシージャル描画をすぐ表示
    const { texture } = buildFallbackTexture(layerIndex);

    const geo = new THREE.PlaneGeometry(16, 4);
    const mat = new THREE.MeshBasicMaterial({
      map: texture,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(0, towerHeight * 0.8 + 1, 0);
    mesh.userData.baseY = mesh.position.y;
    mesh.userData.index = layerIndex;
    this.group.add(mesh);
    this.panels.push(mesh);

    // 2. DALL-E 3 で非同期生成、届いたらテクスチャ差し替え
    fetchAIImage(layerIndex)
      .then(dataUrl => {
        if (!dataUrl) return;
        const img = new Image();
        img.onload = () => {
          texture.image = img;
          texture.needsUpdate = true;
        };
        img.src = dataUrl;
      })
      .catch(() => { /* AI失敗 → プロシージャルのまま */ });
  }

  /**
   * 毎フレーム呼ばれる
   */
  update(dt) {
    this.time += dt;
    for (const panel of this.panels) {
      const i = panel.userData.index;
      panel.position.y = panel.userData.baseY + Math.sin(this.time * 0.3 + i * 1.5) * 0.08;
    }
  }

  /**
   * リセット時に呼ばれる
   */
  reset() {
    while (this.group.children.length > 0) {
      const child = this.group.children[0];
      this.group.remove(child);
      if (child.geometry) child.geometry.dispose();
      if (child.material) {
        if (child.material.map) child.material.map.dispose();
        child.material.dispose();
      }
    }
    this.panels = [];
    this._createStarfield();
  }
}
