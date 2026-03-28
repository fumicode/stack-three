import * as THREE from 'three';

// ============================================================
// 段ごとのスケール定義（何を表示するかは AI が決める）
// ============================================================
const SCALE_LEVELS = [
  { scale: '約4m',            hint: '二階建て家屋ほどの高さ' },
  { scale: '約634m',          hint: '超高層建築スケール' },
  { scale: '約3,776m',        hint: '高山スケール' },
  { scale: '約8,849m',        hint: '地球最高地点スケール' },
  { scale: '約50km',          hint: '成層圏・大気圏上層部' },
  { scale: '約400km',         hint: '宇宙ステーション軌道高度' },
  { scale: '約38万km',        hint: '地球から月までの距離' },
  { scale: '約1億5000万km',   hint: '地球から太陽までの距離' },
];

// ============================================================
// AI 生成（GPT-4o mini → DALL-E 3）
// ============================================================

/** Promise キャッシュ：重複リクエストを防ぐ */
const _cache = new Map(); // cacheIdx → Promise

/**
 * 解決済みキャッシュ：Image オブジェクトまで含む
 * onLayerAdded 時に同期的に参照して即表示できる
 */
const _ready = new Map(); // cacheIdx → { nameJa, sizeLabel, img: HTMLImageElement }

async function _generate(cacheIdx) {
  const apiKey = import.meta.env.OPENAI_API_KEY;
  if (!apiKey) return null;

  const level = SCALE_LEVELS[cacheIdx];

  // --- Step 1: GPT-4o mini でオブジェクト＋プロンプトを生成 ---
  const chatRes = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: 'gpt-4o-mini',
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content:
            'あなたは宇宙・自然・建築・生物に詳しいゲーム演出担当AIです。' +
            '指定されたスケールを象徴する印象的なオブジェクトを1つ選び、JSONで回答してください。',
        },
        {
          role: 'user',
          content:
            `スケール: ${level.scale}（${level.hint}）\n\n` +
            '下記JSON形式のみで回答（マークダウン不要）:\n' +
            '{\n' +
            '  "nameJa": "日本語の名称（10文字以内）",\n' +
            '  "sizeLabel": "サイズの簡潔な説明（日本語・20文字以内）",\n' +
            '  "dallePrompt": "DALL-E 3 用の英語プロンプト（' +
            '暗くシネマティックな雰囲気、テキスト禁止、' +
            'dark cinematic / ultra-dark atmosphere / no text を必ず含む、100文字以内）"\n' +
            '}',
        },
      ],
      max_tokens: 300,
    }),
  });

  if (!chatRes.ok) return null;
  const chatData = await chatRes.json();

  let info;
  try {
    info = JSON.parse(chatData.choices[0].message.content);
  } catch {
    return null;
  }

  // --- Step 2: DALL-E 3 で画像生成 ---
  const imgRes = await fetch('https://api.openai.com/v1/images/generations', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: 'dall-e-3',
      prompt: info.dallePrompt,
      n: 1,
      size: '1792x1024',
      response_format: 'b64_json',
      quality: 'standard',
      style: 'vivid',
    }),
  });

  if (!imgRes.ok) return null;
  const imgData = await imgRes.json();

  return {
    nameJa: info.nameJa,
    sizeLabel: info.sizeLabel,
    dataUrl: `data:image/png;base64,${imgData.data[0].b64_json}`,
  };
}

/**
 * 指定 layer の生成を開始（または既存 Promise を返す）。
 * 解決後は Image まで読み込んで _ready に格納する。
 * @param {number} layerIndex
 */
function generateLayerContent(layerIndex) {
  const cacheIdx = Math.min(layerIndex, SCALE_LEVELS.length - 1);
  if (_cache.has(cacheIdx)) return _cache.get(cacheIdx);

  const p = _generate(cacheIdx)
    .then(result => {
      if (!result) return null;
      // Image を事前ロードして _ready に格納
      return new Promise(resolve => {
        const img = new Image();
        img.onload = () => {
          _ready.set(cacheIdx, { nameJa: result.nameJa, sizeLabel: result.sizeLabel, img });
          resolve(result);
        };
        img.onerror = () => resolve(null);
        img.src = result.dataUrl;
      });
    })
    .catch(() => null);

  _cache.set(cacheIdx, p);
  return p;
}

// ============================================================
// キャンバス描画ユーティリティ
// ============================================================
function drawStars(ctx, w, h, count, seed) {
  const s = seed * 7919;
  for (let i = 0; i < count; i++) {
    const x = ((s * (i + 1) * 0.6180339887) % 1) * w;
    const y = ((s * (i + 1) * 0.3819660112 + 0.1) % 1) * h * 0.88;
    const r = ((s * i * 0.9999) % 1) * 1.2 + 0.3;
    const a = ((s * i * 0.1234) % 1) * 0.5 + 0.3;
    ctx.fillStyle = `rgba(255,255,255,${a})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawLabel(ctx, w, _h, name, sub) {
  ctx.save();
  ctx.textAlign = 'right';
  ctx.shadowColor = 'rgba(0,0,0,0.95)';
  ctx.shadowBlur = 10;
  ctx.font = 'bold 22px "Helvetica Neue", sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.93)';
  ctx.fillText(name, w - 12, 30);
  ctx.font = '13px "Helvetica Neue", sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.fillText(sub, w - 12, 48);
  ctx.shadowBlur = 0;
  ctx.restore();
}

/** 生成待ち状態 */
function paintLoading(ctx, W, H, layerIndex, statusMsg) {
  ctx.clearRect(0, 0, W, H);
  const depthFactor = Math.min(layerIndex, 7) / 7;
  const topL = Math.round(8 - depthFactor * 8);
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, `rgb(${topL},${topL},${topL + 16})`);
  grad.addColorStop(1, `rgb(${topL + 4},${topL + 4},${topL + 28})`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
  drawStars(ctx, W, H, 20 + layerIndex * 18, layerIndex + 1);
  const level = SCALE_LEVELS[Math.min(layerIndex, SCALE_LEVELS.length - 1)];
  ctx.save();
  ctx.textAlign = 'right';
  ctx.shadowColor = 'rgba(0,0,0,0.9)';
  ctx.shadowBlur = 8;
  ctx.font = 'bold 20px "Helvetica Neue", sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  ctx.fillText(`第 ${layerIndex + 1} 段`, W - 12, 30);
  ctx.font = '13px "Helvetica Neue", sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.38)';
  ctx.fillText(level.scale, W - 12, 48);
  ctx.fillStyle = 'rgba(255,210,80,0.55)';
  ctx.fillText(statusMsg, W - 12, 64);
  ctx.shadowBlur = 0;
  ctx.restore();
}

/** AI 画像 + ラベル */
function paintAIResult(ctx, W, H, img, nameJa, sizeLabel) {
  ctx.clearRect(0, 0, W, H);
  ctx.drawImage(img, 0, 0, W, H);
  const labelGrad = ctx.createLinearGradient(0, 0, 0, 75);
  labelGrad.addColorStop(0, 'rgba(0,0,0,0.55)');
  labelGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = labelGrad;
  ctx.fillRect(0, 0, W, 75);
  drawLabel(ctx, W, H, nameJa, sizeLabel);
}

// ============================================================
// BackgroundLayer クラス
// ============================================================
export class BackgroundLayer {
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
    grad.addColorStop(0, '#08081a');
    grad.addColorStop(0.5, '#101026');
    grad.addColorStop(1, '#181832');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < 230; i++) {
      const x = Math.random() * W;
      const y = Math.random() * H;
      const r = Math.random() * 1.5 + 0.3;
      const a = Math.random() * 0.6 + 0.2;
      ctx.fillStyle = `rgba(255,255,255,${a})`;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(26, 26),
      new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(canvas), side: THREE.DoubleSide }),
    );
    mesh.position.set(0, 10, -4);
    this.group.add(mesh);
  }

  /**
   * 指定 layer の画像生成を事前に開始する。
   * game.js の startClayPhase() から呼ばれ、
   * プレイヤーが粘土操作をしている間にバックグラウンド生成が走る。
   * @param {number} layerIndex
   */
  prefetch(layerIndex) {
    generateLayerContent(layerIndex);
  }

  /**
   * 段が成功するたびに呼ばれる
   * @param {number} layerIndex  0始まりの段インデックス
   * @param {number} towerHeight 現在の塔の高さ（3D単位）
   */
  onLayerAdded(layerIndex, towerHeight) {
    const W = 512, H = 256;
    const canvas = document.createElement('canvas');
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext('2d');

    const texture = new THREE.CanvasTexture(canvas);
    const geo = new THREE.PlaneGeometry(16, 4);
    const mat = new THREE.MeshBasicMaterial({
      map: texture, transparent: true, opacity: 0.88, side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(0, towerHeight * 0.8 + 1, 0);
    mesh.userData.baseY = mesh.position.y;
    mesh.userData.index = layerIndex;
    this.group.add(mesh);
    this.panels.push(mesh);

    // 次の layer の先読みを開始（プレイヤーが次の粘土操作をしている間に生成）
    generateLayerContent(layerIndex + 1);

    const cacheIdx = Math.min(layerIndex, SCALE_LEVELS.length - 1);
    const readyNow = _ready.get(cacheIdx);

    if (readyNow) {
      // 既に Image まで準備済み → 即座に表示
      paintAIResult(ctx, W, H, readyNow.img, readyNow.nameJa, readyNow.sizeLabel);
      texture.needsUpdate = true;
    } else {
      // まだ生成中 → ローディング表示して到着後に差し替え
      paintLoading(ctx, W, H, layerIndex, 'AI 生成中...');
      texture.needsUpdate = true;

      generateLayerContent(layerIndex)
        .then(() => {
          const r = _ready.get(cacheIdx);
          if (r) {
            paintAIResult(ctx, W, H, r.img, r.nameJa, r.sizeLabel);
          } else {
            paintLoading(ctx, W, H, layerIndex, '生成失敗（APIキーを確認）');
          }
          texture.needsUpdate = true;
        })
        .catch(() => {
          paintLoading(ctx, W, H, layerIndex, '生成エラー');
          texture.needsUpdate = true;
        });
    }
  }

  /** 毎フレーム呼ばれる */
  update(dt) {
    this.time += dt;
    for (const panel of this.panels) {
      const i = panel.userData.index;
      panel.position.y = panel.userData.baseY + Math.sin(this.time * 0.3 + i * 1.5) * 0.08;
    }
  }

  /** リセット時に呼ばれる */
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
    // キャッシュをクリアして layer 0 の先読みを即座に開始
    _cache.clear();
    _ready.clear();
    generateLayerContent(0);
    this._createStarfield();
  }
}
