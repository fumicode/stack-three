import * as THREE from 'three';

/**
 * 背景レイヤー — AI生成画像を段ごとに積み重ねて表示する
 *
 * このファイルが背景の全責任を持つ。
 * 他のファイルとのインターフェースは以下の2つだけ:
 *
 *   1. constructor(scene) — Three.jsシーンを受け取って初期化
 *   2. onLayerAdded(layerIndex, towerHeight) — 段が成功するたびに呼ばれる
 *
 * 自由にこのファイル内を改造してOK。
 * scene に追加したオブジェクトは自動的に描画される。
 */
export class BackgroundLayer {
  /**
   * @param {THREE.Scene} scene — Three.jsシーン。ここにメッシュを追加すれば描画される
   */
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.name = 'background-layer';
    // 塔の後ろに配置
    this.group.position.set(0, 0, -6);
    this.scene.add(this.group);
    this.time = 0;
    this.panels = [];

    // 初期背景: 薄い星空風パネル
    this._createStarfield();
  }

  _createStarfield() {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');

    // グラデーション空
    const grad = ctx.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0, '#0a0a1a');
    grad.addColorStop(0.5, '#151530');
    grad.addColorStop(1, '#1a1a2e');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);

    // 星
    for (let i = 0; i < 200; i++) {
      const x = Math.random() * 512;
      const y = Math.random() * 512;
      const r = Math.random() * 1.5 + 0.3;
      const a = Math.random() * 0.6 + 0.2;
      ctx.fillStyle = `rgba(255, 255, 255, ${a})`;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    const texture = new THREE.CanvasTexture(canvas);
    const geo = new THREE.PlaneGeometry(24, 24);
    const mat = new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(0, 10, -4);
    this.group.add(mesh);
  }

  /**
   * 段ごとにプロシージャル画像パネルを追加（仮実装）
   */
  onLayerAdded(layerIndex, towerHeight) {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');

    // レイヤーごとに色相を変える
    const hue = (layerIndex * 65 + 200) % 360;

    // 抽象的な風景風グラデーション
    const grad = ctx.createLinearGradient(0, 0, 512, 256);
    grad.addColorStop(0, `hsla(${hue}, 40%, 15%, 0.9)`);
    grad.addColorStop(0.5, `hsla(${(hue + 30) % 360}, 50%, 25%, 0.8)`);
    grad.addColorStop(1, `hsla(${(hue + 60) % 360}, 40%, 18%, 0.9)`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 256);

    // 山のようなシルエット
    ctx.fillStyle = `hsla(${hue}, 30%, 10%, 0.7)`;
    ctx.beginPath();
    ctx.moveTo(0, 256);
    const seed = layerIndex * 77.7;
    for (let x = 0; x <= 512; x += 4) {
      const y = 140
        + Math.sin(x * 0.015 + seed) * 40
        + Math.sin(x * 0.04 + seed * 1.3) * 20
        + Math.sin(x * 0.08 + seed * 0.7) * 10;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(512, 256);
    ctx.closePath();
    ctx.fill();

    // 光の粒子
    for (let i = 0; i < 30; i++) {
      const x = Math.random() * 512;
      const y = Math.random() * 150 + 20;
      const r = Math.random() * 3 + 1;
      ctx.fillStyle = `hsla(${(hue + 120) % 360}, 70%, 70%, ${Math.random() * 0.4 + 0.1})`;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    const texture = new THREE.CanvasTexture(canvas);
    const width = 16;
    const height = 4;
    const geo = new THREE.PlaneGeometry(width, height);
    const mat = new THREE.MeshBasicMaterial({
      map: texture,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(0, towerHeight * 0.8 + 1, 0);
    mesh.userData.baseY = mesh.position.y;
    mesh.userData.index = layerIndex;
    this.group.add(mesh);
    this.panels.push(mesh);
  }

  /**
   * 毎フレーム呼ばれる（アニメーションしたい場合に使う）
   */
  update(dt) {
    this.time += dt;
    // パネルをゆっくり揺らす
    for (const panel of this.panels) {
      const i = panel.userData.index;
      panel.position.y = panel.userData.baseY + Math.sin(this.time * 0.3 + i * 1.5) * 0.08;
    }
  }

  /**
   * ゲームリセット時に呼ばれる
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
    // 星空を再生成
    this._createStarfield();
  }
}
