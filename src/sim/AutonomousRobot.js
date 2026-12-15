import {
  ARENA,
  DEPOTS,
  DEPOT_BY_ID,
  OBSTACLE_SIZE,
  TEAMS,
} from '../config/arenaConfig.js';

const LIDAR_ANGLES = [-1.1, -0.72, -0.36, 0, 0.36, 0.72, 1.1];
const LIDAR_MAX_RANGE = 2.25;

function normalizeAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function rayAABB(ox, oz, dx, dz, minX, maxX, minZ, maxZ, maxDist) {
  let tmin = 0;
  let tmax = maxDist;

  if (Math.abs(dx) < 1e-8) {
    if (ox < minX || ox > maxX) return Infinity;
  } else {
    const invD = 1 / dx;
    let t1 = (minX - ox) * invD;
    let t2 = (maxX - ox) * invD;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return Infinity;
  }

  if (Math.abs(dz) < 1e-8) {
    if (oz < minZ || oz > maxZ) return Infinity;
  } else {
    const invD = 1 / dz;
    let t1 = (minZ - oz) * invD;
    let t2 = (maxZ - oz) * invD;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return Infinity;
  }

  return tmin >= 0 && tmin <= maxDist ? tmin : Infinity;
}

function rayCircle(ox, oz, dx, dz, cx, cz, r, maxDist) {
  const fx = ox - cx;
  const fz = oz - cz;
  const b = 2 * (fx * dx + fz * dz);
  const c = fx * fx + fz * fz - r * r;
  const disc = b * b - 4 * c;
  if (disc < 0) return Infinity;
  const sqrtD = Math.sqrt(disc);
  const t1 = (-b - sqrtD) * 0.5;
  if (t1 >= 0 && t1 <= maxDist) return t1;
  return Infinity;
}

export const ROBOT_STATE_LABELS = {
  IDLE: 'Sẵn sàng',
  SEEK_CARGO: 'Tìm hàng tại vòng tâm',
  PICKUP: 'Gắp kiện hàng',
  DELIVER: 'Vận chuyển về kho',
  DROP_OFF: 'Trả hàng vào kho',
  RETURN_HUB: 'Quay về vòng thu gom',
  RETRY_COOLDOWN: 'Đóng băng Retry',
};

/**
 * Autonomous AGV agent with 7-ray LiDAR, A* path tracking,
 * strict capacity=1 enforcement, strategy scoring, and stuck/blocking recovery.
 */
export class AutonomousRobot {
  constructor(teamId, strategy = 'balanced') {
    this.team = teamId;
    this.id = `robot-${teamId}`;
    this.strategy = strategy;
    this.reset();
  }

  reset() {
    const cfg = TEAMS[this.team];
    this.x = cfg.startX;
    this.z = cfg.startZ;
    this.heading = cfg.startHeading;
    this.vx = 0;
    this.vz = 0;
    this.speed = 0;
    this.state = 'IDLE';
    this.carrying = null; // strict capacity = 1
    this.targetCubeId = null;
    this.targetDepotId = null;
    this.path = [];
    this.replanTimer = 0;
    this.actionTimer = 0;
    this.gripperOpen = 1; // 1 = open, 0 = closed holding cube
    this.lidarTurretAngle = 0;
    this.colorSensorHex = null;
    this.lidarRays = LIDAR_ANGLES.map((angleOffset) => ({
      angleOffset,
      dist: LIDAR_MAX_RANGE,
      hitType: 'none',
    }));

    // Stuck & Blocking monitors
    this.anchorX = this.x;
    this.anchorZ = this.z;
    this.anchorTimer = 0;
    this.blockingTimer = 0;
    this.evadeTimer = 0;
    this.evadeSign = this.team === 'A' ? 1 : -1;
    this.retryTimer = 0;
    this.statusBanner = '';

    // Demo scenario overrides (cleared once triggered)
    this.demoIgnoreObstaclesOnce = false;
    this.demoForceWrongDepotOnce = false;
    this.demoForceFaultCubeOnce = false;
    this.demoStallTimer = 0;
  }

  castLidar(staticRects, obstacles, rival, robotRadius) {
    const halfObs = OBSTACLE_SIZE * 0.5;
    for (let i = 0; i < LIDAR_ANGLES.length; i++) {
      const angle = this.heading + LIDAR_ANGLES[i];
      const dx = Math.cos(angle);
      const dz = Math.sin(angle);
      let bestDist = LIDAR_MAX_RANGE;
      let hitType = 'none';

      // Arena walls
      if (dx > 1e-6) {
        const d = (ARENA.halfW - this.x) / dx;
        if (d > 0 && d < bestDist) {
          bestDist = d;
          hitType = 'wall';
        }
      } else if (dx < -1e-6) {
        const d = (-ARENA.halfW - this.x) / dx;
        if (d > 0 && d < bestDist) {
          bestDist = d;
          hitType = 'wall';
        }
      }
      if (dz > 1e-6) {
        const d = (ARENA.halfD - this.z) / dz;
        if (d > 0 && d < bestDist) {
          bestDist = d;
          hitType = 'wall';
        }
      } else if (dz < -1e-6) {
        const d = (-ARENA.halfD - this.z) / dz;
        if (d > 0 && d < bestDist) {
          bestDist = d;
          hitType = 'wall';
        }
      }

      // Static racks
      for (let r = 0; r < staticRects.length; r++) {
        const box = staticRects[r];
        const d = rayAABB(this.x, this.z, dx, dz, box.minX, box.maxX, box.minZ, box.maxZ, bestDist);
        if (d < bestDist) {
          bestDist = d;
          hitType = 'wall';
        }
      }

      // Dynamic obstacles
      for (let o = 0; o < obstacles.length; o++) {
        const obs = obstacles[o];
        const d = rayAABB(
          this.x,
          this.z,
          dx,
          dz,
          obs.x - halfObs,
          obs.x + halfObs,
          obs.z - halfObs,
          obs.z + halfObs,
          bestDist
        );
        if (d < bestDist) {
          bestDist = d;
          hitType = 'obstacle';
        }
      }

      // Rival robot
      if (rival && rival.state !== 'RETRY_COOLDOWN') {
        const d = rayCircle(this.x, this.z, dx, dz, rival.x, rival.z, robotRadius, bestDist);
        if (d < bestDist) {
          bestDist = d;
          hitType = 'rival';
        }
      }

      this.lidarRays[i].dist = bestDist;
      this.lidarRays[i].hitType = hitType;
    }
  }

  selectTargetCube(cubes, ruleEngine, rival) {
    // Enforce capacity = 1
    if (this.carrying) return null;

    const stats = ruleEngine.stats[this.team];
    const isGolden = ruleEngine.isGoldenRush();
    const mult = isGolden ? ruleEngine.rules.goldenRushMultiplier : 1;

    // Demo fault cube override
    if (this.demoForceFaultCubeOnce) {
      const fault = cubes.find((c) => c.status === 'HUB' && c.isFault);
      if (fault) return fault;
    }

    let bestCube = null;
    let bestUtility = -Infinity;

    for (let i = 0; i < cubes.length; i++) {
      const cube = cubes[i];
      if (cube.status !== 'HUB') continue;
      if (cube.isFault) continue; // Autonomous color sensor filters out black fault cubes

      const depot = DEPOT_BY_ID[cube.depotId];
      const distToCube = Math.hypot(cube.x - this.x, cube.z - this.z);
      const distCubeToDepot = Math.hypot(depot.bay.x - cube.x, depot.bay.z - cube.z);
      const totalDist = distToCube + distCubeToDepot;

      let value = depot.basePoints * mult;

      // Strategy weights
      if (this.strategy === 'corner_hunter') {
        value += depot.tier === 'far' ? 14 : -4;
      } else if (this.strategy === 'near_rusher') {
        value += depot.tier === 'near' ? 12 : -5;
      } else if (this.strategy === 'combo_specialist') {
        if (!stats.deliveredDepots.has(cube.depotId)) {
          value += 18;
        }
      } else {
        // Balanced strategy mildly favors depots not yet completed by this team.
        if (!stats.deliveredDepots.has(cube.depotId)) {
          value += 4;
        }
      }

      // Soft de-confliction if rival is already targeting and much closer
      if (rival && rival.targetCubeId === cube.id) {
        const rivalDist = Math.hypot(cube.x - rival.x, cube.z - rival.z);
        if (rivalDist + 0.25 < distToCube) {
          value -= 16;
        }
      }

      // Slight tie-breaker jitter based on team id so A and B naturally diverge at t=0
      const sideBias =
        this.team === 'A' ? (cube.x < 0 ? 1.8 : 0) : cube.x > 0 ? 1.8 : 0;

      const utility = (value + sideBias) / Math.max(1.2, totalDist);
      if (utility > bestUtility) {
        bestUtility = utility;
        bestCube = cube;
      }
    }

    return bestCube;
  }

  selectDeliveryDepot(carriedCube) {
    if (this.demoForceWrongDepotOnce) {
      this.demoForceWrongDepotOnce = false;
      const other = DEPOTS.find((d) => d.id !== carriedCube.depotId);
      if (other) return other.id;
    }
    if (carriedCube.isFault) {
      // Fault cube mistakenly delivered to nearest depot in fault demo
      let nearest = DEPOTS[0];
      let minD = Infinity;
      for (const d of DEPOTS) {
        const dist = Math.hypot(d.bay.x - this.x, d.bay.z - this.z);
        if (dist < minD) {
          minD = dist;
          nearest = d;
        }
      }
      return nearest.id;
    }
    return carriedCube.depotId;
  }

  update(dt, ctx) {
    const {
      cubes,
      obstacles,
      staticRects,
      rival,
      pathfinder,
      ruleEngine,
      rules,
      onDeliver,
      onRetryRequest,
    } = ctx;

    this.lidarTurretAngle += dt * 5.2;
    this.castLidar(staticRects, obstacles, rival, rules.robotRadius);

    // Demo forced stall (simulates a robot stalling in front of rival for blocking demo)
    if (this.demoStallTimer > 0) {
      this.demoStallTimer -= dt;
      this.vx = 0;
      this.vz = 0;
      this.speed = 0;
      this.statusBanner = 'KẸT / CHẶN ĐƯỜNG';
      return;
    }

    if (this.state === 'RETRY_COOLDOWN') {
      this.vx = 0;
      this.vz = 0;
      this.speed = 0;
      this.gripperOpen = Math.min(1, this.gripperOpen + dt * 4);
      this.retryTimer -= dt;
      this.statusBanner = `RETRY ${Math.max(0, Math.ceil(this.retryTimer))}s`;
      if (this.retryTimer <= 0) {
        this.statusBanner = '';
        this.anchorX = this.x;
        this.anchorZ = this.z;
        this.anchorTimer = 0;
        this.blockingTimer = 0;
        this.state = 'SEEK_CARGO';
        this.replanTimer = 0;
      }
      return;
    }

    this.statusBanner = '';

    // Smooth gripper animation
    const desiredGripper = this.carrying ? 0 : 1;
    this.gripperOpen += (desiredGripper - this.gripperOpen) * Math.min(1, dt * 10);

    if (this.state === 'IDLE') {
      this.state = 'SEEK_CARGO';
      this.replanTimer = 0;
    }

    // 1. SEEK_CARGO
    if (this.state === 'SEEK_CARGO') {
      if (this.carrying) {
        this.state = 'DELIVER';
        this.replanTimer = 0;
        return;
      }

      let target = cubes.find((c) => c.id === this.targetCubeId && c.status === 'HUB');
      if (!target) {
        target = this.selectTargetCube(cubes, ruleEngine, rival);
        this.targetCubeId = target ? target.id : null;
        this.replanTimer = 0;
      }

      if (!target) {
        // No valid cubes left in hub -> return toward hub center standby
        this.#followGoal(
          this.team === 'A' ? -0.55 : 0.55,
          0,
          dt,
          pathfinder,
          obstacles,
          rival,
          rules,
          false
        );
        this.#checkStuckAndBlocking(dt, rival, rules, onRetryRequest);
        return;
      }

      const dist = Math.hypot(target.x - this.x, target.z - this.z);
      if (dist <= 0.44) {
        // Enter PICKUP state
        this.state = 'PICKUP';
        this.actionTimer = 0.22;
        this.colorSensorHex = target.color;
        this.vx = 0;
        this.vz = 0;
        this.speed = 0;
        return;
      }

      // Periodically re-evaluate if rival took closer or better target
      this.replanTimer -= dt;
      if (this.replanTimer <= 0 || this.path.length === 0) {
        const refreshed = this.selectTargetCube(cubes, ruleEngine, rival);
        if (refreshed) {
          this.targetCubeId = refreshed.id;
          target = refreshed;
        }
        this.path = pathfinder.findPath(this.x, this.z, target.x, target.z);
        this.replanTimer = 0.45;
      }

      this.#followPath(dt, obstacles, rival, rules, true);
      this.#checkStuckAndBlocking(dt, rival, rules, onRetryRequest);
      return;
    }

    // 2. PICKUP (strict capacity === 1)
    if (this.state === 'PICKUP') {
      const target = cubes.find((c) => c.id === this.targetCubeId && c.status === 'HUB');
      if (!target || this.carrying !== null) {
        this.targetCubeId = null;
        this.state = 'SEEK_CARGO';
        this.replanTimer = 0;
        return;
      }

      // Face the cube smoothly while closing gripper
      const angleToCube = Math.atan2(target.z - this.z, target.x - this.x);
      this.heading = this.#rotateToward(this.heading, angleToCube, dt * 8);
      this.actionTimer -= dt;
      this.gripperOpen = Math.max(0, this.actionTimer / 0.22);

      if (this.actionTimer <= 0) {
        target.status = 'CARRIED';
        target.holderTeam = this.team;
        this.carrying = target;
        this.demoForceFaultCubeOnce = false;
        this.targetCubeId = null;
        this.targetDepotId = this.selectDeliveryDepot(target);
        this.state = 'DELIVER';
        this.replanTimer = 0;
        this.anchorX = this.x;
        this.anchorZ = this.z;
        this.anchorTimer = 0;
      }
      return;
    }

    // 3. DELIVER
    if (this.state === 'DELIVER') {
      if (!this.carrying) {
        this.state = 'SEEK_CARGO';
        this.replanTimer = 0;
        return;
      }
      const depot = DEPOT_BY_ID[this.targetDepotId];
      const distBay = Math.hypot(depot.bay.x - this.x, depot.bay.z - this.z);
      if (distBay <= 0.36) {
        this.state = 'DROP_OFF';
        this.actionTimer = 0.2;
        this.vx = 0;
        this.vz = 0;
        this.speed = 0;
        return;
      }

      this.replanTimer -= dt;
      if (this.replanTimer <= 0 || this.path.length === 0) {
        if (this.demoIgnoreObstaclesOnce) {
          this.path = [{ x: depot.bay.x, z: depot.bay.z }];
          this.replanTimer = 0.6;
        } else {
          // Route via depot entry then bay for clean straight docking
          const distEntry = Math.hypot(depot.entry.x - this.x, depot.entry.z - this.z);
          if (distEntry > 0.75) {
            const p = pathfinder.findPath(this.x, this.z, depot.entry.x, depot.entry.z);
            p.push({ x: depot.bay.x, z: depot.bay.z });
            this.path = p;
          } else {
            this.path = [{ x: depot.bay.x, z: depot.bay.z }];
          }
          this.replanTimer = 0.45;
        }
      }

      const useRepulsion =
        !this.demoIgnoreObstaclesOnce &&
        distBay > 0.85 &&
        !(rival && rival.demoStallTimer > 0);
      this.#followPath(dt, obstacles, rival, rules, useRepulsion);
      this.#checkStuckAndBlocking(dt, rival, rules, onRetryRequest);
      return;
    }

    // 4. DROP_OFF
    if (this.state === 'DROP_OFF') {
      const depot = DEPOT_BY_ID[this.targetDepotId];
      if (depot) {
        const angleToBay = Math.atan2(depot.bay.z - this.z, depot.bay.x - this.x);
        this.heading = this.#rotateToward(this.heading, angleToBay, dt * 8);
      }
      this.actionTimer -= dt;
      this.gripperOpen = Math.min(1, 1 - this.actionTimer / 0.2);

      if (this.actionTimer <= 0) {
        const cube = this.carrying;
        const depotId = this.targetDepotId;
        this.carrying = null;
        this.targetDepotId = null;
        this.colorSensorHex = null;
        this.demoIgnoreObstaclesOnce = false;
        if (cube && depotId) {
          onDeliver(this, cube, depotId);
        }
        this.state = 'RETURN_HUB';
        this.replanTimer = 0;
        this.anchorX = this.x;
        this.anchorZ = this.z;
        this.anchorTimer = 0;
      }
      return;
    }

    // 5. RETURN_HUB
    if (this.state === 'RETURN_HUB') {
      const nextTarget = this.selectTargetCube(cubes, ruleEngine, rival);
      if (nextTarget) {
        this.targetCubeId = nextTarget.id;
        this.state = 'SEEK_CARGO';
        this.replanTimer = 0;
        return;
      }
      const distCenter = Math.hypot(this.x, this.z);
      if (distCenter < 0.9) {
        this.state = 'SEEK_CARGO';
        this.replanTimer = 0;
        return;
      }
      this.#followGoal(
        this.team === 'A' ? -0.45 : 0.45,
        0,
        dt,
        pathfinder,
        obstacles,
        rival,
        rules,
        true
      );
      this.#checkStuckAndBlocking(dt, rival, rules, onRetryRequest);
    }
  }

  #followGoal(gx, gz, dt, pathfinder, obstacles, rival, rules, useRepulsion) {
    this.replanTimer -= dt;
    if (this.replanTimer <= 0 || this.path.length === 0) {
      this.path = pathfinder.findPath(this.x, this.z, gx, gz);
      this.replanTimer = 0.5;
    }
    this.#followPath(dt, obstacles, rival, rules, useRepulsion);
  }

  #followPath(dt, obstacles, rival, rules, useRepulsion) {
    while (this.path.length > 1) {
      const wp = this.path[0];
      if (Math.hypot(wp.x - this.x, wp.z - this.z) < 0.28) {
        this.path.shift();
      } else {
        break;
      }
    }

    const wp = this.path[0];
    if (!wp) {
      this.vx = 0;
      this.vz = 0;
      this.speed = 0;
      return;
    }

    const dx = wp.x - this.x;
    const dz = wp.z - this.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 1e-4) {
      this.vx = 0;
      this.vz = 0;
      this.speed = 0;
      return;
    }

    let dirX = dx / dist;
    let dirZ = dz / dist;

    if (useRepulsion) {
      // Soft obstacle repulsion from LiDAR / obstacle proximity
      const safeObsDist = rules.robotRadius + OBSTACLE_SIZE * 0.5 + 0.32;
      for (let i = 0; i < obstacles.length; i++) {
        const obs = obstacles[i];
        const ox = this.x - obs.x;
        const oz = this.z - obs.z;
        const od = Math.hypot(ox, oz);
        if (od > 1e-4 && od < safeObsDist) {
          const push = ((safeObsDist - od) / safeObsDist) * 1.15;
          dirX += (ox / od) * push;
          dirZ += (oz / od) * push;
        }
      }

      // Cooperative rival avoidance + right-hand passing rule
      if (rival && rival.state !== 'RETRY_COOLDOWN') {
        const rx = this.x - rival.x;
        const rz = this.z - rival.z;
        const rd = Math.hypot(rx, rz);
        const safeRival = rules.robotRadius * 2 + 0.42;
        if (rd > 1e-4 && rd < safeRival) {
          const push = ((safeRival - rd) / safeRival) * 1.35;
          // Tangential side-step component breaks head-on deadlock
          const tx = -rz / rd;
          const tz = rx / rd;
          dirX += (rx / rd) * push + tx * this.evadeSign * push * 0.65;
          dirZ += (rz / rd) * push + tz * this.evadeSign * push * 0.65;
        }
      }
    }

    if (this.evadeTimer > 0) {
      this.evadeTimer -= dt;
      // Back away slightly from rival
      if (rival) {
        const rx = this.x - rival.x;
        const rz = this.z - rival.z;
        const rd = Math.max(0.05, Math.hypot(rx, rz));
        dirX = rx / rd + (-rz / rd) * this.evadeSign * 0.7;
        dirZ = rz / rd + (rx / rd) * this.evadeSign * 0.7;
      }
    }

    const len = Math.hypot(dirX, dirZ) || 1;
    dirX /= len;
    dirZ /= len;

    const targetHeading = Math.atan2(dirZ, dirX);
    const angleDiff = Math.abs(normalizeAngle(targetHeading - this.heading));
    this.heading = this.#rotateToward(this.heading, targetHeading, dt * 6.8);

    // Slow down on sharp turns or final approach
    const turnFactor = Math.max(0.35, 1 - angleDiff / Math.PI);
    const approachFactor = this.path.length === 1 && dist < 0.6 ? Math.max(0.45, dist / 0.6) : 1;
    const speed = rules.robotMaxSpeed * turnFactor * approachFactor;

    this.vx = Math.cos(this.heading) * speed;
    this.vz = Math.sin(this.heading) * speed;
    this.speed = speed;
    this.x += this.vx * dt;
    this.z += this.vz * dt;
  }

  #checkStuckAndBlocking(dt, rival, rules, onRetryRequest) {
    const moved = Math.hypot(this.x - this.anchorX, this.z - this.anchorZ);
    if (moved > 0.24) {
      this.anchorX = this.x;
      this.anchorZ = this.z;
      this.anchorTimer = 0;
      this.blockingTimer = 0;
      return;
    }

    this.anchorTimer += dt;

    // Check if stuck right next to rival robot
    const nearRival =
      rival &&
      rival.state !== 'RETRY_COOLDOWN' &&
      Math.hypot(this.x - rival.x, this.z - rival.z) < rules.robotRadius * 2 + 0.35;

    if (nearRival) {
      this.blockingTimer += dt;
      if (this.blockingTimer >= rules.blockingSeconds) {
        // Offender is whichever robot is moving slower / stalling, or tie-break by team
        const rivalMoving = rival.speed > this.speed + 0.15;
        if (this.demoStallTimer <= 0 && !rivalMoving) {
          this.blockingTimer = 0;
          this.evadeTimer = 0.85;
          this.evadeSign *= -1;
          onRetryRequest(this, 'blocking');
          return;
        }
      }
    } else {
      this.blockingTimer = 0;
    }

    if (this.anchorTimer >= rules.stuckTimeout) {
      this.anchorTimer = 0;
      onRetryRequest(this, 'stuck');
    }
  }

  #rotateToward(current, target, maxStep) {
    const diff = normalizeAngle(target - current);
    if (Math.abs(diff) <= maxStep) return target;
    return normalizeAngle(current + Math.sign(diff) * maxStep);
  }
}
