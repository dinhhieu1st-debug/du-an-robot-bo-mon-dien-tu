/**
 * Single source of truth for Arena geometry, 7 Depots, Teams, Obstacles, Rules & Strategies.
 * Pure JS module (zero DOM or Three.js dependencies) so it works both in browser and Node tests.
 */

export const ARENA = {
  width: 14,
  depth: 10,
  halfW: 7,
  halfD: 5,
  realWidthM: 4.2,
  realDepthM: 3.0,
  wallHeight: 0.9,
  wallThickness: 0.25,
  hubRadius: 2.25,
  hubInnerStartRadius: 0.78,
};

/**
 * 7 Depots matching the reference layout (top wall = -Z, bottom wall = +Z, left = -X, right = +X).
 */
export const DEPOTS = [
  {
    id: 'red',
    code: 'C2',
    nameVi: 'KHO ĐỎ',
    nameEn: 'RED DEPOT',
    colorNameVi: 'Đỏ',
    color: '#d9342b',
    tier: 'far',
    basePoints: 15,
    wall: 'top',
    bay: { x: -4.2, z: -4.15 },
    entry: { x: -4.2, z: -3.15 },
    apron: { minX: -6.15, maxX: -2.25, minZ: -4.95, maxZ: -3.72 },
    lanePoints: [
      { x: -1.68, z: -1.48 },
      { x: -4.2, z: -2.55 },
      { x: -4.2, z: -3.95 },
    ],
    rackBoxes: [
      { minX: -5.95, maxX: -4.9, minZ: -4.85, maxZ: -4.05 },
      { minX: -3.5, maxX: -2.45, minZ: -4.85, maxZ: -4.05 },
    ],
  },
  {
    id: 'orange',
    code: 'C1',
    nameVi: 'KHO CAM',
    nameEn: 'ORANGE DEPOT',
    colorNameVi: 'Cam',
    color: '#eb7d23',
    tier: 'near',
    basePoints: 10,
    wall: 'top',
    bay: { x: 0.0, z: -4.15 },
    entry: { x: 0.0, z: -3.15 },
    apron: { minX: -1.95, maxX: 1.95, minZ: -4.95, maxZ: -3.72 },
    lanePoints: [
      { x: 0.0, z: -2.25 },
      { x: 0.0, z: -3.95 },
    ],
    rackBoxes: [
      { minX: -1.75, maxX: -0.7, minZ: -4.85, maxZ: -4.05 },
      { minX: 0.7, maxX: 1.75, minZ: -4.85, maxZ: -4.05 },
    ],
  },
  {
    id: 'yellow',
    code: 'C3',
    nameVi: 'KHO VÀNG',
    nameEn: 'YELLOW DEPOT',
    colorNameVi: 'Vàng',
    color: '#e5be24',
    tier: 'far',
    basePoints: 15,
    wall: 'top',
    bay: { x: 4.2, z: -4.15 },
    entry: { x: 4.2, z: -3.15 },
    apron: { minX: 2.25, maxX: 6.15, minZ: -4.95, maxZ: -3.72 },
    lanePoints: [
      { x: 1.68, z: -1.48 },
      { x: 4.2, z: -2.55 },
      { x: 4.2, z: -3.95 },
    ],
    rackBoxes: [
      { minX: 2.45, maxX: 3.5, minZ: -4.85, maxZ: -4.05 },
      { minX: 4.9, maxX: 5.95, minZ: -4.85, maxZ: -4.05 },
    ],
  },
  {
    id: 'green',
    code: 'C4',
    nameVi: 'KHO XANH LÁ',
    nameEn: 'GREEN DEPOT',
    colorNameVi: 'Xanh lá',
    color: '#389e46',
    tier: 'near',
    basePoints: 10,
    wall: 'right',
    bay: { x: 6.15, z: 0.0 },
    entry: { x: 5.15, z: 0.0 },
    apron: { minX: 5.72, maxX: 6.95, minZ: -2.05, maxZ: 2.05 },
    lanePoints: [
      { x: 2.25, z: 0.0 },
      { x: 5.95, z: 0.0 },
    ],
    rackBoxes: [
      { minX: 6.05, maxX: 6.85, minZ: -1.85, maxZ: -0.75 },
      { minX: 6.05, maxX: 6.85, minZ: 0.75, maxZ: 1.85 },
    ],
  },
  {
    id: 'blue',
    code: 'C5',
    nameVi: 'KHO XANH DƯƠNG',
    nameEn: 'BLUE DEPOT',
    colorNameVi: 'Xanh dương',
    color: '#2a6ec9',
    tier: 'far',
    basePoints: 15,
    wall: 'bottom',
    bay: { x: 4.0, z: 4.15 },
    entry: { x: 4.0, z: 3.15 },
    apron: { minX: 1.95, maxX: 6.05, minZ: 3.72, maxZ: 4.95 },
    lanePoints: [
      { x: 1.68, z: 1.48 },
      { x: 4.0, z: 2.55 },
      { x: 4.0, z: 3.95 },
    ],
    rackBoxes: [
      { minX: 2.15, maxX: 3.25, minZ: 4.05, maxZ: 4.85 },
      { minX: 4.75, maxX: 5.85, minZ: 4.05, maxZ: 4.85 },
    ],
  },
  {
    id: 'purple',
    code: 'C7',
    nameVi: 'KHO TÍM',
    nameEn: 'PURPLE DEPOT',
    colorNameVi: 'Tím',
    color: '#7e3cb5',
    tier: 'far',
    basePoints: 15,
    wall: 'bottom',
    bay: { x: -4.0, z: 4.15 },
    entry: { x: -4.0, z: 3.15 },
    apron: { minX: -6.05, maxX: -1.95, minZ: 3.72, maxZ: 4.95 },
    lanePoints: [
      { x: -1.68, z: 1.48 },
      { x: -4.0, z: 2.55 },
      { x: -4.0, z: 3.95 },
    ],
    rackBoxes: [
      { minX: -5.85, maxX: -4.75, minZ: 4.05, maxZ: 4.85 },
      { minX: -3.25, maxX: -2.15, minZ: 4.05, maxZ: 4.85 },
    ],
  },
  {
    id: 'pink',
    code: 'C6',
    nameVi: 'KHO HỒNG',
    nameEn: 'PINK DEPOT',
    colorNameVi: 'Hồng',
    color: '#dc4688',
    tier: 'near',
    basePoints: 10,
    wall: 'left',
    bay: { x: -6.15, z: 0.0 },
    entry: { x: -5.15, z: 0.0 },
    apron: { minX: -6.95, maxX: -5.72, minZ: -2.05, maxZ: 2.05 },
    lanePoints: [
      { x: -2.25, z: 0.0 },
      { x: -5.95, z: 0.0 },
    ],
    rackBoxes: [
      { minX: -6.85, maxX: -6.05, minZ: -1.85, maxZ: -0.75 },
      { minX: -6.85, maxX: -6.05, minZ: 0.75, maxZ: 1.85 },
    ],
  },
];

export const DEPOT_BY_ID = Object.fromEntries(DEPOTS.map((d) => [d.id, d]));

export const FAULT_COLOR = '#1f232a';

export const DEFAULT_RULES = {
  matchDuration: 300,
  goldenRushEnabled: false,
  goldenRushSeconds: 30,
  goldenRushMultiplier: 2,
  wrongDepotPenalty: 0,
  retryLimit: 5,
  retryPenalty: -10,
  obstacleTouchPenalty: 0,
  obstacleDisplacePenalty: 0,
  obstacleDisplaceThreshold: 0.06,
  blockingSeconds: 3.0,
  blockingPenalty: 0,
  retryCooldown: 5.0,
  stuckTimeout: 5.0,
  cubesPerColor: 5,
  orangeCubeCount: 2,
  faultCubesEnabled: false,
  faultCubeCount: 3,
  robotRadius: 0.34,
  robotMaxSpeed: 2.45,
  capacity: 1,
};

export const TEAMS = {
  A: {
    id: 'A',
    name: 'ĐỘI A — ALPHA',
    shortName: 'ĐỘI A',
    accent: '#00e5ff',
    bodyColor: '#eef4fa',
    startX: -2.1,
    startZ: 3.75,
    startHeading: -Math.PI / 2,
  },
  B: {
    id: 'B',
    name: 'ĐỘI B — BETA',
    shortName: 'ĐỘI B',
    accent: '#b8ff00',
    bodyColor: '#262c36',
    startX: 2.1,
    startZ: 3.75,
    startHeading: -Math.PI / 2,
  },
};

export const OBSTACLE_SIZE = 0.5;

export const OBSTACLE_PRESETS = {
  standard: {
    label: 'Tiêu chuẩn (6)',
    positions: [
      { x: -2.9, z: -2.35 },
      { x: 2.9, z: -2.35 },
      { x: -4.1, z: -0.45 },
      { x: 4.1, z: 0.45 },
      { x: -2.9, z: 2.35 },
      { x: 2.9, z: 2.35 },
    ],
  },
  hard: {
    label: 'Khó (10)',
    positions: [
      { x: -2.9, z: -2.35 },
      { x: 2.9, z: -2.35 },
      { x: -4.1, z: -0.45 },
      { x: 4.1, z: 0.45 },
      { x: -2.9, z: 2.35 },
      { x: 2.9, z: 2.35 },
      { x: -0.55, z: -3.0 },
      { x: 0.55, z: 2.95 },
      { x: -4.75, z: 1.55 },
      { x: 4.75, z: -1.55 },
    ],
  },
  clear: {
    label: 'Không vật cản (0)',
    positions: [],
  },
};

export const STRATEGIES = {
  balanced: {
    id: 'balanced',
    label: 'Cân bằng (Tối ưu điểm/quãng đường)',
    shortLabel: 'Cân bằng',
    description: 'Ưu tiên kiện hàng gần robot kết hợp hệ số điểm kho.',
  },
  corner_hunter: {
    id: 'corner_hunter',
    label: 'Săn kho góc xa (+15đ)',
    shortLabel: 'Săn kho +15đ',
    description: 'Ưu tiên lấy hàng Đỏ, Vàng, Xanh dương, Tím để tối đa điểm mỗi chuyến.',
  },
  near_rusher: {
    id: 'near_rusher',
    label: 'Tốc độ kho gần (+10đ)',
    shortLabel: 'Tốc độ +10đ',
    description: 'Ưu tiên các kiện dễ giao đúng để tích lũy điểm.',
  },
  combo_specialist: {
    id: 'combo_specialist',
    label: 'Chinh phục đủ 7 kho',
    shortLabel: 'Đủ 7 kho',
    description: 'Ưu tiên giao các màu kho đội chưa hoàn thành để tìm chiến thắng tuyệt đối.',
  },
};

/**
 * Collect all static solid rectangles (rack footprints) for collision & pathfinding.
 */
export function getStaticRects() {
  const rects = [];
  for (const depot of DEPOTS) {
    for (const box of depot.rackBoxes) {
      rects.push({
        minX: box.minX,
        maxX: box.maxX,
        minZ: box.minZ,
        maxZ: box.maxZ,
        depotId: depot.id,
      });
    }
  }
  return rects;
}

/**
 * Validate whether an obstacle centered at (x, z) can be placed cleanly without blocking hub, bays, retry gate, or racks.
 */
export function validateObstaclePosition(x, z, existingObstacles = [], staticRects = getStaticRects()) {
  const halfObs = OBSTACLE_SIZE / 2;
  // Stay clear of outer walls so robots always have >= 1.1 units around perimeter
  if (Math.abs(x) > ARENA.halfW - 1.15 || Math.abs(z) > ARENA.halfD - 1.15) {
    return { ok: false, reason: 'Quá sát tường biên — cần chừa hành lang cho robot.' };
  }

  // Must remain outside Central Collection Hub (plus safety buffer)
  const distHub = Math.hypot(x, z);
  if (distHub < ARENA.hubRadius + 0.55) {
    return { ok: false, reason: 'Không được đặt vật cản trong Vòng tròn Thu gom Trung tâm.' };
  }

  // Keep both team start positions clear because Retry returns robots there.
  for (const team of Object.values(TEAMS)) {
    if (Math.hypot(x - team.startX, z - team.startZ) < 0.9) {
      return { ok: false, reason: `Không đặt vật cản gần vị trí xuất phát Đội ${team.id}.` };
    }
  }

  // Must remain outside every depot bay & entry docking zone
  for (const depot of DEPOTS) {
    const distBay = Math.hypot(x - depot.bay.x, z - depot.bay.z);
    const distEntry = Math.hypot(x - depot.entry.x, z - depot.entry.z);
    if (distBay < 1.25 || distEntry < 0.9) {
      return { ok: false, reason: `Không được chặn cửa ${depot.nameVi}.` };
    }
  }

  // Check static rack boxes
  for (const r of staticRects) {
    if (
      x + halfObs > r.minX - 0.55 &&
      x - halfObs < r.maxX + 0.55 &&
      z + halfObs > r.minZ - 0.55 &&
      z - halfObs < r.maxZ + 0.55
    ) {
      return { ok: false, reason: 'Quá sát giá kệ kho hàng.' };
    }
  }

  // Keep spacing >= 1.15 units between obstacles so lanes stay >= 1.5x robot width
  for (const obs of existingObstacles) {
    const ox = obs.homeX !== undefined ? obs.homeX : obs.x;
    const oz = obs.homeZ !== undefined ? obs.homeZ : obs.z;
    if (Math.hypot(x - ox, z - oz) < 1.2) {
      return { ok: false, reason: 'Quá gần vật cản khác (cần chừa ≥ 1.5× chiều rộng robot).' };
    }
  }

  return { ok: true, reason: '' };
}

/**
 * Generate N valid random obstacle coordinates.
 */
export function generateRandomObstacles(count = 7, staticRects = getStaticRects()) {
  const placed = [];
  let attempts = 0;
  while (placed.length < count && attempts < 500) {
    attempts += 1;
    const x = (Math.random() * 2 - 1) * (ARENA.halfW - 1.3);
    const z = (Math.random() * 2 - 1) * (ARENA.halfD - 1.3);
    const check = validateObstaclePosition(x, z, placed, staticRects);
    if (check.ok) {
      placed.push({
        x: Math.round(x * 20) / 20,
        z: Math.round(z * 20) / 20,
      });
    }
  }
  return placed;
}
