import { Phase } from './game.js';
import { getClaySize, extendLine, REGION_COLORS } from './clay.js';

export class UI {
  constructor(game) {
    this.game = game;
    this.overlay = document.getElementById('ui-overlay');
    this.clayOverlay = document.getElementById('clay-overlay');
    this.hud = document.getElementById('hud');

    this.currentPhaseUI = null;
    this.game.onPhaseChange = (phase) => this.onPhaseChange(phase);

    // Debug skip button (hidden, bottom-right)
    this._createDebugButton();

    // Initial render
    this.showStartScreen();
  }

  _createDebugButton() {
    const btn = document.createElement('button');
    btn.id = 'debug-skip-btn';
    btn.textContent = '⚙';
    btn.style.cssText = `
      position: fixed; bottom: 8px; right: 8px; z-index: 100;
      width: 32px; height: 32px; font-size: 14px;
      background: transparent; border: none; color: #fff2;
      cursor: pointer; opacity: 0.15; pointer-events: auto;
    `;
    btn.addEventListener('click', () => {
      if (this.game.phase === Phase.CLAY_SPLIT) {
        this.game.debugSkipToEqualPillars();
      }
    });
    document.body.appendChild(btn);
  }

  onPhaseChange(phase) {
    this.clearOverlay();
    switch (phase) {
      case Phase.START: this.showStartScreen(); break;
      case Phase.CLAY_SPLIT: this.showClaySplit(); break;
      case Phase.PILLAR_ANIM: this.showPillarAnim(); break;
      case Phase.PILLAR_PLACE: this.showPillarPlace(); break;
      case Phase.PHYSICS_SIM: this.showPhysicsSim(); break;
      case Phase.SUCCESS: this.showSuccess(); break;
      case Phase.GAMEOVER: this.showGameOver(); break;
    }
  }

  clearOverlay() {
    this.overlay.innerHTML = '';
    this.clayOverlay.innerHTML = '';
    this.clayOverlay.style.display = 'none';
  }

  updateHud() {
    if (this.game.phase === Phase.START) {
      this.hud.innerHTML = '';
    } else {
      this.hud.innerHTML = `レベル: ${this.game.level} &nbsp; スコア: ${this.game.score}`;
    }
  }

  update(dt) {
    this.updateHud();

    // Update pillar place confirm button visibility
    if (this.game.phase === Phase.PILLAR_PLACE) {
      const btn = document.getElementById('confirm-test-btn');
      if (btn && this.game.pillarPlacer) {
        btn.style.display = this.game.pillarPlacer.allPlaced() ? 'block' : 'none';
      }
    }
  }

  // ============================================================
  // Start Screen
  // ============================================================
  showStartScreen() {
    this.overlay.innerHTML = `
      <div style="
        display: flex; flex-direction: column; align-items: center; justify-content: center;
        height: 100%; text-align: center;
      ">
        <h1 style="font-size: 64px; color: #ff8855; margin-bottom: 16px; text-shadow: 0 0 40px #ff885544;">
          Stack Three
        </h1>
        <p style="font-size: 18px; color: #aab; margin-bottom: 8px;">
          粘土を分割して、柱を立て、バランスよく積み上げよう！
        </p>
        <div style="color: #778; font-size: 14px; margin: 20px 0 30px; line-height: 2;">
          1. ランダムな粘土図形を2本の線で3つに分割<br>
          2. 分割された面積が柱の高さになる<br>
          3. 3本の柱を台の上に配置<br>
          4. バランスが取れれば次のレベルへ！
        </div>
        <button id="start-btn" style="
          padding: 14px 48px; font-size: 22px; font-weight: bold;
          background: linear-gradient(180deg, #ff6633, #cc4411);
          border: 2px solid #ffaa77; border-radius: 12px;
          color: white; cursor: pointer;
          transition: transform 0.1s;
        ">スタート</button>
      </div>
    `;
    document.getElementById('start-btn').addEventListener('click', () => {
      this.game.startGame();
    });
  }

  // ============================================================
  // Clay Split Screen
  // ============================================================
  showClaySplit() {
    this.clayOverlay.style.display = 'flex';
    this.clayOverlay.style.flexDirection = 'column';
    this.clayOverlay.style.alignItems = 'center';
    this.clayOverlay.style.justifyContent = 'center';
    this.clayOverlay.style.background = 'rgba(20, 20, 40, 0.95)';

    const CLAY_SIZE = getClaySize();

    this.clayOverlay.innerHTML = `
      <p id="clay-instruction" style="font-size: 18px; color: #ccd; margin-bottom: 16px;">
        線を描いて粘土を3つに分割してください（0/2本）
      </p>
      <div style="position: relative; display: inline-block;">
        <canvas id="clay-canvas" width="${CLAY_SIZE}" height="${CLAY_SIZE}"
          style="border-radius: 8px; cursor: crosshair; border: 2px solid #555;"></canvas>
        <canvas id="clay-draw" width="${CLAY_SIZE}" height="${CLAY_SIZE}"
          style="position: absolute; top: 0; left: 0; border-radius: 8px; pointer-events: none;"></canvas>
      </div>
      <div id="clay-info" style="margin-top: 12px; display: flex; gap: 20px;"></div>
      <div style="margin-top: 16px; display: flex; gap: 12px;">
        <button id="clay-reset-btn" style="
          padding: 10px 24px; font-size: 16px;
          background: #555; border: 1px solid #777; border-radius: 8px;
          color: white; cursor: pointer; display: none;
        ">やり直し</button>
        <button id="clay-confirm-btn" style="
          padding: 10px 32px; font-size: 18px; font-weight: bold;
          background: linear-gradient(180deg, #ff6633, #cc4411);
          border: 2px solid #ffaa77; border-radius: 8px;
          color: white; cursor: pointer; display: none;
        ">決定</button>
      </div>
    `;

    const clayCanvas = document.getElementById('clay-canvas');
    const clayCtx = clayCanvas.getContext('2d');
    const drawCanvas = document.getElementById('clay-draw');
    const drawCtx = drawCanvas.getContext('2d');

    // Draw the clay shape
    clayCtx.drawImage(this.game.clayCanvas, 0, 0);

    let drawing = false;
    let startPoint = null;

    const redrawLines = () => {
      drawCtx.clearRect(0, 0, CLAY_SIZE, CLAY_SIZE);
      // Draw existing lines
      drawCtx.strokeStyle = '#ff4444';
      drawCtx.lineWidth = 3;
      for (const line of this.game.splitLines) {
        drawCtx.beginPath();
        drawCtx.moveTo(line.x1, line.y1);
        drawCtx.lineTo(line.x2, line.y2);
        drawCtx.stroke();
      }
      // Draw region overlays
      if (this.game.regionCanvases) {
        for (const rc of this.game.regionCanvases) {
          drawCtx.globalAlpha = 0.5;
          drawCtx.drawImage(rc, 0, 0);
        }
        drawCtx.globalAlpha = 1;
      }
    };

    const getCanvasPos = (e) => {
      const rect = clayCanvas.getBoundingClientRect();
      return {
        x: (e.clientX - rect.left) * (CLAY_SIZE / rect.width),
        y: (e.clientY - rect.top) * (CLAY_SIZE / rect.height),
      };
    };

    clayCanvas.addEventListener('mousedown', (e) => {
      if (this.game.splitLines.length >= 2) return;
      const pos = getCanvasPos(e);
      drawing = true;
      startPoint = pos;
    });

    clayCanvas.addEventListener('mousemove', (e) => {
      if (!drawing) return;
      const pos = getCanvasPos(e);
      redrawLines();
      drawCtx.strokeStyle = '#ff444488';
      drawCtx.lineWidth = 2;
      drawCtx.setLineDash([5, 5]);
      drawCtx.beginPath();
      drawCtx.moveTo(startPoint.x, startPoint.y);
      drawCtx.lineTo(pos.x, pos.y);
      drawCtx.stroke();
      drawCtx.setLineDash([]);
    });

    clayCanvas.addEventListener('mouseup', (e) => {
      if (!drawing) return;
      drawing = false;
      const pos = getCanvasPos(e);
      const rawLine = { x1: startPoint.x, y1: startPoint.y, x2: pos.x, y2: pos.y };
      const extended = extendLine(rawLine, CLAY_SIZE);
      const ok = this.game.addSplitLine(extended);

      if (!ok && this.game.splitLines.length < 2) {
        // Failed to create 3 regions
        this._showClayMessage('3つの領域に分割できませんでした。もう一度お試しください。');
      }

      this._updateClayUI();
      redrawLines();
    });

    // Touch support
    clayCanvas.addEventListener('touchstart', (e) => {
      e.preventDefault();
      if (this.game.splitLines.length >= 2) return;
      const t = e.touches[0];
      const pos = getCanvasPos(t);
      drawing = true;
      startPoint = pos;
    }, { passive: false });

    clayCanvas.addEventListener('touchmove', (e) => {
      e.preventDefault();
      if (!drawing) return;
      const t = e.touches[0];
      const pos = getCanvasPos(t);
      redrawLines();
      drawCtx.strokeStyle = '#ff444488';
      drawCtx.lineWidth = 2;
      drawCtx.setLineDash([5, 5]);
      drawCtx.beginPath();
      drawCtx.moveTo(startPoint.x, startPoint.y);
      drawCtx.lineTo(pos.x, pos.y);
      drawCtx.stroke();
      drawCtx.setLineDash([]);
    }, { passive: false });

    clayCanvas.addEventListener('touchend', (e) => {
      if (!drawing) return;
      drawing = false;
      const lastTouch = e.changedTouches[0];
      const pos = getCanvasPos(lastTouch);
      const rawLine = { x1: startPoint.x, y1: startPoint.y, x2: pos.x, y2: pos.y };
      const extended = extendLine(rawLine, CLAY_SIZE);
      const ok = this.game.addSplitLine(extended);

      if (!ok && this.game.splitLines.length < 2) {
        this._showClayMessage('3つの領域に分割できませんでした。もう一度お試しください。');
      }

      this._updateClayUI();
      redrawLines();
    });

    // Buttons
    document.getElementById('clay-reset-btn').addEventListener('click', () => {
      this.game.resetSplitLines();
      clayCtx.clearRect(0, 0, CLAY_SIZE, CLAY_SIZE);
      clayCtx.drawImage(this.game.clayCanvas, 0, 0);
      drawCtx.clearRect(0, 0, CLAY_SIZE, CLAY_SIZE);
      this._updateClayUI();
    });

    document.getElementById('clay-confirm-btn').addEventListener('click', () => {
      this.game.confirmSplit();
    });
  }

  _updateClayUI() {
    const lineCount = this.game.splitLines.length;
    const instruction = document.getElementById('clay-instruction');
    const resetBtn = document.getElementById('clay-reset-btn');
    const confirmBtn = document.getElementById('clay-confirm-btn');
    const info = document.getElementById('clay-info');

    if (instruction) {
      instruction.textContent = lineCount < 2
        ? `線を描いて粘土を3つに分割してください（${lineCount}/2本）`
        : '分割完了！';
    }

    if (resetBtn) resetBtn.style.display = lineCount > 0 ? 'inline-block' : 'none';

    if (lineCount === 2 && this.game.regions.length >= 3) {
      if (confirmBtn) confirmBtn.style.display = 'inline-block';
      // Show area ratios
      const total = this.game.regions.reduce((s, r) => s + r.pixels, 0);
      if (info) {
        info.innerHTML = this.game.regions.map((r, i) => {
          const pct = ((r.pixels / total) * 100).toFixed(1);
          return `<span style="color: ${REGION_COLORS[i]}; font-size: 18px; font-weight: bold;">${pct}%</span>`;
        }).join('');
      }
    } else {
      if (confirmBtn) confirmBtn.style.display = 'none';
      if (info) info.innerHTML = '';
    }
  }

  _showClayMessage(text) {
    const msg = document.createElement('div');
    msg.style.cssText = `
      position: fixed; top: 20%; left: 50%; transform: translateX(-50%);
      background: #c33; color: white; padding: 12px 24px; border-radius: 8px;
      font-size: 16px; z-index: 100; transition: opacity 0.5s;
    `;
    msg.textContent = text;
    document.body.appendChild(msg);
    setTimeout(() => { msg.style.opacity = '0'; }, 1500);
    setTimeout(() => { msg.remove(); }, 2000);
  }

  // ============================================================
  // Pillar Animation
  // ============================================================
  showPillarAnim() {
    this.clayOverlay.style.display = 'flex';
    this.clayOverlay.style.flexDirection = 'column';
    this.clayOverlay.style.alignItems = 'center';
    this.clayOverlay.style.justifyContent = 'center';
    this.clayOverlay.style.background = 'rgba(20, 20, 40, 0.92)';

    const colors = ['#e07040', '#60b060', '#5080d0'];
    const heights = this.game.pillarHeights;
    const maxH = Math.max(...heights);

    this.clayOverlay.innerHTML = `
      <p style="font-size: 20px; color: #ccd; margin-bottom: 24px;">柱を生成中...</p>
      <div style="display: flex; gap: 40px; align-items: flex-end; height: 200px;">
        ${heights.map((h, i) => {
          const displayH = (h / maxH) * 160;
          return `
            <div style="display: flex; flex-direction: column; align-items: center;">
              <div style="
                width: 32px; height: ${displayH}px;
                background: ${colors[i]};
                border-radius: 4px;
                animation: growUp 1.5s ease-out;
                transform-origin: bottom;
              "></div>
              <span style="color: ${colors[i]}; margin-top: 8px; font-weight: bold;">
                ${h.toFixed(1)}
              </span>
            </div>
          `;
        }).join('')}
      </div>
      <style>
        @keyframes growUp {
          from { transform: scaleY(0); }
          to { transform: scaleY(1); }
        }
      </style>
    `;
  }

  // ============================================================
  // Pillar Place
  // ============================================================
  showPillarPlace() {
    this.clayOverlay.style.display = 'none';
    this.overlay.innerHTML = `
      <div style="
        position: absolute; top: 50px; left: 50%; transform: translateX(-50%);
        font-size: 18px; color: #ccd; text-align: center;
        background: rgba(0,0,0,0.5); padding: 10px 24px; border-radius: 8px;
      ">
        柱をドラッグして3つの位置に配置してください
      </div>
      <button id="confirm-test-btn" style="
        position: absolute; bottom: 40px; left: 50%; transform: translateX(-50%);
        padding: 14px 40px; font-size: 20px; font-weight: bold;
        background: linear-gradient(180deg, #44bb44, #228822);
        border: 2px solid #66dd66; border-radius: 12px;
        color: white; cursor: pointer; display: none;
      ">バランステスト！</button>
    `;
    document.getElementById('confirm-test-btn').addEventListener('click', () => {
      this.game.startPhysicsSim();
    });
  }

  // ============================================================
  // Physics Sim
  // ============================================================
  showPhysicsSim() {
    this.overlay.innerHTML = `
      <div style="
        position: absolute; top: 50px; left: 50%; transform: translateX(-50%);
        font-size: 20px; color: #ffa; text-align: center;
        background: rgba(0,0,0,0.5); padding: 10px 24px; border-radius: 8px;
        animation: pulse 1s infinite;
      ">
        バランス判定中...
      </div>
      <style>
        @keyframes pulse {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.5; }
        }
      </style>
    `;
  }

  // ============================================================
  // Success
  // ============================================================
  showSuccess() {
    this.overlay.innerHTML = `
      <div style="
        display: flex; flex-direction: column; align-items: center; justify-content: center;
        height: 100%; text-align: center;
      ">
        <h2 style="font-size: 48px; color: #5f5; text-shadow: 0 0 20px #5f5;">成功！</h2>
        <p style="font-size: 22px; color: #aab; margin: 16px 0;">
          レベル ${this.game.level} クリア！
        </p>
        <button id="next-btn" style="
          padding: 14px 40px; font-size: 20px; font-weight: bold;
          background: linear-gradient(180deg, #ff6633, #cc4411);
          border: 2px solid #ffaa77; border-radius: 12px;
          color: white; cursor: pointer;
        ">次のレベルへ</button>
      </div>
    `;
    document.getElementById('next-btn').addEventListener('click', () => {
      this.clearOverlay();
      this.game.nextLevel();
    });
  }

  // ============================================================
  // Game Over
  // ============================================================
  showGameOver() {
    this.overlay.innerHTML = `
      <div style="
        display: flex; flex-direction: column; align-items: center; justify-content: center;
        height: 100%; text-align: center;
      ">
        <h2 style="font-size: 48px; color: #f55; text-shadow: 0 0 20px #f55;">ゲームオーバー</h2>
        <p style="font-size: 24px; color: #aab; margin: 16px 0;">
          最終スコア: ${this.game.score}
        </p>
        <p style="font-size: 18px; color: #889; margin-bottom: 24px;">
          到達レベル: ${this.game.level}
        </p>
        <button id="retry-btn" style="
          padding: 14px 40px; font-size: 20px; font-weight: bold;
          background: linear-gradient(180deg, #ff6633, #cc4411);
          border: 2px solid #ffaa77; border-radius: 12px;
          color: white; cursor: pointer;
        ">もう一度</button>
      </div>
    `;
    document.getElementById('retry-btn').addEventListener('click', () => {
      this.clearOverlay();
      this.game.startGame();
    });
  }
}
