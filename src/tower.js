import * as THREE from 'three';
import { PILLAR_RADIUS, PILLAR_COLORS, SLOT_POSITIONS } from './pillar.js';

const PLATE_RADIUS = 1.8;
const PLATE_THICKNESS = 0.15;

export { PLATE_RADIUS, PLATE_THICKNESS };

export function createScene(scene) {
  // Ground plane
  const groundGeo = new THREE.PlaneGeometry(40, 40);
  const groundMat = new THREE.MeshStandardMaterial({
    color: 0x2a2a3e,
    roughness: 0.9,
    metalness: 0.1,
  });
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = 0;
  ground.receiveShadow = true;
  scene.add(ground);

  // Base plate
  const plateMat = new THREE.MeshStandardMaterial({
    color: 0x667788,
    roughness: 0.4,
    metalness: 0.3,
  });
  const plateGeo = new THREE.CylinderGeometry(PLATE_RADIUS, PLATE_RADIUS, PLATE_THICKNESS, 48);
  const basePlate = new THREE.Mesh(plateGeo, plateMat);
  basePlate.position.y = PLATE_THICKNESS / 2;
  basePlate.castShadow = true;
  basePlate.receiveShadow = true;
  scene.add(basePlate);
}

export class TowerManager {
  constructor(scene) {
    this.scene = scene;
    this.layerGroups = [];
    this.slotMarkers = [];
    this.slotGroup = null;
  }

  clearAll() {
    for (const group of this.layerGroups) {
      this.scene.remove(group);
      group.traverse(child => {
        if (child.geometry) child.geometry.dispose();
        if (child.material) child.material.dispose();
      });
    }
    this.layerGroups = [];
    this.hideSlots();
  }

  addLayer(layerData) {
    const group = new THREE.Group();
    const ps = layerData.plateState;

    // Previous plate that pillars stand on
    // Find the plate below this layer: it's the previous layer's plateState, or base plate
    // We need to figure out where the pillars were placed.
    // The pillars stand on the plate below, and the new plateState is the plate on top.
    // We reconstruct pillar positions from the stored plateState of the layer BELOW.
    // But simpler: we store the plateState of the TOP plate, so pillars are between
    // the previous plate and this plateState.

    // For rendering, use the same transform as physics did:
    // find the previous layer's plateState to get the base
    const layerIdx = this.layerGroups.length;
    const prevPlate = layerIdx > 0
      ? this.layerGroups[layerIdx - 1]?.userData?.plateState
      : null;

    const basePos = prevPlate
      ? new THREE.Vector3(prevPlate.position.x, prevPlate.position.y, prevPlate.position.z)
      : new THREE.Vector3(0, PLATE_THICKNESS / 2, 0);
    const baseQuat = prevPlate
      ? new THREE.Quaternion(prevPlate.quaternion.x, prevPlate.quaternion.y, prevPlate.quaternion.z, prevPlate.quaternion.w)
      : new THREE.Quaternion();

    // Pillars (positioned on the tilted base plate)
    for (let i = 0; i < 3; i++) {
      const h = layerData.heights[i];
      const slot = SLOT_POSITIONS[i];
      const pIdx = layerData.pillarIndices[i];

      const localPos = new THREE.Vector3(slot.x, PLATE_THICKNESS / 2 + h / 2, slot.z);
      localPos.applyQuaternion(baseQuat);
      const worldPos = basePos.clone().add(localPos);

      const geo = new THREE.CylinderGeometry(PILLAR_RADIUS, PILLAR_RADIUS, h, 16);
      const mat = new THREE.MeshStandardMaterial({
        color: PILLAR_COLORS[pIdx],
        roughness: 0.6,
        metalness: 0.2,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.copy(worldPos);
      mesh.castShadow = true;
      group.add(mesh);
    }

    // Top plate (at the position/rotation from physics result)
    const plateMat = new THREE.MeshStandardMaterial({
      color: 0x778899,
      roughness: 0.4,
      metalness: 0.3,
    });
    const plateGeo = new THREE.CylinderGeometry(PLATE_RADIUS, PLATE_RADIUS, PLATE_THICKNESS, 48);
    const plate = new THREE.Mesh(plateGeo, plateMat);
    plate.position.set(ps.position.x, ps.position.y, ps.position.z);
    plate.quaternion.set(ps.quaternion.x, ps.quaternion.y, ps.quaternion.z, ps.quaternion.w);
    plate.castShadow = true;
    plate.receiveShadow = true;
    group.add(plate);

    // Store plateState on the group for next layer to reference
    group.userData.plateState = ps;

    this.scene.add(group);
    this.layerGroups.push(group);
  }

  showSlots(topPlateState) {
    this.hideSlots();

    this.slotGroup = new THREE.Group();

    // Base position/rotation from top plate (or default if first layer)
    const basePos = topPlateState
      ? new THREE.Vector3(topPlateState.position.x, topPlateState.position.y, topPlateState.position.z)
      : new THREE.Vector3(0, PLATE_THICKNESS / 2, 0);
    const baseQuat = topPlateState
      ? new THREE.Quaternion(topPlateState.quaternion.x, topPlateState.quaternion.y, topPlateState.quaternion.z, topPlateState.quaternion.w)
      : new THREE.Quaternion();

    for (let i = 0; i < 3; i++) {
      const slot = SLOT_POSITIONS[i];
      // Transform slot position onto tilted plate surface
      const localPos = new THREE.Vector3(slot.x, PLATE_THICKNESS / 2 + 0.01, slot.z);
      localPos.applyQuaternion(baseQuat);
      const worldPos = basePos.clone().add(localPos);

      // Slot indicator (glowing ring)
      const ringGeo = new THREE.RingGeometry(0.15, 0.25, 24);
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xffff44,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.7,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      // Orient ring to lie on the tilted plate
      ring.quaternion.copy(baseQuat);
      ring.quaternion.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0)));
      ring.position.copy(worldPos);
      this.slotGroup.add(ring);
      this.slotMarkers.push(ring);
    }

    this.scene.add(this.slotGroup);
  }

  hideSlots() {
    if (this.slotGroup) {
      this.scene.remove(this.slotGroup);
      this.slotGroup.traverse(child => {
        if (child.geometry) child.geometry.dispose();
        if (child.material) child.material.dispose();
      });
      this.slotGroup = null;
      this.slotMarkers = [];
    }
  }
}
