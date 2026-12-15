import { DEPOT_BY_ID, DEPOTS, TEAMS } from '../config/arenaConfig.js';

function createTeamStats(teamId) {
  return {
    teamId,
    score: 0,
    validDeliveries: 0,
    nearCount: 0,
    farCount: 0,
    nearPoints: 0,
    farPoints: 0,
    goldenBonusPoints: 0,
    comboCount: 0,
    comboBonusPoints: 0,
    fullSweepAwarded: false,
    fullSweepPoints: 0,
    clearFinisherPoints: 0,
    wrongDeliveries: 0,
    obstacleTouches: 0,
    obstacleDisplaces: 0,
    blockingFouls: 0,
    retries: 0,
    penaltyPoints: 0,
    comboStreakColors: [],
    deliveredDepots: new Set(),
    lastValidDeliveryTime: Infinity,
  };
}

/**
 * Enforces Robo2026 match timer, scoring, combos, penalties, retry records,
 * tie-breaker winner computation, and live Referee event logging.
 */
export class RuleEngine {
  constructor(rules) {
    this.rules = { ...rules };
    this.reset(rules);
  }

  reset(rules = this.rules) {
    this.rules = { ...rules };
    this.phase = 'IDLE'; // IDLE | RUNNING | PAUSED | FINISHED
    this.elapsed = 0;
    this.timeRemaining = this.rules.matchDuration;
    this.nextEventId = 1;
    this.events = [];
    this.popups = [];
    this.depotFlashQueue = [];
    this.stats = {
      A: createTeamStats('A'),
      B: createTeamStats('B'),
    };
    this.winnerResult = null;
  }

  isGoldenRush() {
    if (!this.rules.goldenRushEnabled) return false;
    return this.timeRemaining <= this.rules.goldenRushSeconds && this.timeRemaining > 0;
  }

  formatClock(seconds = this.timeRemaining) {
    const clamped = Math.max(0, Math.ceil(seconds));
    const m = Math.floor(clamped / 60);
    const s = clamped % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  addEvent({ teamId = null, type, delta = 0, title, detail, worldPos = null }) {
    const ev = {
      id: this.nextEventId++,
      elapsed: this.elapsed,
      clock: this.formatClock(),
      teamId,
      type, // 'score' | 'bonus' | 'penalty' | 'retry' | 'info'
      delta,
      title,
      detail,
      worldPos,
    };
    this.events.unshift(ev);
    if (this.events.length > 80) {
      this.events.length = 80;
    }

    if (worldPos && (delta !== 0 || type === 'retry' || type === 'bonus')) {
      const sign = delta > 0 ? `+${delta}` : delta < 0 ? `${delta}` : '';
      const shortText =
        type === 'retry'
          ? `RETRY ${this.rules.retryPenalty}đ`
          : type === 'bonus'
          ? `${sign} ${title}`
          : `${sign}đ`;
      this.popups.push({
        id: ev.id,
        text: shortText,
        type,
        teamId,
        worldPos: { x: worldPos.x, y: 1.05, z: worldPos.z },
        ttl: 1.85,
      });
    }
    return ev;
  }

  consumePopups() {
    if (this.popups.length === 0) return [];
    const copy = this.popups.slice();
    this.popups.length = 0;
    return copy;
  }

  consumeDepotFlashes() {
    if (this.depotFlashQueue.length === 0) return [];
    const copy = this.depotFlashQueue.slice();
    this.depotFlashQueue.length = 0;
    return copy;
  }

  scoreDelivery(teamId, cube, depotId, worldPos) {
    const st = this.stats[teamId];
    const depot = DEPOT_BY_ID[depotId];
    const teamName = TEAMS[teamId].shortName;

    // Wrong depot or black fault cube
    if (cube.isFault || cube.depotId !== depotId) {
      const pointsDelta = 0;
      st.wrongDeliveries += 1;
      this.depotFlashQueue.push({ depotId, ok: false });

      const reason = cube.isFault
        ? `giao nhầm hàng lỗi (Đen) vào ${depot.nameVi}`
        : `giao hàng ${DEPOT_BY_ID[cube.depotId].colorNameVi} vào nhầm ${depot.nameVi}`;

      this.addEvent({
        teamId,
        type: 'info',
        delta: 0,
        title: 'Giao sai kho',
        detail: `${teamName} ${reason} (0 điểm).`,
        worldPos,
      });
      return { ok: false, pointsDelta };
    }

    // Valid delivery
    const base = depot.basePoints;
    const isGolden = this.isGoldenRush();
    const mult = isGolden ? this.rules.goldenRushMultiplier : 1;
    const earned = base * mult;
    const goldenExtra = earned - base;

    st.score += earned;
    st.validDeliveries += 1;
    st.lastValidDeliveryTime = this.elapsed;
    if (depot.tier === 'near') {
      st.nearCount += 1;
      st.nearPoints += base;
    } else {
      st.farCount += 1;
      st.farPoints += base;
    }
    if (goldenExtra > 0) {
      st.goldenBonusPoints += goldenExtra;
    }

    this.depotFlashQueue.push({ depotId, ok: true });

    const rushTag = isGolden ? ' [Golden Rush ×2]' : '';
    this.addEvent({
      teamId,
      type: 'score',
      delta: earned,
      title: `Giao đúng ${depot.nameVi}`,
      detail: `${teamName} giao kiện ${depot.colorNameVi} vào ${depot.nameVi} (+${earned}đ${rushTag}).`,
      worldPos,
    });

    // Absolute victory: the first team to make one correct delivery to every depot wins.
    st.deliveredDepots.add(depotId);
    if (st.deliveredDepots.size === DEPOTS.length) {
      st.fullSweepAwarded = true;
      this.winnerResult = { winner: teamId, reason: `${teamName} giao đúng ít nhất 1 kiện vào cả 7 kho — chiến thắng tuyệt đối.` };
      this.phase = 'FINISHED';
      this.addEvent({
        teamId,
        type: 'bonus',
        delta: 0,
        title: 'CHIẾN THẮNG TUYỆT ĐỐI!',
        detail: `${teamName} đã giao đúng ít nhất 1 kiện vào cả 7 kho.`,
        worldPos: { x: worldPos.x, z: worldPos.z },
      });
    }

    return { ok: true, pointsDelta: earned };
  }

  recordObstacleContact(teamId, obstacleId, displaced, worldPos) {
    const st = this.stats[teamId];
    const teamName = TEAMS[teamId].shortName;
    if (displaced) {
      const penalty = this.rules.obstacleDisplacePenalty;
      st.score += penalty;
      st.penaltyPoints += penalty;
      st.obstacleDisplaces += 1;
      this.addEvent({
        teamId,
        type: 'penalty',
        delta: penalty,
        title: 'Xô lệch vật cản',
        detail: `${teamName} đẩy lệch vật cản #${obstacleId} khỏi ô chuẩn (${penalty}đ).`,
        worldPos,
      });
    } else {
      const penalty = this.rules.obstacleTouchPenalty;
      st.score += penalty;
      st.penaltyPoints += penalty;
      st.obstacleTouches += 1;
      this.addEvent({
        teamId,
        type: 'penalty',
        delta: penalty,
        title: 'Chạm vật cản',
        detail: `${teamName} va chạm nhẹ vật cản #${obstacleId} (${penalty}đ).`,
        worldPos,
      });
    }
  }

  recordBlockingFoul(offenderTeamId, worldPos) {
    const st = this.stats[offenderTeamId];
    const teamName = TEAMS[offenderTeamId].shortName;
    const penalty = this.rules.blockingPenalty;
    st.score += penalty;
    st.penaltyPoints += penalty;
    st.blockingFouls += 1;
    this.addEvent({
      teamId: offenderTeamId,
      type: 'penalty',
      delta: penalty,
      title: 'Lỗi Blocking (>3s)',
      detail: `${teamName} cản đường đối thủ quá ${this.rules.blockingSeconds}s (${penalty}đ) — buộc lùi nhường đường.`,
      worldPos,
    });
  }

  recordRetry(teamId, reason, worldPos) {
    const st = this.stats[teamId];
    const teamName = TEAMS[teamId].shortName;
    if (st.retries >= this.rules.retryLimit) return false;
    st.retries += 1;
    const penalty = this.rules.retryPenalty;
    st.score += penalty;
    st.penaltyPoints += penalty;
    this.addEvent({
      teamId,
      type: 'retry',
      delta: penalty,
      title: 'Cứu hộ Retry',
      detail: `${teamName} kích hoạt Retry ${st.retries}/${this.rules.retryLimit} (${reason}), ${penalty} điểm; kiện trở về vùng hàng và robot trở về vị trí xuất phát.`,
      worldPos,
    });
    return true;
  }

  recordClearFinisher(teamId, worldPos) {
    const st = this.stats[teamId];
    const teamName = TEAMS[teamId].shortName;
    const bonus = this.rules.clearFinisherBonus;
    st.clearFinisherPoints += bonus;
    st.score += bonus;
    this.addEvent({
      teamId,
      type: 'bonus',
      delta: bonus,
      title: 'CLEAR HUB!',
      detail: `${teamName} dọn sạch kiện hàng hợp lệ cuối cùng trong vòng tròn (+${bonus}đ) — Kết thúc sớm!`,
      worldPos,
    });
  }

  computeWinner() {
    const a = this.stats.A;
    const b = this.stats.B;

    const aAbsolute = a.deliveredDepots.size === DEPOTS.length;
    const bAbsolute = b.deliveredDepots.size === DEPOTS.length;
    if (aAbsolute !== bAbsolute) {
      const winner = aAbsolute ? 'A' : 'B';
      return { winner, reason: `${TEAMS[winner].shortName} giao đúng ít nhất 1 kiện vào cả 7 kho — chiến thắng tuyệt đối.` };
    }

    if (a.score !== b.score) {
      const winner = a.score > b.score ? 'A' : 'B';
      return {
        winner,
        reason: `Thắng theo tổng điểm (${a.score} vs ${b.score}).`,
      };
    }

    if (a.validDeliveries !== b.validDeliveries) {
      const winner = a.validDeliveries > b.validDeliveries ? 'A' : 'B';
      return {
        winner,
        reason: `Hòa ${a.score}đ — Xét tiêu chí phụ 1: Giao đúng nhiều kiện hơn (${a.validDeliveries} vs ${b.validDeliveries}).`,
      };
    }

    // penaltyPoints are <= 0, so higher (closer to 0) means fewer penalties
    if (a.retries !== b.retries) {
      const winner = a.retries < b.retries ? 'A' : 'B';
      return {
        winner,
        reason: `Hòa điểm & số kiện — Xét tiêu chí phụ 2: Tổng điểm Retry cao hơn (-${a.retries * Math.abs(this.rules.retryPenalty)}đ vs -${b.retries * Math.abs(this.rules.retryPenalty)}đ).`,
      };
    }

    if (a.lastValidDeliveryTime !== b.lastValidDeliveryTime) {
      const winner = a.lastValidDeliveryTime < b.lastValidDeliveryTime ? 'A' : 'B';
      return {
        winner,
        reason: `Hòa điểm, số kiện & điểm Retry — Xét tiêu chí phụ 3: Giao kiện đúng cuối cùng sớm hơn.`,
      };
    }

    return {
      winner: 'DRAW',
      reason: 'Hai đội hòa tuyệt đối trên mọi tiêu chí phụ!',
    };
  }
}
