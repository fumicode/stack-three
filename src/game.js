import { generateClayShape, splitClayIntoRegions } from './clay.js';
import { calculatePillarHeights } from './pillar.js';
import { TowerManager } from './tower.js';
import { PhysicsSimulation } from './physics.js';
import { PillarPlacer } from './input.js';

export const Phase = {
  START: 'start',
  CLAY_SPLIT: 'clay_split',
  PILLAR_ANIM: 'pillar_anim',
  PILLAR_PLACE: 'pillar_place',
  PHYSICS_SIM: 'physics_sim',
  SUCCESS: 'success',
  GAMEOVER: 'gameover',
};

export class Game {
  constructor(scene, camera, background) {
    this.scene = scene;
    this.camera = camera;
    this.background = background;
    this.phase = Phase.START;
    this.level = 1;
    this.score = 0;

    // Clay state
    this.clayCanvas = null;
    this.clayCtx = null;
    this.splitLines = [];
    this.regions = [];
    this.regionCanvases = [];

    // Pillar state
    this.pillarHeights = [];
    this.pillarSlots = [null, null, null]; // which pillar index in each slot

    // Tower
    this.towerManager = new TowerManager(scene);
    this.towerStack = [];

    // Physics
    this.physics = null;
    this.physicsTimer = 0;

    // Pillar placer (3D drag)
    this.pillarPlacer = null;

    // Animation
    this.animTimer = 0;

    // Callbacks for UI
    this.onPhaseChange = null;

    // Camera smooth targets
    this.cameraTargetPos = { x: 0, y: 4, z: 10 };
    this.cameraTargetLookAt = { x: 0, y: 1, z: 0 };
  }

  setPhase(phase) {
    this.phase = phase;
    if (this.onPhaseChange) this.onPhaseChange(phase);
  }

  startGame() {
    this.level = 1;
    this.score = 0;
    this.towerStack = [];
    this.towerManager.clearAll();
    this.background.reset();
    this.resetCamera();
    this.startClayPhase();
  }

  startClayPhase() {
    this.splitLines = [];
    this.regions = [];
    this.regionCanvases = [];
    this.pillarSlots = [null, null, null];

    // 粘土操作中に次の背景画像を先読みしておく
    this.background.prefetch(this.towerStack.length);

    const { canvas, ctx } = generateClayShape(this.level);
    this.clayCanvas = canvas;
    this.clayCtx = ctx;

    this.setPhase(Phase.CLAY_SPLIT);
  }

  addSplitLine(line) {
    if (this.splitLines.length >= 2) return false;
    this.splitLines.push(line);

    if (this.splitLines.length === 2) {
      const result = splitClayIntoRegions(this.clayCtx, this.splitLines);
      if (result) {
        this.regions = result.regions;
        this.regionCanvases = result.canvases;
        return true;
      } else {
        this.splitLines.pop();
        return false;
      }
    }
    return true;
  }

  resetSplitLines() {
    this.splitLines = [];
    this.regions = [];
    this.regionCanvases = [];
    const { canvas, ctx } = generateClayShape(this.level);
    this.clayCanvas = canvas;
    this.clayCtx = ctx;
  }

  confirmSplit() {
    this.pillarHeights = calculatePillarHeights(this.regions);
    this.animTimer = 0;
    this.setPhase(Phase.PILLAR_ANIM);
  }

  debugSkipToEqualPillars() {
    // Generate equal 33% pillars, skip clay phase
    const equalRegions = [
      { pixels: 1000 },
      { pixels: 1000 },
      { pixels: 1000 },
    ];
    this.pillarHeights = calculatePillarHeights(equalRegions);
    this.animTimer = 0;
    this.setPhase(Phase.PILLAR_ANIM);
  }

  startPillarPlace() {
    this.setPhase(Phase.PILLAR_PLACE);
    this.pillarSlots = [null, null, null];

    const topPlate = this.getTopPlateState();
    this.towerManager.showSlots(topPlate);

    this.pillarPlacer = new PillarPlacer(
      this.scene,
      this.camera,
      this.pillarHeights,
      topPlate,
      (slots) => { this.pillarSlots = slots; }
    );
  }

  startPhysicsSim() {
    this.setPhase(Phase.PHYSICS_SIM);

    if (this.pillarPlacer) {
      this.pillarPlacer.dispose();
      this.pillarPlacer = null;
    }

    this.towerManager.hideSlots();

    const towerH = this.getTowerHeight();
    this.physics = new PhysicsSimulation(
      this.scene,
      this.pillarSlots,
      this.pillarHeights,
      this.towerStack,
      towerH
    );
    this.physicsTimer = 0;
  }

  getTowerHeight() {
    if (this.towerStack.length === 0) return 0;
    const last = this.towerStack[this.towerStack.length - 1];
    // Use the actual Y position of the top plate from physics
    return last.plateState.position.y;
  }

  update(dt) {
    if (this.phase === Phase.PILLAR_ANIM) {
      this.animTimer += dt;
      if (this.animTimer > 2.0) {
        this.startPillarPlace();
      }
    }

    if (this.phase === Phase.PHYSICS_SIM && this.physics) {
      this.physicsTimer += dt;
      this.physics.step(dt);

      const result = this.physics.checkResult(this.physicsTimer);
      if (result === 'success') {
        this.onPhysicsSuccess();
      } else if (result === 'fail') {
        this.onPhysicsFail();
      }
    }

    if (this.phase === Phase.PILLAR_PLACE && this.pillarPlacer) {
      this.pillarPlacer.update();
    }

    // Camera: always frame the top plate
    this.updateCamera();
  }

  getTopPlateState() {
    const last = this.towerStack[this.towerStack.length - 1];
    return last ? last.plateState : null;
  }

  onPhysicsSuccess() {
    const heights = this.pillarSlots.map(i => this.pillarHeights[i]);
    const maxH = Math.max(...heights);
    const plateState = this.physics.getPlateState();
    this.towerStack.push({
      heights,
      pillarIndices: [...this.pillarSlots],
      maxHeight: maxH,
      plateState,
    });
    this.score = this.towerStack.length;

    // Solidify physics bodies into static tower
    this.physics.solidify();
    this.towerManager.addLayer(this.towerStack[this.towerStack.length - 1]);

    this.physics.dispose();
    this.physics = null;

    // 背景レイヤーに通知
    this.background.onLayerAdded(this.towerStack.length - 1, this.getTowerHeight());

    this.setPhase(Phase.SUCCESS);
  }

  onPhysicsFail() {
    // Let physics continue for dramatic effect briefly, then game over
    setTimeout(() => {
      if (this.physics) {
        this.physics.dispose();
        this.physics = null;
      }
      this.setPhase(Phase.GAMEOVER);
    }, 1500);
    this.phase = 'failing'; // intermediate state to prevent re-trigger
  }

  nextLevel() {
    this.level++;
    this.startClayPhase();
  }

  updateCamera() {
    const topY = this.getTowerHeight();

    // During pillar placement / physics, account for pillar height above the plate
    let extraHeight = 0;
    if (this.phase === Phase.PILLAR_PLACE || this.phase === Phase.PHYSICS_SIM) {
      const maxPillar = this.pillarHeights.length > 0 ? Math.max(...this.pillarHeights) : 0;
      extraHeight = maxPillar + 0.5; // pillar top + plate that will land on top
    }

    const visibleTop = topY + extraHeight;
    const camY = visibleTop + 3;
    const camZ = 8;
    const lookY = (topY + visibleTop) * 0.4;

    this.cameraTargetPos = { x: 0, y: camY, z: camZ };
    this.cameraTargetLookAt = { x: 0, y: lookY, z: 0 };

    // Smooth interpolation
    const lerp = 0.04;
    this.camera.position.x += (this.cameraTargetPos.x - this.camera.position.x) * lerp;
    this.camera.position.y += (this.cameraTargetPos.y - this.camera.position.y) * lerp;
    this.camera.position.z += (this.cameraTargetPos.z - this.camera.position.z) * lerp;

    // Smooth lookAt via a target point
    if (!this._lookAtCurrent) {
      this._lookAtCurrent = { x: 0, y: 1, z: 0 };
    }
    this._lookAtCurrent.x += (this.cameraTargetLookAt.x - this._lookAtCurrent.x) * lerp;
    this._lookAtCurrent.y += (this.cameraTargetLookAt.y - this._lookAtCurrent.y) * lerp;
    this._lookAtCurrent.z += (this.cameraTargetLookAt.z - this._lookAtCurrent.z) * lerp;
    this.camera.lookAt(this._lookAtCurrent.x, this._lookAtCurrent.y, this._lookAtCurrent.z);
  }

  resetCamera() {
    this.cameraTargetPos = { x: 0, y: 4, z: 10 };
    this.cameraTargetLookAt = { x: 0, y: 1, z: 0 };
    this.camera.position.set(0, 4, 10);
    this._lookAtCurrent = { x: 0, y: 1, z: 0 };
  }
}
