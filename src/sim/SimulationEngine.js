import {
  ARENA,
  DEFAULT_RULES,
  DEPOTS,
  FAULT_COLOR,
  OBSTACLE_PRESETS,
  OBSTACLE_SIZE,
  TEAMS,
  generateRandomObstacles,
  getStaticRects,
  validateObstaclePosition,
} from '../config/arenaConfig.js';
import { AutonomousRobot } from './AutonomousRobot.js';
import { Pathfinder } from './Pathfinder.js';
import { RuleEngine } from './RuleEngine.js';

/**
 * Main headless simulation engine coordinating 2 autonomous robots,
 * 7 shared depots, cargo cubes, physics collisions, obstacle displacement, and rules.
 */
export class SimulationEngine {
  constructor() {
    this.rules = { ...DEFAULT_RULES };
    this.staticRects = getStaticRects();
    this.pathfinder = new Pathfinder(0.2);
    this.ruleEngine = new RuleEngine(this.rules);
    this.speedMultiplier = 1;
    this.obstaclePreset = 'standard';
    this.strategies = { A: 'balanced', B: 'combo_specialist' };

    this.robots = [
      new AutonomousRobot('A', this.strategies.A),
      new AutonomousRobot('B', this.strategies.B),
    ];
    this.obstacles = [];
    this.cubes = [];
    this.depotSlotCounts = {};
    this.accumulator = 0;

    this.resetMatch();
  }

  resetMatch({ keepObstacles = false, autoStart = false } = {}) {
    this.ruleEngine.reset(this.rules);
    this.depotSlotCounts = Object.fromEntries(DEPOTS.map((d) => [d.id, 0]));

    if (!keepObstacles) {
      this.#applyObstaclePreset(this.obstaclePreset);
    } else {
      for (const obs of this.obstacles) {
        obs.x = obs.homeX;
        obs.z = obs.homeZ;
        obs.tiltX = 0;
        obs.tiltZ = 0;
        obs.displaced = false;
        obs.hitFlash = 0;
        obs.cooldown = { A: 0, B: 0 };
      }
    }

    this.pathfinder.rebuildGrid(this.staticRects, this.obstacles, this.rules.robotRadius);

    for (const r of this.robots) {
      r.strategy = this.strategies[r.team];
      r.reset();
    }

    this.#spawnHubCubes();

    this.ruleEngine.addEvent({
      type: 'info',
      title: 'Khởi tạo trận đấu',
      detail: `Chế độ: Tranh chung 7 kho • 100% Tự hành • Mỗi lượt 1 kiện • ${this.obstacles.length} vật cản.`,
    });

    if (autoStart) {
      this.start();
    }
  }

  start() {
    if (this.ruleEngine.phase === 'FINISHED') {
      this.resetMatch({ keepObstacles: true, autoStart: false });
    }
    this.ruleEngine.phase = 'RUNNING';
    for (const r of this.robots) {
      if (r.state === 'IDLE') {
        r.state = 'SEEK_CARGO';
      }
    }
  }

  pause() {
    if (this.ruleEngine.phase === 'RUNNING') {
      this.ruleEngine.phase = 'PAUSED';
    }
  }

  togglePause() {
    if (this.ruleEngine.phase === 'RUNNING') {
      this.pause();
    } else {
      this.start();
    }
  }

  setSpeed(mult) {
    this.speedMultiplier = mult;
  }

  setStrategy(teamId, strategy) {
    this.strategies[teamId] = strategy;
    const robot = this.robots.find((r) => r.team === teamId);
    if (robot) {
      robot.strategy = strategy;
      robot.replanTimer = 0;
    }
  }

  updateRules(partial) {
    const needsCubeRespawn =
      partial.faultCubesEnabled !== undefined &&
      partial.faultCubesEnabled !== this.rules.faultCubesEnabled;
    const durationChanged =
      partial.matchDuration !== undefined && partial.matchDuration !== this.rules.matchDuration;

    this.rules = { ...this.rules, ...partial };
    this.ruleEngine.rules = { ...this.rules };

    if (durationChanged && this.ruleEngine.phase === 'IDLE') {
      this.ruleEngine.timeRemaining = this.rules.matchDuration;
    }
    if (needsCubeRespawn && this.ruleEngine.phase === 'IDLE') {
      this.#spawnHubCubes();
    }
  }

  setObstaclePreset(presetName) {
    this.obstaclePreset = presetName;
    this.#applyObstaclePreset(presetName);
    this.pathfinder.rebuildGrid(this.staticRects, this.obstacles, this.rules.robotRadius);
    for (const r of this.robots) {
      r.replanTimer = 0;
    }
  }

  addObstacleAt(x, z) {
    const check = validateObstaclePosition(x, z, this.obstacles, this.staticRects);
    if (!check.ok) return check;
    const id = this.obstacles.reduce((m, o) => Math.max(m, o.id), 0) + 1;
    this.obstacles.push({
      id,
      homeX: x,
      homeZ: z,
      x,
      z,
      tiltX: 0,
      tiltZ: 0,
      displaced: false,
      hitFlash: 0,
      cooldown: { A: 0, B: 0 },
    });
    this.pathfinder.rebuildGrid(this.staticRects, this.obstacles, this.rules.robotRadius);
    for (const r of this.robots) r.replanTimer = 0;
    return { ok: true, id };
  }

  removeObstacleAt(x, z, maxDist = 0.6) {
    let bestIdx = -1;
    let bestD = maxDist;
    for (let i = 0; i < this.obstacles.length; i++) {
      const obs = this.obstacles[i];
      const d = Math.hypot(obs.x - x, obs.z - z);
      if (d < bestD) {
        bestD = d;
        bestIdx = i;
      }
    }
    if (bestIdx === -1) return false;
    this.obstacles.splice(bestIdx, 1);
    this.pathfinder.rebuildGrid(this.staticRects, this.obstacles, this.rules.robotRadius);
    for (const r of this.robots) r.replanTimer = 0;
    return true;
  }

  triggerRetry(teamId, reason = 'yêu cầu cứu hộ') {
    const robot = this.robots.find((r) => r.team === teamId);
    if (!robot || robot.state === 'RETRY_COOLDOWN') return;
    const stats = this.ruleEngine.stats[teamId];
    if (stats.retries >= this.rules.retryLimit) {
      this.ruleEngine.addEvent({ teamId, type: 'info', title: 'Hết lượt Retry', detail: `${TEAMS[teamId].shortName} đã dùng đủ ${this.rules.retryLimit} lần Retry.` });
      return;
    }

    // Return carried cube to hub
    if (robot.carrying) {
      this.#returnCubeToHub(robot.carrying);
      robot.carrying = null;
    }
    robot.targetCubeId = null;
    robot.targetDepotId = null;
    robot.path = [];
    robot.colorSensorHex = null;

    this.ruleEngine.recordRetry(teamId, reason, { x: robot.x, z: robot.z });

    // Return to the team's original starting position.
    const teamConfig = TEAMS[teamId];
    robot.x = teamConfig.startX;
    robot.z = teamConfig.startZ;
    robot.heading = teamConfig.startHeading;
    robot.vx = 0;
    robot.vz = 0;
    robot.speed = 0;
    robot.state = 'SEEK_CARGO';
    robot.retryTimer = 0;
    robot.anchorX = robot.x;
    robot.anchorZ = robot.z;
    robot.replanTimer = 0;
  }

  /**
   * Load curated scenarios to demonstrate specific competition rules live.
   */
  loadDemoScenario(scenarioId) {
    if (scenarioId === 'standard') {
      this.obstaclePreset = 'standard';
      this.resetMatch({ keepObstacles: false, autoStart: true });
      return;
    }

    if (scenarioId === 'obstacle_demo') {
      this.obstaclePreset = 'hard';
      this.resetMatch({ keepObstacles: false, autoStart: true });
      this.ruleEngine.addEvent({
        type: 'info',
        title: 'Kịch bản: Tránh vật cản',
        detail: 'Đội A và Đội B minh họa cách nhận biết, tránh vật cản.',
      });
      return;
    }

    if (scenarioId === 'wrong_depot_demo') {
      this.obstaclePreset = 'standard';
      this.resetMatch({ keepObstacles: false, autoStart: true });
      this.robots[0].demoForceWrongDepotOnce = true;
      this.ruleEngine.addEvent({
        type: 'info',
        title: 'Kịch bản: Giao sai kho',
        detail: 'Đội A giao nhầm kho và nhận 0 điểm cho lượt giao đó.',
      });
      return;
    }

  }

  getRemainingValidCubesCount() {
    let count = 0;
    for (let i = 0; i < this.cubes.length; i++) {
      if (this.cubes[i].status === 'HUB' && !this.cubes[i].isFault) count += 1;
    }
    return count;
  }

  step(rawDt) {
    if (this.ruleEngine.phase !== 'RUNNING') return;

    const dtScaled = Math.min(rawDt, 0.1) * this.speedMultiplier;
    const fixedDt = 1 / 60;
    this.accumulator += dtScaled;

    while (this.accumulator >= fixedDt) {
      this.accumulator -= fixedDt;
      this.#stepFixed(fixedDt);
      if (this.ruleEngine.phase !== 'RUNNING') {
        this.accumulator = 0;
        break;
      }
    }
  }

  #stepFixed(dt) {
    const prevGolden = this.ruleEngine.isGoldenRush();
    this.ruleEngine.elapsed += dt;
    this.ruleEngine.timeRemaining = Math.max(0, this.ruleEngine.timeRemaining - dt);
    const nowGolden = this.ruleEngine.isGoldenRush();

    if (!prevGolden && nowGolden) {
      this.ruleEngine.addEvent({
        type: 'bonus',
        delta: 0,
        title: 'GOLDEN RUSH ×2!',
        detail: `30 giây cuối bắt đầu — Toàn bộ kiện hàng giao đúng được nhân ${this.rules.goldenRushMultiplier}× điểm!`,
      });
    }

    // Decay obstacle flash & cooldowns
    for (const obs of this.obstacles) {
      if (obs.hitFlash > 0) obs.hitFlash = Math.max(0, obs.hitFlash - dt * 2.5);
      obs.tiltX *= Math.max(0, 1 - dt * 4);
      obs.tiltZ *= Math.max(0, 1 - dt * 4);
      if (obs.cooldown.A > 0) obs.cooldown.A = Math.max(0, obs.cooldown.A - dt);
      if (obs.cooldown.B > 0) obs.cooldown.B = Math.max(0, obs.cooldown.B - dt);
    }

    // Update each autonomous robot
    const [rA, rB] = this.robots;
    const commonCtx = {
      cubes: this.cubes,
      obstacles: this.obstacles,
      staticRects: this.staticRects,
      pathfinder: this.pathfinder,
      ruleEngine: this.ruleEngine,
      rules: this.rules,
      onDeliver: (robot, cube, depotId) => this.#handleDelivery(robot, cube, depotId),
      onRetryRequest: (robot, kind) => this.#handleRobotMonitorEvent(robot, kind),
    };

    rA.update(dt, { ...commonCtx, rival: rB });
    if (this.ruleEngine.phase === 'RUNNING') {
      rB.update(dt, { ...commonCtx, rival: rA });
    }

    // Resolve physical collisions
    this.#resolveCollisions();

    // Keep carried cubes locked in robot's front gripper tray
    for (const robot of this.robots) {
      if (robot.carrying) {
        const carryDist = 0.36;
        robot.carrying.x = robot.x + Math.cos(robot.heading) * carryDist;
        robot.carrying.z = robot.z + Math.sin(robot.heading) * carryDist;
      }
    }

    // The match ends at timeout or when one team completes the seven-depot sweep.
    if (this.ruleEngine.timeRemaining <= 0 || this.ruleEngine.phase === 'FINISHED') {
      this.#finishMatch();
    }
  }

  #handleDelivery(robot, cube, depotId) {
    const depot = DEPOTS.find((d) => d.id === depotId);
    const res = this.ruleEngine.scoreDelivery(robot.team, cube, depotId, depot.bay);

    if (res.ok) {
      cube.status = 'DELIVERED';
      cube.holderTeam = null;
      const idx = this.depotSlotCounts[depotId] || 0;
      this.depotSlotCounts[depotId] = idx + 1;
      const slot = this.#computeDepotStackPosition(depot, idx);
      cube.x = slot.x;
      cube.y = slot.y;
      cube.z = slot.z;

    } else {
      // Invalid cube returns to hub so the arena stays consistent
      this.#returnCubeToHub(cube);
    }
  }

  #handleRobotMonitorEvent(robot, kind) {
    if (kind === 'stuck') {
      this.triggerRetry(robot.team, 'kẹt đường > 5s');
    }
  }

  #resolveCollisions() {
    const rRadius = this.rules.robotRadius;
    const halfObs = OBSTACLE_SIZE * 0.5;
    let gridDirty = false;

    for (const robot of this.robots) {
      if (robot.state === 'RETRY_COOLDOWN') continue;

      // 1. Arena inner wall clamping
      const maxX = ARENA.halfW - ARENA.wallThickness * 0.5 - rRadius;
      const maxZ = ARENA.halfD - ARENA.wallThickness * 0.5 - rRadius;
      if (robot.x < -maxX) robot.x = -maxX;
      if (robot.x > maxX) robot.x = maxX;
      if (robot.z < -maxZ) robot.z = -maxZ;
      if (robot.z > maxZ) robot.z = maxZ;

      // 2. Static rack AABBs
      for (let i = 0; i < this.staticRects.length; i++) {
        const box = this.staticRects[i];
        const cx = Math.max(box.minX, Math.min(robot.x, box.maxX));
        const cz = Math.max(box.minZ, Math.min(robot.z, box.maxZ));
        const dx = robot.x - cx;
        const dz = robot.z - cz;
        const d2 = dx * dx + dz * dz;
        if (d2 < rRadius * rRadius) {
          const d = Math.sqrt(d2) || 0.001;
          const overlap = rRadius - d;
          robot.x += (dx / d) * overlap;
          robot.z += (dz / d) * overlap;
        }
      }

      // 3. Dynamic obstacles (robot pushes out + obstacle can shift slightly & trigger penalty)
      for (let i = 0; i < this.obstacles.length; i++) {
        const obs = this.obstacles[i];
        const minX = obs.x - halfObs;
        const maxX = obs.x + halfObs;
        const minZ = obs.z - halfObs;
        const maxZ = obs.z + halfObs;
        const cx = Math.max(minX, Math.min(robot.x, maxX));
        const cz = Math.max(minZ, Math.min(robot.z, maxZ));
        const dx = robot.x - cx;
        const dz = robot.z - cz;
        const d2 = dx * dx + dz * dz;

        if (d2 < rRadius * rRadius) {
          const d = Math.sqrt(d2) || 0.001;
          const overlap = rRadius - d;
          const nx = dx / d;
          const nz = dz / d;

          // Push robot out 82%, nudge obstacle 18%
          robot.x += nx * overlap * 0.85;
          robot.z += nz * overlap * 0.85;
          obs.x -= nx * Math.min(0.08, overlap * 0.45);
          obs.z -= nz * Math.min(0.08, overlap * 0.45);
          obs.tiltX = -nz * 0.22;
          obs.tiltZ = nx * 0.22;
          obs.hitFlash = 1;

          const shift = Math.hypot(obs.x - obs.homeX, obs.z - obs.homeZ);
          const isDisplaced = shift > this.rules.obstacleDisplaceThreshold;
          if (isDisplaced) {
            obs.displaced = true;
            gridDirty = true;
          }

          if (obs.cooldown[robot.team] <= 0) {
            obs.cooldown[robot.team] = isDisplaced ? 2.5 : 2.0;
            this.ruleEngine.recordObstacleContact(robot.team, obs.id, isDisplaced, {
              x: obs.x,
              z: obs.z,
            });
          }
        }
      }
    }

    // 4. Robot-vs-Robot separation
    const [rA, rB] = this.robots;
    if (rA.state !== 'RETRY_COOLDOWN' && rB.state !== 'RETRY_COOLDOWN') {
      const dx = rB.x - rA.x;
      const dz = rB.z - rA.z;
      const dist = Math.hypot(dx, dz);
      const minSep = rRadius * 2;
      if (dist > 1e-5 && dist < minSep) {
        const overlap = minSep - dist;
        const nx = dx / dist;
        const nz = dz / dist;
        if (rB.demoStallTimer > 0) {
          rA.x -= nx * overlap;
          rA.z -= nz * overlap;
        } else if (rA.demoStallTimer > 0) {
          rB.x += nx * overlap;
          rB.z += nz * overlap;
        } else {
          rA.x -= nx * overlap * 0.5;
          rA.z -= nz * overlap * 0.5;
          rB.x += nx * overlap * 0.5;
          rB.z += nz * overlap * 0.5;
        }
      }
    }

    if (gridDirty) {
      this.pathfinder.rebuildGrid(this.staticRects, this.obstacles, this.rules.robotRadius);
    }
  }

  #finishMatch() {
    this.ruleEngine.phase = 'FINISHED';
    this.ruleEngine.winnerResult = this.ruleEngine.computeWinner();
    const w = this.ruleEngine.winnerResult;
    const label =
      w.winner === 'DRAW' ? 'HÒA' : `${TEAMS[w.winner].shortName} CHIẾN THẮNG!`;
    this.ruleEngine.addEvent({
      teamId: w.winner === 'DRAW' ? null : w.winner,
      type: 'bonus',
      delta: 0,
      title: 'KẾT THÚC TRẬN ĐẤU',
      detail: `${label} — ${w.reason}`,
    });
  }

  #applyObstaclePreset(presetName) {
    let coords = [];
    if (presetName === 'random') {
      coords = generateRandomObstacles(7, this.staticRects);
    } else {
      const preset = OBSTACLE_PRESETS[presetName] || OBSTACLE_PRESETS.standard;
      coords = preset.positions;
    }

    this.obstacles = coords.map((pos, idx) => ({
      id: idx + 1,
      homeX: pos.x,
      homeZ: pos.z,
      x: pos.x,
      z: pos.z,
      tiltX: 0,
      tiltZ: 0,
      displaced: false,
      hitFlash: 0,
      cooldown: { A: 0, B: 0 },
    }));
  }

  #spawnHubCubes() {
    this.cubes = [];
    const orangeCount = this.rules.orangeCubeCount ?? 2;
    const perColor = this.rules.cubesPerColor;
    const specs = [];
    for (const depot of DEPOTS) {
      const count = depot.id === 'orange' ? orangeCount : perColor;
      for (let i = 0; i < count; i++) {
        specs.push({ depotId: depot.id, color: depot.color, isFault: false });
      }
    }
    if (this.rules.faultCubesEnabled) {
      for (let i = 0; i < this.rules.faultCubeCount; i++) {
        specs.push({ depotId: null, color: FAULT_COLOR, isFault: true });
      }
    }

    // Randomize every non-orange cargo cube throughout the central cargo annulus.
    const placed = [];
    let idCounter = 1;
    const minSpacing = 0.36;
    const orangeSpec = DEPOTS.find((depot) => depot.id === 'orange');
    const ordered = [
      ...Array.from({ length: orangeCount }, () => ({ depotId: orangeSpec.id, color: orangeSpec.color, isFault: false })),
      ...specs.filter((spec) => spec.depotId !== 'orange'),
    ];
    for (let i = ordered.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [ordered[i], ordered[j]] = [ordered[j], ordered[i]];
    }

    for (let i = 0; i < ordered.length; i++) {
      const spec = ordered[i];
      let px = 0;
      let pz = 0;
      let found = false;

      // Random sampling spreads cargo without forming color groups.
      for (let attempt = 0; attempt < 180; attempt++) {
        const r = 0.96 + Math.random() * 0.92;
        const angle = Math.random() * Math.PI * 2;
        const tx = Math.cos(angle) * r;
        const tz = Math.sin(angle) * r;

        let ok = true;
        for (const p of placed) {
          if (Math.hypot(tx - p.x, tz - p.z) < minSpacing) {
            ok = false;
            break;
          }
        }
        if (ok) {
          px = tx;
          pz = tz;
          found = true;
          break;
        }
      }

      // Keep the two orange C1 cubes in the central part of the cargo region.
      if (spec.depotId === 'orange') {
        const orangeIndex = placed.filter((cube) => cube.depotId === 'orange').length;
        const centers = [{ x: -0.24, z: 0.08 }, { x: 0.24, z: -0.08 }];
        px = centers[orangeIndex % centers.length].x;
        pz = centers[orangeIndex % centers.length].z;
        found = true;
      }

      if (!found) {
        // Dense random layouts can exhaust spacing attempts; retain random placement.
        const angle = Math.random() * Math.PI * 2;
        const radius = 0.96 + Math.random() * 0.92;
        px = Math.cos(angle) * radius;
        pz = Math.sin(angle) * radius;
      }

      const cube = {
        id: idCounter++,
        depotId: spec.depotId,
        color: spec.color,
        isFault: spec.isFault,
        x: px,
        y: 0.13,
        z: pz,
        yaw: ((i * 37) % 90) * (Math.PI / 180),
        status: 'HUB', // HUB | CARRIED | DELIVERED
        holderTeam: null,
      };
      placed.push(cube);
      this.cubes.push(cube);
    }
  }

  #returnCubeToHub(cube) {
    cube.status = 'HUB';
    cube.holderTeam = null;
    cube.y = 0.13;
    for (let attempt = 0; attempt < 80; attempt++) {
      const r = 0.98 + Math.random() * 0.9;
      const a = Math.random() * Math.PI * 2;
      const tx = Math.cos(a) * r;
      const tz = Math.sin(a) * r;
      const clear = this.cubes.every(
        (c) => c === cube || c.status !== 'HUB' || Math.hypot(c.x - tx, c.z - tz) > 0.34
      );
      if (clear) {
        cube.x = tx;
        cube.z = tz;
        return;
      }
    }
    cube.x = 0;
    cube.z = 1.35;
  }

  #computeDepotStackPosition(depot, index) {
    const col = index % 3;
    const layer = Math.floor(index / 3);
    const y = 0.13 + layer * 0.25;
    if (depot.wall === 'top') {
      return {
        x: depot.bay.x + (col - 1) * 0.34,
        y,
        z: -4.65,
      };
    }
    if (depot.wall === 'bottom') {
      return {
        x: depot.bay.x + (col - 1) * 0.34,
        y,
        z: 4.65,
      };
    }
    if (depot.wall === 'left') {
      return {
        x: -6.65,
        y,
        z: depot.bay.z + (col - 1) * 0.34,
      };
    }
    // right
    return {
      x: 6.65,
      y,
      z: depot.bay.z + (col - 1) * 0.34,
    };
  }
}
