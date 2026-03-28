const MIN_HEIGHT = 0.8;  // 3D units
const MAX_HEIGHT = 4.0;

export function calculatePillarHeights(regions) {
  const totalPixels = regions.reduce((s, r) => s + r.pixels, 0);
  return regions.slice(0, 3).map(r => {
    const ratio = r.pixels / totalPixels;
    const h = MIN_HEIGHT + ratio * (MAX_HEIGHT - MIN_HEIGHT) * 3;
    return Math.max(MIN_HEIGHT, Math.min(MAX_HEIGHT, h));
  });
}

export const PILLAR_RADIUS = 0.12;
export const PILLAR_COLORS = [0xe07040, 0x60b060, 0x5080d0];

// Slot positions: equilateral triangle on the plate
const SLOT_SPREAD = 0.8;
export const SLOT_POSITIONS = [
  { x: -SLOT_SPREAD, z: SLOT_SPREAD * 0.5 },
  { x: SLOT_SPREAD, z: SLOT_SPREAD * 0.5 },
  { x: 0, z: -SLOT_SPREAD * 0.8 },
];
