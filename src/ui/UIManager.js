import { DEPOT_BY_ID, STRATEGIES, TEAMS } from '../config/arenaConfig.js';
import { ROBOT_STATE_LABELS } from '../sim/AutonomousRobot.js';

/**
 * Binds all interactive HUD controls, live scoreboard, robot telemetry,
 * referee feed, rulebook modal, and match summary modal.
 */
export class UIManager {
  constructor(sim, sceneMgr) {
    this.sim = sim;
    this.sceneMgr = sceneMgr;
    this.lastEventId = -1;
    this.summaryShownForMatch = false;
    this.toastTimer = null;

    this.els = {
      scoreA: document.getElementById('score-a'),
      scoreB: document.getElementById('score-b'),
      scoreACount: document.getElementById('score-a-count'),
      scoreBCount: document.getElementById('score-b-count'),
      comboAPips: document.getElementById('combo-a-pips'),
      comboBPips: document.getElementById('combo-b-pips'),
      clockCard: document.getElementById('clock-card'),
      matchClock: document.getElementById('match-clock'),
      phaseBadge: document.getElementById('phase-badge'),
      remainingCubes: document.getElementById('remaining-cubes'),

      btnPlayPause: document.getElementById('btn-play-pause'),
      btnReset: document.getElementById('btn-reset'),
      speedGroup: document.getElementById('speed-group'),
      cameraGroup: document.getElementById('camera-group'),
      chkLidar: document.getElementById('chk-lidar'),
      chkPath: document.getElementById('chk-path'),
      chkLabels: document.getElementById('chk-labels'),
      stratA: document.getElementById('strat-a'),
      stratB: document.getElementById('strat-b'),
      obsPresetGroup: document.getElementById('obs-preset-group'),
      btnEditObs: document.getElementById('btn-edit-obs'),
      obsEditHint: document.getElementById('obs-edit-hint'),
      ruleDuration: document.getElementById('rule-duration'),

      panelLeft: document.getElementById('panel-left'),
      panelRight: document.getElementById('panel-right'),
      toggleLeftBtn: document.getElementById('toggle-left-btn'),
      toggleRightBtn: document.getElementById('toggle-right-btn'),

      robotAState: document.getElementById('robot-a-state'),
      robotACarry: document.getElementById('robot-a-carry'),
      robotBState: document.getElementById('robot-b-state'),
      robotBCarry: document.getElementById('robot-b-carry'),
      btnRetryA: document.getElementById('btn-retry-a'),
      btnRetryB: document.getElementById('btn-retry-b'),

      demoGroup: document.getElementById('demo-group'),
      refereeFeed: document.getElementById('referee-feed'),
      toast: document.getElementById('toast'),

      rulesModal: document.getElementById('rules-modal'),
      btnOpenRules: document.getElementById('btn-open-rules'),
      btnOpenRulesBottom: document.getElementById('btn-open-rules-bottom'),
      closeRulesBtn: document.getElementById('close-rules-btn'),
      closeRulesOk: document.getElementById('close-rules-ok'),

      summaryModal: document.getElementById('summary-modal'),
      summaryTitle: document.getElementById('summary-title'),
      summaryReason: document.getElementById('summary-reason'),
      summaryTbody: document.getElementById('summary-tbody'),
      closeSummaryBtn: document.getElementById('close-summary-btn'),
      summaryCloseOnly: document.getElementById('summary-close-only'),
      summaryRematch: document.getElementById('summary-rematch'),
    };

    this.#populateStrategies();
    this.#bindControls();
    this.render();
  }

  showToast(message) {
    if (!message) return;
    this.els.toast.textContent = message;
    this.els.toast.hidden = false;
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.els.toast.hidden = true;
    }, 2600);
  }

  #populateStrategies() {
    const entries = Object.values(STRATEGIES);
    for (const select of [this.els.stratA, this.els.stratB]) {
      select.innerHTML = '';
      for (const s of entries) {
        const opt = document.createElement('option');
        opt.value = s.id;
        opt.textContent = s.label;
        opt.title = s.description;
        select.appendChild(opt);
      }
    }
    this.els.stratA.value = this.sim.strategies.A;
    this.els.stratB.value = this.sim.strategies.B;
  }

  #bindControls() {
    // Collapsible panels
    this.els.toggleLeftBtn.addEventListener('click', () => {
      const collapsed = this.els.panelLeft.classList.toggle('collapsed');
      this.els.toggleLeftBtn.textContent = collapsed ? '▶' : '◀';
    });
    this.els.toggleRightBtn.addEventListener('click', () => {
      const collapsed = this.els.panelRight.classList.toggle('collapsed');
      this.els.toggleRightBtn.textContent = collapsed ? '◀' : '▶';
    });

    // Playback
    this.els.btnPlayPause.addEventListener('click', () => {
      this.sim.togglePause();
      this.render();
    });
    this.els.btnReset.addEventListener('click', () => {
      this.summaryShownForMatch = false;
      this.els.summaryModal.hidden = true;
      this.sim.resetMatch({ keepObstacles: true, autoStart: false });
      this.lastEventId = -1;
      this.render();
    });

    // Speed
    this.els.speedGroup.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-speed]');
      if (!btn) return;
      const mult = Number(btn.dataset.speed);
      this.sim.setSpeed(mult);
      for (const b of this.els.speedGroup.querySelectorAll('.seg-btn')) {
        b.classList.toggle('active', b === btn);
      }
    });

    // Camera presets
    this.els.cameraGroup.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-cam]');
      if (!btn) return;
      this.sceneMgr.setCameraPreset(btn.dataset.cam);
      for (const b of this.els.cameraGroup.querySelectorAll('.chip-btn')) {
        b.classList.toggle('active', b === btn);
      }
    });

    // Sensor overlays
    const syncOverlays = () => {
      this.sceneMgr.setOverlays({
        lidar: this.els.chkLidar.checked,
        path: this.els.chkPath.checked,
        labels: this.els.chkLabels.checked,
      });
    };
    this.els.chkLidar.addEventListener('change', syncOverlays);
    this.els.chkPath.addEventListener('change', syncOverlays);
    this.els.chkLabels.addEventListener('change', syncOverlays);

    // Strategies
    this.els.stratA.addEventListener('change', () => {
      this.sim.setStrategy('A', this.els.stratA.value);
    });
    this.els.stratB.addEventListener('change', () => {
      this.sim.setStrategy('B', this.els.stratB.value);
    });

    // Obstacle Presets & Edit Mode
    this.els.obsPresetGroup.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-preset]');
      if (!btn) return;
      this.sim.setObstaclePreset(btn.dataset.preset);
      for (const b of this.els.obsPresetGroup.querySelectorAll('.chip-btn')) {
        b.classList.toggle('active', b === btn);
      }
    });
    this.els.btnEditObs.addEventListener('click', () => {
      const next = !this.sceneMgr.editObstaclesMode;
      this.sceneMgr.setEditObstaclesMode(next);
      this.els.btnEditObs.classList.toggle('active', next);
      this.els.obsEditHint.hidden = !next;
    });

    // Quick rule adjustments
    this.els.ruleDuration.addEventListener('change', () => {
      this.sim.updateRules({ matchDuration: Number(this.els.ruleDuration.value) });
      this.render();
    });

    // Manual Retry test triggers
    this.els.btnRetryA.addEventListener('click', () => {
      this.sim.triggerRetry('A', 'nút ép Retry mô phỏng');
      this.render();
    });
    this.els.btnRetryB.addEventListener('click', () => {
      this.sim.triggerRetry('B', 'nút ép Retry mô phỏng');
      this.render();
    });

    // Rule Demo Scenarios
    this.els.demoGroup.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-demo]');
      if (!btn) return;
      this.summaryShownForMatch = false;
      this.els.summaryModal.hidden = true;
      this.lastEventId = -1;
      this.sim.loadDemoScenario(btn.dataset.demo);
      // Sync preset highlight if demo changed preset
      for (const b of this.els.obsPresetGroup.querySelectorAll('.chip-btn')) {
        b.classList.toggle('active', b.dataset.preset === this.sim.obstaclePreset);
      }
      this.render();
    });

    // Rulebook Modal
    const openRules = () => {
      this.els.rulesModal.hidden = false;
    };
    const closeRules = () => {
      this.els.rulesModal.hidden = true;
    };
    this.els.btnOpenRules.addEventListener('click', openRules);
    this.els.btnOpenRulesBottom.addEventListener('click', openRules);
    this.els.closeRulesBtn.addEventListener('click', closeRules);
    this.els.closeRulesOk.addEventListener('click', closeRules);
    this.els.rulesModal.addEventListener('click', (e) => {
      if (e.target === this.els.rulesModal) closeRules();
    });

    // Summary Modal
    const closeSummary = () => {
      this.els.summaryModal.hidden = true;
    };
    this.els.closeSummaryBtn.addEventListener('click', closeSummary);
    this.els.summaryCloseOnly.addEventListener('click', closeSummary);
    this.els.summaryRematch.addEventListener('click', () => {
      this.summaryShownForMatch = false;
      this.els.summaryModal.hidden = true;
      this.lastEventId = -1;
      this.sim.resetMatch({ keepObstacles: true, autoStart: true });
      this.render();
    });
  }

  render() {
    const re = this.sim.ruleEngine;
    const stA = re.stats.A;
    const stB = re.stats.B;

    this.els.scoreA.textContent = String(stA.score);
    this.els.scoreB.textContent = String(stB.score);
    this.els.scoreACount.textContent = String(stA.validDeliveries);
    this.els.scoreBCount.textContent = String(stB.validDeliveries);
    this.els.matchClock.textContent = re.formatClock();
    this.els.remainingCubes.textContent = String(this.sim.getRemainingValidCubesCount());

    this.els.comboAPips.textContent = `${stA.deliveredDepots.size}/7`;
    this.els.comboBPips.textContent = `${stB.deliveredDepots.size}/7`;

    const isGolden = re.isGoldenRush() && re.phase === 'RUNNING';
    this.els.clockCard.classList.toggle('is-golden', isGolden);
    if (isGolden) {
      this.els.phaseBadge.textContent = '🔥 GOLDEN RUSH ×2';
      this.els.phaseBadge.className = 'badge badge--golden';
    } else if (re.phase === 'FINISHED') {
      this.els.phaseBadge.textContent = '🏁 KẾT THÚC';
      this.els.phaseBadge.className = 'badge';
    } else {
      this.els.phaseBadge.textContent = '100% TỰ HÀNH';
      this.els.phaseBadge.className = 'badge badge--auto';
    }

    // Play/Pause button text
    if (re.phase === 'RUNNING') {
      this.els.btnPlayPause.textContent = '⏸ Tạm dừng';
    } else if (re.phase === 'PAUSED') {
      this.els.btnPlayPause.textContent = '▶ Tiếp tục';
    } else if (re.phase === 'FINISHED') {
      this.els.btnPlayPause.textContent = '▶ Đấu lại';
    } else {
      this.els.btnPlayPause.textContent = '▶ Bắt đầu';
    }

    // Robot telemetry
    this.#renderRobotCard(this.sim.robots[0], this.els.robotAState, this.els.robotACarry);
    this.#renderRobotCard(this.sim.robots[1], this.els.robotBState, this.els.robotBCarry);

    // Referee feed (only rebuild when top event changes)
    const topEventId = re.events.length > 0 ? re.events[0].id : 0;
    if (topEventId !== this.lastEventId) {
      this.lastEventId = topEventId;
      this.#renderFeed(re.events);
    }

    // Match finished modal
    if (re.phase === 'FINISHED' && !this.summaryShownForMatch && re.winnerResult) {
      this.summaryShownForMatch = true;
      this.#showSummaryModal(re);
    }
  }

  #renderRobotCard(robot, stateEl, carryEl) {
    const label = ROBOT_STATE_LABELS[robot.state] || robot.state;
    if (robot.state === 'RETRY_COOLDOWN') {
      stateEl.textContent = `${label} (${Math.max(0, Math.ceil(robot.retryTimer))}s)`;
    } else if (robot.targetDepotId && robot.state === 'DELIVER') {
      stateEl.textContent = `Giao về ${DEPOT_BY_ID[robot.targetDepotId].nameVi}`;
    } else {
      stateEl.textContent = label;
    }

    if (robot.carrying) {
      const text = robot.carrying.isFault
        ? 'Hàng lỗi Đen (1/1)'
        : `Kiện ${DEPOT_BY_ID[robot.carrying.depotId].colorNameVi} (1/1)`;
      carryEl.innerHTML = `Đang mang: <span class="color-swatch" style="background:${robot.carrying.color}"></span> <strong>${text}</strong>`;
    } else {
      carryEl.textContent = 'Đang mang: Trống (0/1)';
    }
  }

  #renderFeed(events) {
    const frag = document.createDocumentFragment();
    for (const ev of events.slice(0, 35)) {
      const div = document.createElement('div');
      div.className = `feed-item feed-item--${ev.type}`;
      const deltaStr = ev.delta > 0 ? `+${ev.delta}đ` : ev.delta < 0 ? `${ev.delta}đ` : '';
      div.innerHTML = `
        <div class="feed-head">
          <span>${ev.title} ${deltaStr ? `(${deltaStr})` : ''}</span>
          <span class="feed-time">${ev.clock}</span>
        </div>
        <div class="feed-detail">${ev.detail}</div>
      `;
      frag.appendChild(div);
    }
    this.els.refereeFeed.replaceChildren(frag);
  }

  #showSummaryModal(re) {
    const w = re.winnerResult;
    const stA = re.stats.A;
    const stB = re.stats.B;

    if (w.winner === 'DRAW') {
      this.els.summaryTitle.textContent = '🤝 HÒA TRẬN ĐẤU';
    } else {
      this.els.summaryTitle.textContent = `🏆 ${TEAMS[w.winner].name} CHIẾN THẮNG!`;
    }
    this.els.summaryReason.textContent = w.reason;

    const rows = [
      ['Tổng điểm chung cuộc', `<strong>${stA.score}</strong>`, `<strong>${stB.score}</strong>`],
      ['Số kiện giao đúng', stA.validDeliveries, stB.validDeliveries],
      ['Giao sai kho (0 điểm)', `${stA.wrongDeliveries} lần`, `${stB.wrongDeliveries} lần`],
      ['Số lần Retry / tối đa 5', `${stA.retries} / 5 lần (-${stA.retries * 10}đ)`, `${stB.retries} / 5 lần (-${stB.retries * 10}đ)`],
      ['Số kho đã giao đúng', `${stA.deliveredDepots.size} / 7`, `${stB.deliveredDepots.size} / 7`],
    ];

    this.els.summaryTbody.innerHTML = rows
      .map(
        ([label, valA, valB]) =>
          `<tr><td>${label}</td><td class="col-a">${valA}</td><td class="col-b">${valB}</td></tr>`
      )
      .join('');

    this.els.summaryModal.hidden = false;
  }
}
