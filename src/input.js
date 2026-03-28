import * as THREE from 'three';
import { PILLAR_RADIUS, PILLAR_COLORS, SLOT_POSITIONS } from './pillar.js';
import { PLATE_THICKNESS } from './tower.js';

export class PillarPlacer {
  constructor(scene, camera, pillarHeights, topPlateState, onSlotsChange) {
    this.scene = scene;
    this.camera = camera;
    this.pillarHeights = pillarHeights;
    this.onSlotsChange = onSlotsChange;

    // Base plate position/rotation
    this.basePos = topPlateState
      ? new THREE.Vector3(topPlateState.position.x, topPlateState.position.y, topPlateState.position.z)
      : new THREE.Vector3(0, PLATE_THICKNESS / 2, 0);
    this.baseQuat = topPlateState
      ? new THREE.Quaternion(topPlateState.quaternion.x, topPlateState.quaternion.y, topPlateState.quaternion.z, topPlateState.quaternion.w)
      : new THREE.Quaternion();
    this.baseY = this.basePos.y;

    // Compute world-space slot positions on tilted plate
    this.worldSlotPositions = SLOT_POSITIONS.map(slot => {
      const local = new THREE.Vector3(slot.x, PLATE_THICKNESS / 2, slot.z);
      local.applyQuaternion(this.baseQuat);
      return this.basePos.clone().add(local);
    });

    this.raycaster = new THREE.Raycaster();
    this.mouse = new THREE.Vector2();
    // Raycast plane at average slot height
    const avgY = this.worldSlotPositions.reduce((s, p) => s + p.y, 0) / 3;
    this.plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -avgY);

    // State: which pillar is in which slot
    this.slots = [null, null, null];
    this.dragging = null;
    this.dragMesh = null;

    // Create pillar meshes (unplaced, sitting to the side)
    this.pillarMeshes = [];
    this.pillarStartPositions = [];
    for (let i = 0; i < 3; i++) {
      const h = pillarHeights[i];
      const geo = new THREE.CylinderGeometry(PILLAR_RADIUS * 1.2, PILLAR_RADIUS * 1.2, h, 16);
      const mat = new THREE.MeshStandardMaterial({
        color: PILLAR_COLORS[i],
        roughness: 0.5,
        metalness: 0.2,
        emissive: PILLAR_COLORS[i],
        emissiveIntensity: 0.1,
      });
      const mesh = new THREE.Mesh(geo, mat);
      const startX = -3 + i * 1.5;
      const startZ = 3;
      mesh.position.set(startX, avgY + h / 2, startZ);
      mesh.castShadow = true;
      mesh.userData.pillarIndex = i;
      scene.add(mesh);
      this.pillarMeshes.push(mesh);
      this.pillarStartPositions.push({ x: startX, z: startZ });
    }

    // Placed pillar meshes (in slots)
    this.placedMeshes = [null, null, null];

    // Create invisible planes for raycasting pillar picks
    this.pickObjects = this.pillarMeshes;

    // Event listeners
    this._onMouseDown = this._handleMouseDown.bind(this);
    this._onMouseMove = this._handleMouseMove.bind(this);
    this._onMouseUp = this._handleMouseUp.bind(this);
    this._onTouchStart = this._handleTouchStart.bind(this);
    this._onTouchMove = this._handleTouchMove.bind(this);
    this._onTouchEnd = this._handleTouchEnd.bind(this);

    const canvas = document.querySelector('#three-container canvas');
    canvas.addEventListener('mousedown', this._onMouseDown);
    canvas.addEventListener('mousemove', this._onMouseMove);
    canvas.addEventListener('mouseup', this._onMouseUp);
    canvas.addEventListener('touchstart', this._onTouchStart, { passive: false });
    canvas.addEventListener('touchmove', this._onTouchMove, { passive: false });
    canvas.addEventListener('touchend', this._onTouchEnd);
  }

  _updateMouse(e) {
    this.mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
    this.mouse.y = -(e.clientY / window.innerHeight) * 2 + 1;
  }

  _getGroundPoint() {
    this.raycaster.setFromCamera(this.mouse, this.camera);
    const target = new THREE.Vector3();
    this.raycaster.ray.intersectPlane(this.plane, target);
    return target;
  }

  _handleMouseDown(e) {
    this._updateMouse(e);
    this._startDrag();
  }

  _handleMouseMove(e) {
    this._updateMouse(e);
    this._moveDrag();
  }

  _handleMouseUp(e) {
    this._updateMouse(e);
    this._endDrag();
  }

  _handleTouchStart(e) {
    e.preventDefault();
    const t = e.touches[0];
    this._updateMouse(t);
    this._startDrag();
  }

  _handleTouchMove(e) {
    e.preventDefault();
    const t = e.touches[0];
    this._updateMouse(t);
    this._moveDrag();
  }

  _handleTouchEnd(e) {
    this._endDrag();
  }

  _startDrag() {
    this.raycaster.setFromCamera(this.mouse, this.camera);

    // Check if clicking an unplaced pillar
    const allPickable = this.pillarMeshes.filter((m, i) => {
      return !this.slots.includes(i) && m.visible;
    });
    const hits = this.raycaster.intersectObjects(allPickable);
    if (hits.length > 0) {
      this.dragging = hits[0].object.userData.pillarIndex;
      return;
    }

    // Check if clicking a placed pillar (to remove from slot)
    const placedPickable = this.placedMeshes.filter(m => m !== null);
    const placedHits = this.raycaster.intersectObjects(placedPickable);
    if (placedHits.length > 0) {
      const pIdx = placedHits[0].object.userData.pillarIndex;
      const slotIdx = this.slots.indexOf(pIdx);
      if (slotIdx !== -1) {
        // Remove from slot
        this.slots[slotIdx] = null;
        this.scene.remove(this.placedMeshes[slotIdx]);
        this.placedMeshes[slotIdx].geometry.dispose();
        this.placedMeshes[slotIdx].material.dispose();
        this.placedMeshes[slotIdx] = null;

        // Show original pillar again
        this.pillarMeshes[pIdx].visible = true;
        this.dragging = pIdx;
        this.onSlotsChange([...this.slots]);
      }
    }
  }

  _moveDrag() {
    if (this.dragging === null) return;
    const point = this._getGroundPoint();
    if (!point) return;
    const h = this.pillarHeights[this.dragging];
    this.pillarMeshes[this.dragging].position.set(point.x, point.y + h / 2, point.z);
  }

  _endDrag() {
    if (this.dragging === null) return;
    const point = this._getGroundPoint();
    const pIdx = this.dragging;
    this.dragging = null;

    if (!point) {
      this._resetPillarPosition(pIdx);
      return;
    }

    // Check if near a slot (using world-space slot positions)
    let placed = false;
    for (let i = 0; i < 3; i++) {
      if (this.slots[i] !== null) continue;
      const wsp = this.worldSlotPositions[i];
      const dx = point.x - wsp.x;
      const dz = point.z - wsp.z;
      const dist = Math.sqrt(dx * dx + dz * dz);
      if (dist < 0.6) {
        this._placeInSlot(pIdx, i);
        placed = true;
        break;
      }
    }

    if (!placed) {
      this._resetPillarPosition(pIdx);
    }
  }

  _placeInSlot(pillarIdx, slotIdx) {
    this.slots[slotIdx] = pillarIdx;

    // Hide original mesh
    this.pillarMeshes[pillarIdx].visible = false;

    // Create placed mesh at world-space slot position
    const h = this.pillarHeights[pillarIdx];
    const wsp = this.worldSlotPositions[slotIdx];
    const geo = new THREE.CylinderGeometry(PILLAR_RADIUS, PILLAR_RADIUS, h, 16);
    const mat = new THREE.MeshStandardMaterial({
      color: PILLAR_COLORS[pillarIdx],
      roughness: 0.6,
      metalness: 0.2,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(wsp.x, wsp.y + h / 2, wsp.z);
    mesh.castShadow = true;
    mesh.userData.pillarIndex = pillarIdx;
    this.scene.add(mesh);

    if (this.placedMeshes[slotIdx]) {
      this.scene.remove(this.placedMeshes[slotIdx]);
      this.placedMeshes[slotIdx].geometry.dispose();
      this.placedMeshes[slotIdx].material.dispose();
    }
    this.placedMeshes[slotIdx] = mesh;

    this.onSlotsChange([...this.slots]);
  }

  _resetPillarPosition(pillarIdx) {
    const h = this.pillarHeights[pillarIdx];
    const pos = this.pillarStartPositions[pillarIdx];
    const avgY = this.worldSlotPositions.reduce((s, p) => s + p.y, 0) / 3;
    this.pillarMeshes[pillarIdx].position.set(pos.x, avgY + h / 2, pos.z);
    this.pillarMeshes[pillarIdx].visible = true;
  }

  allPlaced() {
    return this.slots.every(s => s !== null);
  }

  update() {
    // Animate slot markers pulsing
  }

  dispose() {
    const canvas = document.querySelector('#three-container canvas');
    if (canvas) {
      canvas.removeEventListener('mousedown', this._onMouseDown);
      canvas.removeEventListener('mousemove', this._onMouseMove);
      canvas.removeEventListener('mouseup', this._onMouseUp);
      canvas.removeEventListener('touchstart', this._onTouchStart);
      canvas.removeEventListener('touchmove', this._onTouchMove);
      canvas.removeEventListener('touchend', this._onTouchEnd);
    }

    for (const mesh of this.pillarMeshes) {
      this.scene.remove(mesh);
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    for (const mesh of this.placedMeshes) {
      if (mesh) {
        this.scene.remove(mesh);
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
    }
    this.pillarMeshes = [];
    this.placedMeshes = [];
  }
}
