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

    // Camera target for smooth movement
    this.cameraTargetY = 8;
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

    // Smooth camera
    const targetY = this.cameraTargetY;
    this.camera.position.y += (targetY - this.camera.position.y) * 0.05;
    const lookY = 2 + this.getTowerHeight() * 0.3;
    this.camera.lookAt(0, lookY, 0);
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

    // Adjust camera upward
    this.cameraTargetY = 8 + this.getTowerHeight() * 0.5;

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

  resetCamera() {
    this.cameraTargetY = 8;
    this.camera.position.set(0, 8, 14);
  }
}
