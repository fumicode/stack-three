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

  addLayer(layerData, totalTowerHeight) {
    const group = new THREE.Group();
    const baseY = PLATE_THICKNESS + totalTowerHeight - layerData.maxHeight - PLATE_THICKNESS;

    // Pillars
    for (let i = 0; i < 3; i++) {
      const h = layerData.heights[i];
      const slot = SLOT_POSITIONS[i];
      const pIdx = layerData.pillarIndices[i];

      const geo = new THREE.CylinderGeometry(PILLAR_RADIUS, PILLAR_RADIUS, h, 16);
      const mat = new THREE.MeshStandardMaterial({
        color: PILLAR_COLORS[pIdx],
        roughness: 0.6,
        metalness: 0.2,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(slot.x, baseY + h / 2, slot.z);
      mesh.castShadow = true;
      group.add(mesh);
    }

    // Top plate
    const plateMat = new THREE.MeshStandardMaterial({
      color: 0x778899,
      roughness: 0.4,
      metalness: 0.3,
    });
    const plateGeo = new THREE.CylinderGeometry(PLATE_RADIUS, PLATE_RADIUS, PLATE_THICKNESS, 48);
    const plate = new THREE.Mesh(plateGeo, plateMat);
    plate.position.y = baseY + layerData.maxHeight + PLATE_THICKNESS / 2;
    plate.castShadow = true;
    plate.receiveShadow = true;
    group.add(plate);

    this.scene.add(group);
    this.layerGroups.push(group);
  }

  showSlots(towerHeight, pillarHeights) {
    this.hideSlots();

    this.slotGroup = new THREE.Group();
    const baseY = PLATE_THICKNESS + towerHeight;

    for (let i = 0; i < 3; i++) {
      const slot = SLOT_POSITIONS[i];
      // Slot indicator (glowing ring)
      const ringGeo = new THREE.RingGeometry(0.15, 0.25, 24);
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xffff44,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.7,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(slot.x, baseY + 0.01, slot.z);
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
