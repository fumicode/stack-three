import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { PILLAR_RADIUS, SLOT_POSITIONS } from './pillar.js';
import { PLATE_RADIUS, PLATE_THICKNESS } from './tower.js';

export class PhysicsSimulation {
  constructor(scene, pillarSlots, pillarHeights, towerStack, towerHeight) {
    this.scene = scene;
    this.meshes = [];
    this.disposed = false;

    // Cannon world
    this.world = new CANNON.World({ gravity: new CANNON.Vec3(0, -9.82, 0) });
    this.world.solver.iterations = 10;
    this.world.defaultContactMaterial.friction = 0.8;
    this.world.defaultContactMaterial.restitution = 0.1;

    const baseY = PLATE_THICKNESS + towerHeight;

    // Static ground body (represents the base plate + all existing tower)
    const groundBody = new CANNON.Body({
      mass: 0,
      shape: new CANNON.Box(new CANNON.Vec3(PLATE_RADIUS, PLATE_THICKNESS / 2, PLATE_RADIUS)),
      position: new CANNON.Vec3(0, baseY - PLATE_THICKNESS / 2, 0),
    });
    this.world.addBody(groundBody);

    // Create pillar bodies (constrained to stay vertical at slot positions)
    const heights = pillarSlots.map(i => pillarHeights[i]);
    const colors = [0xe07040, 0x60b060, 0x5080d0];
    this.pillarBodies = [];
    this.pillarMeshes = [];

    for (let i = 0; i < 3; i++) {
      const h = heights[i];
      const slot = SLOT_POSITIONS[i];
      const pIdx = pillarSlots[i];

      // Cannon body - static pillar (constrained vertically per spec)
      const pillarBody = new CANNON.Body({
        mass: 0, // static - pillars don't move, they just support
        shape: new CANNON.Cylinder(PILLAR_RADIUS, PILLAR_RADIUS, h, 12),
        position: new CANNON.Vec3(slot.x, baseY + h / 2, slot.z),
      });
      this.world.addBody(pillarBody);
      this.pillarBodies.push(pillarBody);

      // Three.js mesh
      const geo = new THREE.CylinderGeometry(PILLAR_RADIUS, PILLAR_RADIUS, h, 16);
      const mat = new THREE.MeshStandardMaterial({
        color: colors[pIdx],
        roughness: 0.6,
        metalness: 0.2,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(slot.x, baseY + h / 2, slot.z);
      mesh.castShadow = true;
      scene.add(mesh);
      this.pillarMeshes.push(mesh);
      this.meshes.push(mesh);
    }

    // Create plate body (dynamic - affected by gravity)
    const maxH = Math.max(...heights);
    const plateY = baseY + maxH + PLATE_THICKNESS / 2 + 0.02; // slight gap for physics

    this.plateBody = new CANNON.Body({
      mass: 2,
      shape: new CANNON.Cylinder(PLATE_RADIUS, PLATE_RADIUS, PLATE_THICKNESS, 24),
      position: new CANNON.Vec3(0, plateY, 0),
      linearDamping: 0.3,
      angularDamping: 0.3,
    });
    this.world.addBody(this.plateBody);

    // Plate mesh
    const plateGeo = new THREE.CylinderGeometry(PLATE_RADIUS, PLATE_RADIUS, PLATE_THICKNESS, 48);
    const plateMat = new THREE.MeshStandardMaterial({
      color: 0x889aaa,
      roughness: 0.4,
      metalness: 0.3,
    });
    this.plateMesh = new THREE.Mesh(plateGeo, plateMat);
    this.plateMesh.position.set(0, plateY, 0);
    this.plateMesh.castShadow = true;
    this.plateMesh.receiveShadow = true;
    scene.add(this.plateMesh);
    this.meshes.push(this.plateMesh);

    this.baseY = baseY;
    this.heights = heights;
    this.initialPlateY = plateY;
  }

  step(dt) {
    if (this.disposed) return;

    // Step physics at fixed timestep
    this.world.step(1 / 60, dt, 3);

    // Sync plate mesh with physics body
    const p = this.plateBody.position;
    const q = this.plateBody.quaternion;
    this.plateMesh.position.set(p.x, p.y, p.z);
    this.plateMesh.quaternion.set(q.x, q.y, q.z, q.w);
  }

  checkResult(timer) {
    if (this.disposed) return null;

    const plate = this.plateBody;
    const fallen = plate.position.y < this.baseY - 0.5;
    const euler = new THREE.Euler().setFromQuaternion(
      new THREE.Quaternion(plate.quaternion.x, plate.quaternion.y, plate.quaternion.z, plate.quaternion.w)
    );
    const tilted = Math.abs(euler.x) > 0.4 || Math.abs(euler.z) > 0.4;

    if (fallen || tilted) return 'fail';

    if (timer > 2.0) {
      const vel = plate.velocity;
      const velMag = Math.sqrt(vel.x * vel.x + vel.y * vel.y + vel.z * vel.z);
      const angVel = plate.angularVelocity;
      const angMag = Math.sqrt(angVel.x * angVel.x + angVel.y * angVel.y + angVel.z * angVel.z);

      if (velMag < 0.3 && angMag < 0.1) return 'success';
      if (timer > 5) return velMag < 1.5 ? 'success' : 'fail';
    }

    return null;
  }

  solidify() {
    // Physics is done; meshes will be replaced by tower manager
  }

  dispose() {
    this.disposed = true;
    for (const mesh of this.meshes) {
      this.scene.remove(mesh);
      if (mesh.geometry) mesh.geometry.dispose();
      if (mesh.material) mesh.material.dispose();
    }
    this.meshes = [];
    this.world = null;
  }
}
