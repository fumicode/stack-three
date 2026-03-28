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

    // Get the top plate state from previous layer (may be tilted)
    const lastLayer = towerStack.length > 0 ? towerStack[towerStack.length - 1] : null;
    const topPlate = lastLayer ? lastLayer.plateState : null;

    // Base plate position/rotation
    let platePos, plateQuat;
    if (topPlate) {
      platePos = new CANNON.Vec3(topPlate.position.x, topPlate.position.y, topPlate.position.z);
      plateQuat = new CANNON.Quaternion(topPlate.quaternion.x, topPlate.quaternion.y, topPlate.quaternion.z, topPlate.quaternion.w);
    } else {
      platePos = new CANNON.Vec3(0, PLATE_THICKNESS / 2, 0);
      plateQuat = new CANNON.Quaternion(0, 0, 0, 1);
    }

    // Static ground body — the tilted top plate of previous layer
    const groundBody = new CANNON.Body({
      mass: 0,
      shape: new CANNON.Cylinder(PLATE_RADIUS, PLATE_RADIUS, PLATE_THICKNESS, 24),
      position: platePos,
      quaternion: plateQuat,
    });
    this.world.addBody(groundBody);

    // Transform slot positions onto the tilted plate surface
    const threeQuat = new THREE.Quaternion(plateQuat.x, plateQuat.y, plateQuat.z, plateQuat.w);
    const plateCenterY = platePos.y + PLATE_THICKNESS / 2;

    // Create pillar bodies on tilted surface
    const heights = pillarSlots.map(i => pillarHeights[i]);
    const colors = [0xe07040, 0x60b060, 0x5080d0];
    this.pillarBodies = [];
    this.pillarMeshes = [];

    for (let i = 0; i < 3; i++) {
      const h = heights[i];
      const slot = SLOT_POSITIONS[i];
      const pIdx = pillarSlots[i];

      // Transform slot local position by plate rotation
      const localPos = new THREE.Vector3(slot.x, PLATE_THICKNESS / 2 + h / 2, slot.z);
      localPos.applyQuaternion(threeQuat);
      const worldPos = new THREE.Vector3(platePos.x, platePos.y, platePos.z).add(localPos);

      // Cannon body - static pillar (constrained vertically per spec)
      const pillarBody = new CANNON.Body({
        mass: 0,
        shape: new CANNON.Cylinder(PILLAR_RADIUS, PILLAR_RADIUS, h, 12),
        position: new CANNON.Vec3(worldPos.x, worldPos.y, worldPos.z),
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
      mesh.position.copy(worldPos);
      mesh.castShadow = true;
      scene.add(mesh);
      this.pillarMeshes.push(mesh);
      this.meshes.push(mesh);
    }

    // Create plate body (dynamic - affected by gravity)
    // Position above the tallest pillar top
    const pillarTops = [];
    for (let i = 0; i < 3; i++) {
      const slot = SLOT_POSITIONS[i];
      const localTop = new THREE.Vector3(slot.x, PLATE_THICKNESS / 2 + heights[i], slot.z);
      localTop.applyQuaternion(threeQuat);
      pillarTops.push(platePos.y + localTop.y);
    }
    const maxTopY = Math.max(...pillarTops);
    const plateY = maxTopY + PLATE_THICKNESS / 2 + 0.02;

    this.plateBody = new CANNON.Body({
      mass: 2,
      shape: new CANNON.Cylinder(PLATE_RADIUS, PLATE_RADIUS, PLATE_THICKNESS, 24),
      position: new CANNON.Vec3(platePos.x, plateY, platePos.z),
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
    this.plateMesh.position.set(platePos.x, plateY, platePos.z);
    this.plateMesh.castShadow = true;
    this.plateMesh.receiveShadow = true;
    scene.add(this.plateMesh);
    this.meshes.push(this.plateMesh);

    this.baseY = platePos.y;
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

  getPlateState() {
    const p = this.plateBody.position;
    const q = this.plateBody.quaternion;
    return {
      position: { x: p.x, y: p.y, z: p.z },
      quaternion: { x: q.x, y: q.y, z: q.z, w: q.w },
    };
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
