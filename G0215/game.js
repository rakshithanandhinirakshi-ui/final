(() => {
  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");

  const startOverlay = document.getElementById("start-overlay");
  const gameoverOverlay = document.getElementById("gameover-overlay");
  const startBtn = document.getElementById("start-btn");
  const nextLevelBtn = document.getElementById("next-level-btn");
  const restartBtn = document.getElementById("restart-btn");
  const muteBtn = document.getElementById("mute-btn");
  const pauseBtn = document.getElementById("pause-btn");
  const retryBtn = document.getElementById("retry-btn");

  const goalEl = document.getElementById("goal-value");
  const runsEl = document.getElementById("runs-value");
  const outsEl = document.getElementById("outs-value");
  const streakEl = document.getElementById("streak-value");
  const timeEl = document.getElementById("time-value");
  const bestEl = document.getElementById("best-value");
  const finalRunsEl = document.getElementById("final-runs");
  const finalBestEl = document.getElementById("final-best");
  const resultEyebrowEl = document.getElementById("result-eyebrow");
  const resultTitleEl = document.getElementById("result-title");
  const resultReasonEl = document.getElementById("result-reason");
  const statusTipEl = document.getElementById("status-tip");
  const nextBaseLabelEl = document.getElementById("next-base-label");

  const W = canvas.width;
  const H = canvas.height;

  // Diamond geometry (single-screen centered infield for 960x540 logical canvas)
  const CENTER = { x: W / 2, y: H / 2 + 12 };
  const RADIUS = 165;
  const BASES = [
    {
      id: "base-0",
      name: "Home",
      shape: "diamond",
      size: 24,
      x: CENTER.x,
      y: CENTER.y + RADIUS,
      startX: CENTER.x,
      startY: CENTER.y + RADIUS,
      resetX: CENTER.x,
      resetY: CENTER.y + RADIUS,
      startState: "completed",
      resetState: "completed",
      state: "completed",
    },
    {
      id: "base-1",
      name: "1st",
      shape: "diamond",
      size: 24,
      x: CENTER.x + RADIUS,
      y: CENTER.y,
      startX: CENTER.x + RADIUS,
      startY: CENTER.y,
      resetX: CENTER.x + RADIUS,
      resetY: CENTER.y,
      startState: "selected",
      resetState: "selected",
      state: "selected",
    },
    {
      id: "base-2",
      name: "2nd",
      shape: "diamond",
      size: 24,
      x: CENTER.x,
      y: CENTER.y - RADIUS,
      startX: CENTER.x,
      startY: CENTER.y - RADIUS,
      resetX: CENTER.x,
      resetY: CENTER.y - RADIUS,
      startState: "idle",
      resetState: "idle",
      state: "idle",
    },
    {
      id: "base-3",
      name: "3rd",
      shape: "diamond",
      size: 24,
      x: CENTER.x - RADIUS,
      y: CENTER.y,
      startX: CENTER.x - RADIUS,
      startY: CENTER.y,
      resetX: CENTER.x - RADIUS,
      resetY: CENTER.y,
      startState: "idle",
      resetState: "idle",
      state: "idle",
    },
  ];

  const BEST_KEY = "g0215_diamond_dash_best";
  let bestScore = Number(localStorage.getItem(BEST_KEY) || 0);

  // Respect user's reduced-motion preference
  const prefersReducedMotion =
    typeof window !== "undefined" &&
    window.matchMedia &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Web Audio cues (initialized only after first user interaction)
  let audioCtx = null;
  function unlockAudio() {
    if (audioCtx || typeof window === "undefined") return;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    audioCtx = new Ctx();
    if (audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
  }

  function playCue(type) {
    if (state.muted || !audioCtx) return;
    if (audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
    const now = audioCtx.currentTime;
    const playTone = (freq, endFreq, dur, wave, gainPeak, offset = 0) => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = wave;
      osc.frequency.setValueAtTime(freq, now + offset);
      if (endFreq && endFreq !== freq) {
        osc.frequency.exponentialRampToValueAtTime(endFreq, now + offset + dur);
      }
      gain.gain.setValueAtTime(0.001, now + offset);
      gain.gain.exponentialRampToValueAtTime(gainPeak, now + offset + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + dur);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + dur + 0.02);
    };

    if (type === "valid") {
      playTone(520, 780, 0.09, "triangle", 0.09, 0);
    } else if (type === "warning") {
      playTone(260, 210, 0.08, "square", 0.055, 0);
      playTone(220, 180, 0.09, "square", 0.05, 0.11);
    } else if (type === "complete") {
      playTone(523.25, 523.25, 0.11, "sine", 0.09, 0);
      playTone(659.25, 659.25, 0.11, "sine", 0.09, 0.1);
      playTone(783.99, 783.99, 0.22, "sine", 0.1, 0.2);
    }
  }

  function toggleMute() {
    state.muted = !state.muted;
    if (muteBtn) {
      muteBtn.textContent = state.muted ? "Sound: Off" : "Sound: On";
    }
  }

  // Separate Level 1 & Level 2 configurations
  const LEVEL_CONFIGS = {
    1: {
      name: "Level 1 — Infield Tutorial",
      tutorialEnabled: true,
      defenderSpeedMult: 1,
      goalRuns: 1,
      crossHazard: false,
    },
    2: {
      name: "Level 2 — Relay Hazard",
      tutorialEnabled: false,
      defenderSpeedMult: 1.25,
      goalRuns: 2,
      crossHazard: true,
      // Tunable hazard timing limits (seconds) & sweep bounds
      hazardCycleSec: 4.0,
      hazardWarningSec: 1.2,
      hazardActiveEndSec: 2.8,
      hazardActiveSpeed: 1.95,
      hazardIdleSpeed: 0.65,
      hazardAmpX: 145,
      hazardAmpY: 96,
      maxOuts: 3,
    },
  };

  const state = {
    mode: "menu", // "menu" | "playing" | "gameover"
    level: 1,
    paused: false,
    muted: false,
    hudFrozen: false,
    runs: 0,
    outs: 0,
    streak: 0,
    difficulty: 1,
    time: 0,
    simTime: 0, // elapsed simulation clock (stops on pause)
    crossHazard: {
      x: CENTER.x,
      y: CENTER.y - 75,
      phase: 0,
      cycleTime: 0, // 0-1.2s warning, 1.2-2.8s active, 2.8-4.0s recovery
      mode: "warning", // "warning" | "active" | "recovery"
      radius: 15,
      active: false,
    },
    runner: {
      id: "runner",
      shape: "circle",
      radius: 14,
      baseIndex: 0,
      targetIndex: 1,
      running: false,
      progress: 0,
      speed: 2.15,
      x: BASES[0].x,
      y: BASES[0].y,
      startX: BASES[0].x,
      startY: BASES[0].y,
      resetX: BASES[0].x,
      resetY: BASES[0].y,
      startBaseIndex: 0,
      resetBaseIndex: 0,
      state: "idle", // "idle" | "selected" | "completed"
      safeFlash: 0,
      outFlash: 0,
      invalidFlash: 0,
    },
    ball: {
      active: false,
      fromX: CENTER.x,
      fromY: CENTER.y,
      toX: BASES[1].x,
      toY: BASES[1].y,
      progress: 0,
      speed: 2.6,
      targetBase: 1,
      outcomeResolved: false,
    },
    pitcher: {
      windupPhase: 0,
      alert: false,
    },
    defenders: [],
    particles: [],
    banner: {
      text: "",
      color: "#22c55e",
      timer: 0,
    },
    tutorial: {
      active: true,
      hintDismissed: false,
    },
    // One-shot timed changes keyed by id, evaluated against state.simTime (stops on pause)
    scheduledEvents: [],
  };

  function createDefenders() {
    // Each defender guards a base with explicit position, shape, start, and reset values
    const specs = [
      { label: "1B", baseIndex: 1, phase: 0.4, speed: 1.55, patrolRadius: 68, angleBase: Math.PI * 0.72, angleSwing: 0.62, coverageRadius: 48 },
      { label: "2B", baseIndex: 2, phase: 1.8, speed: 1.85, patrolRadius: 74, angleBase: Math.PI * 0.5, angleSwing: 0.75, coverageRadius: 50 },
      { label: "3B", baseIndex: 3, phase: 3.1, speed: 1.7, patrolRadius: 68, angleBase: Math.PI * 0.28, angleSwing: 0.62, coverageRadius: 48 },
      { label: "C", baseIndex: 0, phase: 4.2, speed: 1.4, patrolRadius: 42, angleBase: Math.PI * 0.5, angleSwing: 0.85, coverageRadius: 44 },
    ];
    return specs.map((s) => {
      const b = BASES[s.baseIndex];
      return {
        id: `def-${s.label}`,
        label: s.label,
        baseIndex: s.baseIndex,
        shape: "circle",
        radius: 13,
        x: b.x,
        y: b.y,
        startX: b.x,
        startY: b.y,
        resetX: b.x,
        resetY: b.y,
        phase: s.phase,
        startPhase: s.phase,
        resetPhase: s.phase,
        speed: s.speed,
        patrolRadius: s.patrolRadius,
        angleBase: s.angleBase,
        angleSwing: s.angleSwing,
        coverageRadius: s.coverageRadius,
        state: s.baseIndex === 1 ? "selected" : "idle",
      };
    });
  }

  function resetAllObjects() {
    for (const b of BASES) {
      b.x = b.resetX;
      b.y = b.resetY;
      b.state = b.resetState;
    }
    state.defenders = createDefenders();
    state.runner.x = state.runner.resetX;
    state.runner.y = state.runner.resetY;
    state.runner.baseIndex = state.runner.resetBaseIndex;
    state.runner.targetIndex = 1;
    state.runner.running = false;
    state.runner.progress = 0;
    state.runner.state = "idle";
    state.runner.safeFlash = 0;
    state.runner.outFlash = 0;
  }

  function syncObjectStates() {
    const nextIdx = (state.runner.baseIndex + 1) % 4;
    for (let i = 0; i < BASES.length; i++) {
      if (i === nextIdx && !state.runner.running) {
        BASES[i].state = "selected";
      } else if (i === state.runner.targetIndex && state.runner.running) {
        BASES[i].state = "selected";
      } else if (i <= state.runner.baseIndex && state.runner.baseIndex > 0) {
        BASES[i].state = "completed";
      } else if (i === 0 && state.runner.baseIndex === 0) {
        BASES[i].state = "completed";
      } else {
        BASES[i].state = "idle";
      }
    }
    for (const d of state.defenders) {
      const isInactiveHazard = state.mode === "playing" && state.tutorial.active && d.baseIndex !== 1;
      if (isInactiveHazard) {
        d.state = "idle";
      } else if (d.baseIndex === nextIdx) {
        d.state = "selected";
      } else {
        d.state = "idle";
      }
    }
    state.runner.state = state.runner.running ? "selected" : state.runner.safeFlash > 0 ? "completed" : "idle";
  }

  state.defenders = createDefenders();

  function updateHUD() {
    if (state.hudFrozen) return;
    const cfg = LEVEL_CONFIGS[state.level] || LEVEL_CONFIGS[1];
    if (goalEl) {
      goalEl.textContent = state.tutorial.active
        ? "TUT 0/1"
        : `L${state.level} ${state.runs}/${cfg.goalRuns}`;
    }
    runsEl.textContent = String(state.runs);
    outsEl.textContent = `${state.outs} / 3`;
    streakEl.textContent = String(state.streak);
    if (timeEl) {
      timeEl.textContent = `${state.simTime.toFixed(1)}s`;
    }
    bestEl.textContent = String(bestScore);
    if (pauseBtn) {
      pauseBtn.textContent = state.paused ? "Resume" : "Pause";
    }
    const nextIdx = (state.runner.baseIndex + 1) % 4;
    nextBaseLabelEl.textContent = BASES[nextIdx].name;
  }

  function showBanner(text, color, duration = 1.0) {
    state.banner.text = text;
    state.banner.color = color;
    state.banner.timer = duration;
  }

  function spawnDust(x, y, color = "#e2b98a", count = 8) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 25 + Math.random() * 80;
      state.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        life: 0.35 + Math.random() * 0.25,
        maxLife: 0.6,
        size: 3 + Math.random() * 4,
        color,
      });
    }
  }

  function resetRunnerToBase(baseIndex) {
    state.runner.baseIndex = baseIndex;
    state.runner.targetIndex = (baseIndex + 1) % 4;
    state.runner.running = false;
    state.runner.progress = 0;
    state.runner.x = BASES[baseIndex].x;
    state.runner.y = BASES[baseIndex].y;
    updateHUD();
  }

  function scheduleEvent(id, delaySec, callback) {
    if (state.scheduledEvents.some((ev) => ev.id === id)) {
      return false;
    }
    state.scheduledEvents.push({
      id,
      deadline: state.simTime + delaySec,
      callback,
    });
    return true;
  }

  function processScheduledEvents() {
    for (let i = state.scheduledEvents.length - 1; i >= 0; i--) {
      const ev = state.scheduledEvents[i];
      if (state.simTime >= ev.deadline) {
        state.scheduledEvents.splice(i, 1);
        ev.callback();
      }
    }
  }

  function startGame(targetLevel = 1) {
    const level = LEVEL_CONFIGS[targetLevel] ? targetLevel : 1;
    const cfg = LEVEL_CONFIGS[level];

    state.level = level;
    state.mode = "playing";
    state.paused = false;
    state.hudFrozen = false;
    state.runs = 0;
    state.outs = 0;
    state.streak = 0;
    state.difficulty = level === 2 ? 1.4 : 1;
    state.time = 0;
    state.simTime = 0;
    state.scheduledEvents = [];
    state.ball.active = false;
    state.particles = [];
    state.banner.timer = 0;
    state.tutorial.active = cfg.tutorialEnabled;
    state.tutorial.hintDismissed = !cfg.tutorialEnabled;
    state.crossHazard.active = cfg.crossHazard;
    state.crossHazard.phase = 0;
    state.crossHazard.cycleTime = 0;
    state.crossHazard.mode = "warning";
    state.crossHazard.x = CENTER.x;
    state.crossHazard.y = CENTER.y - 75;
    resetAllObjects();
    syncObjectStates();

    startOverlay.classList.add("hidden");
    gameoverOverlay.classList.add("hidden");
    if (nextLevelBtn) {
      nextLevelBtn.classList.add("hidden");
    }
    statusTipEl.textContent = cfg.tutorialEnabled
      ? "Tutorial: Wait for the 1B lane to turn green, then tap or press Space."
      : "Level 2: Avoid the roaming Shortstop (SS) hazard and score 2 runs!";
    updateHUD();
  }

  function togglePause() {
    if (state.mode !== "playing") return;
    state.paused = !state.paused;
    statusTipEl.textContent = state.paused
      ? "Paused — clock stopped. Press P, Esc, or Resume to continue."
      : "Resumed — read the defender and time your run!";
    updateHUD();
  }

  function endGame(outcome = "loss", reason = "Three outs — thrown out reading the defense.") {
    // Ensure only one result overlay ever appears per run
    if (state.mode === "gameover") return;
    state.mode = "gameover";
    if (state.runs > bestScore) {
      bestScore = state.runs;
      localStorage.setItem(BEST_KEY, String(bestScore));
    }
    if (resultEyebrowEl) {
      resultEyebrowEl.textContent =
        outcome === "win" ? `Level ${state.level} Complete` : "Three Outs";
    }
    if (outcome === "win") {
      playCue("complete");
    }
    if (resultTitleEl) {
      resultTitleEl.textContent = outcome === "win" ? "You Won!" : "Inning Over";
    }
    if (resultReasonEl) {
      resultReasonEl.textContent = reason;
    }
    if (nextLevelBtn) {
      if (outcome === "win" && state.level === 1) {
        nextLevelBtn.classList.remove("hidden");
      } else {
        nextLevelBtn.classList.add("hidden");
      }
    }
    finalRunsEl.textContent = String(state.runs);
    finalBestEl.textContent = String(bestScore);
    gameoverOverlay.classList.remove("hidden");
    statusTipEl.textContent =
      outcome === "win"
        ? "Level 1 won! Press R or Play Again for a clean reset."
        : "Inning over. Press R or Retry to start a fresh inning.";
    updateHUD();
    // Freeze HUD readout on completion
    state.hudFrozen = true;
  }

  function distToBase(defender) {
    const b = BASES[defender.baseIndex];
    return Math.hypot(defender.x - b.x, defender.y - b.y);
  }

  // Sprite-bounds circle overlap check (in logical 960x540 canvas coordinates)
  function circlesOverlap(ax, ay, ar, bx, by, br) {
    const dx = ax - bx;
    const dy = ay - by;
    const r = ar + br;
    return dx * dx + dy * dy <= r * r;
  }

  function triggerRun() {
    if (state.mode !== "playing" || state.paused) return;
    if (state.runner.running) {
      // Distinct invalid-action cue when spamming run mid-sprint
      state.runner.invalidFlash = 0.25;
      playCue("warning");
      return;
    }

    const targetIdx = (state.runner.baseIndex + 1) % 4;
    const defender = state.defenders.find((d) => d.baseIndex === targetIdx);
    const gap = defender ? distToBase(defender) : 60;

    state.runner.running = true;
    state.runner.attemptResolved = false;
    state.runner.targetIndex = targetIdx;
    state.runner.progress = 0;
    state.runner.speed = 2.05 + Math.min(state.difficulty * 0.08, 0.7);
    spawnDust(state.runner.x, state.runner.y, "#f5d0a9", 10);

    // Pitcher reacts with a throw; the farther the defender drifted, the slower the throw arrives.
    state.ball.active = true;
    state.ball.fromX = CENTER.x;
    state.ball.fromY = CENTER.y;
    state.ball.toX = BASES[targetIdx].x;
    state.ball.toY = BASES[targetIdx].y;
    state.ball.progress = 0;
    state.ball.targetBase = targetIdx;
    state.ball.outcomeResolved = false;

    const gapFactor = Math.max(0.55, Math.min(1.35, 1.32 - gap / 90));
    const pitcherBoost = state.pitcher.alert ? 1.18 : 0.92;
    state.ball.speed = (1.68 + state.difficulty * 0.14) * gapFactor * pitcherBoost;
    statusTipEl.textContent = `Sprinting to ${BASES[targetIdx].name}!`;
  }

  function checkFinalVictory() {
    const cfg = LEVEL_CONFIGS[state.level] || LEVEL_CONFIGS[1];
    const maxOuts = cfg.maxOuts || 3;
    if (state.outs >= maxOuts) return false;
    if (state.level === 1) {
      return !state.tutorial.active && state.runs >= cfg.goalRuns;
    }
    return state.runs >= cfg.goalRuns;
  }

  function resolveBaseAttempt(outReason = "Three outs — thrown out reading the defense.") {
    // Prevent double credit or double out for the same base attempt
    if (state.runner.attemptResolved || !state.runner.running) return;
    state.runner.attemptResolved = true;

    const targetIdx = state.runner.targetIndex;
    const ballArrivedFirst = state.ball.active && state.ball.progress >= 1;

    state.runner.running = false;
    state.ball.active = false;

    if (ballArrivedFirst) {
      // OUT
      state.outs += 1;
      state.streak = 0;
      state.runner.outFlash = 0.5;
      playCue("warning");
      spawnDust(BASES[targetIdx].x, BASES[targetIdx].y, "#ef4444", 14);
      showBanner("OUT!", "#ef4444", 1.1);
      statusTipEl.textContent = `Thrown out at ${BASES[targetIdx].name}! Wait for the defender to drift away.`;

      const maxOuts = (LEVEL_CONFIGS[state.level] || LEVEL_CONFIGS[1]).maxOuts || 3;
      if (state.outs >= maxOuts) {
        updateHUD();
        endGame("loss", outReason);
        return;
      }
      // Return to Home after an out
      resetRunnerToBase(0);
    } else {
      // SAFE
      state.streak += 1;
      state.runner.safeFlash = 0.45;
      playCue("valid");
      spawnDust(BASES[targetIdx].x, BASES[targetIdx].y, "#22c55e", 12);

      if (state.tutorial.active) {
        state.tutorial.active = false;
        state.tutorial.hintDismissed = true;
        scheduleEvent("tutorial-complete-tip", 0.35, () => {
          if (state.mode === "playing") {
            statusTipEl.textContent = "Tutorial complete! Full infield defense is now active.";
          }
        });
      }

      if (targetIdx === 0) {
        const cfg = LEVEL_CONFIGS[state.level] || LEVEL_CONFIGS[1];
        state.runs += 1;
        state.difficulty = 1 + state.runs * 0.35;
        showBanner("RUN SCORED! +1", "#f59e0b", 1.25);
        if (state.runs > bestScore) {
          bestScore = state.runs;
          localStorage.setItem(BEST_KEY, String(bestScore));
        }
        resetRunnerToBase(targetIdx);
        if (checkFinalVictory()) {
          statusTipEl.textContent = `Nice slide home! Level ${state.level} goal reached.`;
          endGame(
            "win",
            state.level === 1
              ? "Scored a run by timing every base past the infield!"
              : "Cleared Level 2 by reading both defenders and the Shortstop hazard!"
          );
          return;
        }
        statusTipEl.textContent = `Run ${state.runs}/${cfg.goalRuns} scored! Keep reading the infield.`;
      } else {
        showBanner("SAFE!", "#22c55e", 0.85);
        statusTipEl.textContent = `Safe at ${BASES[targetIdx].name}! Read ${BASES[(targetIdx + 1) % 4].name} defender.`;
      }
      resetRunnerToBase(targetIdx);
    }
  }

  function update(dt) {
    // Stop elapsed simulation clock and motion while paused
    if (state.mode === "playing" && state.paused) {
      return;
    }

    state.time += dt;
    if (state.mode === "playing") {
      state.simTime += dt;
      if (timeEl) {
        timeEl.textContent = `${state.simTime.toFixed(1)}s`;
      }
      processScheduledEvents();
    }

    // Update defenders even on menu so the field feels alive.
    // During the opening tutorial challenge, keep later hazards (2B, 3B, C) inactive.
    const cfg = LEVEL_CONFIGS[state.level] || LEVEL_CONFIGS[1];
    const speedScale =
      state.mode === "playing"
        ? cfg.defenderSpeedMult * (1 + (state.difficulty - 1) * 0.18)
        : 0.75;
    for (const d of state.defenders) {
      const base = BASES[d.baseIndex];
      const isInactiveHazard = state.mode === "playing" && state.tutorial.active && d.baseIndex !== 1;
      if (isInactiveHazard) {
        d.x = base.x + (d.baseIndex === 3 ? -34 : d.baseIndex === 2 ? 0 : 0);
        d.y = base.y + (d.baseIndex === 0 ? 22 : d.baseIndex === 2 ? -30 : -10);
        continue;
      }
      d.phase += dt * d.speed * speedScale;
      const swing = Math.sin(d.phase);
      const radius = (0.5 + 0.5 * Math.cos(d.phase * 0.9)) * d.patrolRadius;
      const angle = d.angleBase + swing * d.angleSwing;
      d.x = base.x + Math.cos(angle) * radius * (d.baseIndex === 1 ? -1 : d.baseIndex === 3 ? 1 : 1);
      d.y = base.y + Math.sin(angle) * radius;
      // Keep catcher near home plate lane
      if (d.baseIndex === 0) {
        d.x = base.x + swing * d.patrolRadius * 1.2;
        d.y = base.y + 18 - Math.abs(swing) * 14;
      }
    }

    // Pitcher windup cycle (inactive during opening tutorial so player reads 1B cleanly)
    if (state.mode === "playing" && state.tutorial.active) {
      state.pitcher.alert = false;
    } else {
      state.pitcher.windupPhase += dt * (1.2 + state.difficulty * 0.08);
      state.pitcher.alert = Math.sin(state.pitcher.windupPhase) > 0.35;
    }

    if (state.mode === "playing") {
      if (state.runner.running) {
        const from = BASES[state.runner.baseIndex];
        const to = BASES[state.runner.targetIndex];
        state.runner.progress += dt * state.runner.speed;

        if (state.ball.active) {
          state.ball.progress = Math.min(1.05, state.ball.progress + dt * state.ball.speed);
        }

        const t = Math.min(1, state.runner.progress);
        state.runner.x = from.x + (to.x - from.x) * t;
        state.runner.y = from.y + (to.y - from.y) * t;

        if (state.runner.progress >= 1) {
          resolveBaseAttempt();
        } else if (Math.random() < 0.35) {
          state.particles.push({
            x: state.runner.x,
            y: state.runner.y,
            vx: (Math.random() - 0.5) * 20,
            vy: (Math.random() - 0.5) * 20,
            life: 0.25,
            maxLife: 0.25,
            size: 2.5,
            color: "#e2b98a",
          });
        }
      }
    }

    // Level 2 competing infield hazard: sweeping Shortstop (SS)
    // Driven by limits in LEVEL_CONFIGS[2]
    if (state.mode === "playing" && state.crossHazard.active) {
      const cycleSec = cfg.hazardCycleSec || 4.0;
      const warnEnd = cfg.hazardWarningSec || 1.2;
      const activeEnd = cfg.hazardActiveEndSec || 2.8;
      state.crossHazard.cycleTime = (state.crossHazard.cycleTime + dt) % cycleSec;
      const ct = state.crossHazard.cycleTime;
      state.crossHazard.mode = ct < warnEnd ? "warning" : ct < activeEnd ? "active" : "recovery";

      const moveScale =
        state.crossHazard.mode === "active"
          ? cfg.hazardActiveSpeed || 1.95
          : cfg.hazardIdleSpeed || 0.65;
      state.crossHazard.phase += dt * moveScale;
      state.crossHazard.x = CENTER.x + Math.sin(state.crossHazard.phase) * (cfg.hazardAmpX || 145);
      state.crossHazard.y = CENTER.y + Math.sin(state.crossHazard.phase * 2) * (cfg.hazardAmpY || 96);

      // Only active interval can tag the runner out
      if (
        state.crossHazard.mode === "active" &&
        state.runner.running &&
        circlesOverlap(
          state.runner.x,
          state.runner.y,
          state.runner.radius,
          state.crossHazard.x,
          state.crossHazard.y,
          state.crossHazard.radius
        )
      ) {
        state.ball.active = true;
        state.ball.progress = 1;
        resolveBaseAttempt("Three outs — tagged out by the Level 2 Shortstop (SS) hazard!");
      }
    }

    if (state.runner.safeFlash > 0) state.runner.safeFlash = Math.max(0, state.runner.safeFlash - dt);
    if (state.runner.outFlash > 0) state.runner.outFlash = Math.max(0, state.runner.outFlash - dt);
    if (state.runner.invalidFlash > 0) state.runner.invalidFlash = Math.max(0, state.runner.invalidFlash - dt);
    if (state.banner.timer > 0) state.banner.timer = Math.max(0, state.banner.timer - dt);
    syncObjectStates();

    for (let i = state.particles.length - 1; i >= 0; i--) {
      const p = state.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        state.particles.splice(i, 1);
      } else {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      }
    }
  }

  function drawField() {
    // Low-contrast background outfield grass (muted slate-green for strong foreground separation)
    const grassGrad = ctx.createRadialGradient(CENTER.x, CENTER.y, 120, CENTER.x, CENTER.y, 560);
    grassGrad.addColorStop(0, "#1f5f3c");
    grassGrad.addColorStop(1, "#0f2e20");
    ctx.fillStyle = grassGrad;
    ctx.fillRect(0, 0, W, H);

    // Subtle mowed grass stripes
    ctx.fillStyle = "rgba(255,255,255,0.025)";
    for (let i = 0; i < W; i += 64) {
      ctx.fillRect(i, 0, 32, H);
    }

    // Muted stadium outfield wall & bleacher silhouette at the top
    ctx.save();
    ctx.fillStyle = "rgba(15, 23, 42, 0.52)";
    ctx.fillRect(0, 0, W, 52);
    ctx.strokeStyle = "rgba(148, 163, 184, 0.25)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 52);
    ctx.lineTo(W, 52);
    ctx.stroke();
    // Subtle outfield distance markers
    ctx.fillStyle = "rgba(226, 232, 240, 0.35)";
    ctx.font = "700 10px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("325 FT", 120, 42);
    ctx.fillText("400 FT", W / 2, 42);
    ctx.fillText("325 FT", W - 120, 42);
    ctx.restore();

    // Soft stadium light vignette (keeps focus on the playable diamond)
    ctx.save();
    const glow = ctx.createRadialGradient(CENTER.x, CENTER.y + 10, 40, CENTER.x, CENTER.y + 10, 320);
    glow.addColorStop(0, "rgba(254, 243, 199, 0.08)");
    glow.addColorStop(1, "rgba(15, 23, 42, 0.32)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();

    // Outfield dirt warning track
    ctx.save();
    ctx.beginPath();
    ctx.arc(CENTER.x, CENTER.y + 42, 285, Math.PI * 1.12, Math.PI * 1.88);
    ctx.lineTo(CENTER.x + 250, H);
    ctx.lineTo(CENTER.x - 250, H);
    ctx.closePath();
    ctx.fillStyle = "#784c27";
    ctx.globalAlpha = 0.28;
    ctx.fill();
    ctx.restore();

    // High-contrast playable infield dirt diamond
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(BASES[0].x, BASES[0].y + 38);
    ctx.lineTo(BASES[1].x + 38, BASES[1].y);
    ctx.lineTo(BASES[2].x, BASES[2].y - 38);
    ctx.lineTo(BASES[3].x - 38, BASES[3].y);
    ctx.closePath();
    ctx.fillStyle = "#d49a62";
    ctx.fill();
    ctx.strokeStyle = "#8c5729";
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.restore();

    // Inner grass
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(BASES[0].x, BASES[0].y - 34);
    ctx.lineTo(BASES[1].x - 34, BASES[1].y);
    ctx.lineTo(BASES[2].x, BASES[2].y + 34);
    ctx.lineTo(BASES[3].x + 34, BASES[3].y);
    ctx.closePath();
    ctx.fillStyle = "#228b4f";
    ctx.fill();
    ctx.restore();

    // Crisp chalk foul lines
    ctx.save();
    ctx.strokeStyle = "rgba(255,255,255,0.88)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(BASES[0].x, BASES[0].y);
    ctx.lineTo(BASES[1].x + 200, BASES[1].y - 200);
    ctx.moveTo(BASES[0].x, BASES[0].y);
    ctx.lineTo(BASES[3].x - 200, BASES[3].y - 200);
    ctx.stroke();
    ctx.restore();

    // Basepaths
    ctx.save();
    ctx.strokeStyle = "rgba(255,255,255,0.45)";
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 8]);
    ctx.beginPath();
    ctx.moveTo(BASES[0].x, BASES[0].y);
    for (let i = 1; i <= 4; i++) {
      const b = BASES[i % 4];
      ctx.lineTo(b.x, b.y);
    }
    ctx.stroke();
    ctx.restore();

    // Highlight active next-base lane
    if (state.mode === "playing" && !state.runner.running) {
      const from = BASES[state.runner.baseIndex];
      const targetIdx = (state.runner.baseIndex + 1) % 4;
      const to = BASES[targetIdx];
      const defender = state.defenders.find((d) => d.baseIndex === targetIdx);
      const gap = defender ? distToBase(defender) : 60;
      const isOpen = gap > 38 && !state.pitcher.alert;

      ctx.save();
      ctx.strokeStyle = isOpen ? "rgba(34, 197, 94, 0.9)" : "rgba(245, 158, 11, 0.6)";
      ctx.lineWidth = isOpen ? 6 : 4;
      ctx.beginPath();
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(to.x, to.y);
      ctx.stroke();
      ctx.restore();
    }

    // Pitcher's mound
    ctx.save();
    ctx.beginPath();
    ctx.arc(CENTER.x, CENTER.y, 26, 0, Math.PI * 2);
    ctx.fillStyle = "#c2884f";
    ctx.fill();
    ctx.strokeStyle = "#925e2f";
    ctx.lineWidth = 2;
    ctx.stroke();
    // Rubber
    ctx.fillStyle = "#f8fafc";
    ctx.fillRect(CENTER.x - 10, CENTER.y - 3, 20, 6);
    ctx.restore();
  }

  function drawBases() {
    for (let i = 0; i < BASES.length; i++) {
      const b = BASES[i];
      const half = b.size / 2;

      // Selection halo for active target base ("selected" state)
      if (state.mode === "playing" && b.state === "selected") {
        const pulse = 5 + Math.sin(state.time * 7) * 3;
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(Math.PI / 4);
        ctx.strokeStyle = "rgba(245, 158, 11, 0.9)";
        ctx.lineWidth = 3;
        ctx.strokeRect(-half - pulse, -half - pulse, b.size + pulse * 2, b.size + pulse * 2);
        ctx.restore();
      }

      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(Math.PI / 4);
      // Distinct fills for idle / selected / completed states
      if (b.state === "completed") {
        ctx.fillStyle = "#86efac";
        ctx.strokeStyle = "#14532d";
      } else if (b.state === "selected") {
        ctx.fillStyle = "#fef08a";
        ctx.strokeStyle = "#b45309";
      } else {
        ctx.fillStyle = i === 0 ? "#fef3c7" : "#f8fafc";
        ctx.strokeStyle = "#0f172a";
      }
      ctx.lineWidth = 2.5;
      ctx.fillRect(-half, -half, b.size, b.size);
      ctx.strokeRect(-half, -half, b.size, b.size);
      ctx.restore();

      // Checkmark marker for completed bases
      if (state.mode === "playing" && b.state === "completed") {
        ctx.save();
        ctx.fillStyle = "#14532d";
        ctx.font = "900 12px Segoe UI, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("✓", b.x, b.y + 0.5);
        ctx.restore();
      }

      ctx.fillStyle = b.state === "selected" ? "#fde047" : "rgba(15, 23, 42, 0.78)";
      ctx.font = "700 11px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const labelOffsetY = i === 0 ? 30 : i === 2 ? -28 : 28;
      ctx.fillText(b.name.toUpperCase(), b.x, b.y + labelOffsetY);
    }
  }

  function drawDefenders() {
    const nextTarget = (state.runner.baseIndex + 1) % 4;

    for (const d of state.defenders) {
      const isInactiveHazard = state.mode === "playing" && state.tutorial.active && d.baseIndex !== 1;
      const isNext = state.mode === "playing" && d.baseIndex === nextTarget;
      const gap = distToBase(d);
      const laneOpen = gap > 38;

      // Coverage ring (hidden for inactive tutorial hazards)
      if (!isInactiveHazard) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.coverageRadius * 0.72, 0, Math.PI * 2);
        if (isNext) {
          ctx.fillStyle = laneOpen ? "rgba(34, 197, 94, 0.18)" : "rgba(239, 68, 68, 0.24)";
          ctx.strokeStyle = laneOpen ? "rgba(34, 197, 94, 0.92)" : "rgba(239, 68, 68, 0.95)";
          ctx.lineWidth = 2.5;
        } else {
          ctx.fillStyle = "rgba(15, 23, 42, 0.12)";
          ctx.strokeStyle = "rgba(255, 255, 255, 0.25)";
          ctx.lineWidth = 1.5;
        }
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      // Defender body (dimmed when inactive during tutorial)
      ctx.save();
      ctx.globalAlpha = isInactiveHazard ? 0.38 : 1;
      ctx.beginPath();
      ctx.arc(d.x, d.y, 13, 0, Math.PI * 2);
      ctx.fillStyle = isInactiveHazard ? "#475569" : "#1d4ed8";
      ctx.fill();
      ctx.strokeStyle = "#f8fafc";
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = "#f8fafc";
      ctx.font = "700 10px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(d.label, d.x, d.y + 0.5);
      ctx.restore();
    }

    // Pitcher
    ctx.save();
    ctx.beginPath();
    ctx.arc(CENTER.x, CENTER.y, 14, 0, Math.PI * 2);
    ctx.fillStyle = state.pitcher.alert ? "#dc2626" : "#0284c7";
    ctx.fill();
    ctx.strokeStyle = "#f8fafc";
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ctx.fillStyle = "#f8fafc";
    ctx.font = "800 10px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("P", CENTER.x, CENTER.y + 0.5);
    ctx.restore();

    if (state.pitcher.alert) {
      ctx.save();
      ctx.strokeStyle = "rgba(239, 68, 68, 0.75)";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(CENTER.x, CENTER.y, 22 + Math.sin(state.time * 12) * 3, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawRunnerAndBall() {
    // Particles
    for (const p of state.particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Runner (aligned to collision radius = state.runner.radius)
    ctx.save();
    const shakeX =
      !prefersReducedMotion && state.runner.outFlash > 0
        ? Math.sin(state.time * 55) * 4
        : !prefersReducedMotion && state.runner.invalidFlash > 0
          ? Math.sin(state.time * 45) * 2.5
          : 0;
    const rx = state.runner.x + shakeX;
    const ry = state.runner.y;

    // Distinct success outline
    if (state.runner.safeFlash > 0) {
      const expand = prefersReducedMotion ? 5 : (1 - state.runner.safeFlash / 0.45) * 14 + 4;
      ctx.beginPath();
      ctx.arc(rx, ry, state.runner.radius + expand, 0, Math.PI * 2);
      ctx.strokeStyle = "#22c55e";
      ctx.lineWidth = 3;
      ctx.stroke();
    }

    // Distinct invalid-action / out outline cue
    if (state.runner.outFlash > 0 || state.runner.invalidFlash > 0) {
      ctx.beginPath();
      ctx.arc(rx, ry, state.runner.radius + 7, 0, Math.PI * 2);
      ctx.strokeStyle = "#ef4444";
      ctx.lineWidth = 3;
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.arc(rx, ry, state.runner.radius, 0, Math.PI * 2);
    ctx.fillStyle =
      state.runner.outFlash > 0
        ? "#ef4444"
        : state.runner.safeFlash > 0
          ? "#22c55e"
          : "#f59e0b";
    ctx.fill();
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.fillStyle = "#0f172a";
    ctx.font = "800 10px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("YOU", rx, ry + 0.5);
    ctx.restore();

    // Thrown ball
    if (state.ball.active) {
      const t = Math.min(1, state.ball.progress);
      const bx = state.ball.fromX + (state.ball.toX - state.ball.fromX) * t;
      const by = state.ball.fromY + (state.ball.toY - state.ball.fromY) * t - Math.sin(t * Math.PI) * 28;

      ctx.save();
      ctx.strokeStyle = "rgba(255,255,255,0.4)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(state.ball.fromX, state.ball.fromY);
      ctx.lineTo(bx, by);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(bx, by, 7, 0, Math.PI * 2);
      ctx.fillStyle = "#ffffff";
      ctx.fill();
      ctx.strokeStyle = "#ef4444";
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawBanner() {
    if (state.banner.timer <= 0) return;
    const alpha = Math.min(1, state.banner.timer * 1.4);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = "rgba(15, 23, 42, 0.82)";
    ctx.fillRect(W / 2 - 140, 26, 280, 48);
    ctx.strokeStyle = state.banner.color;
    ctx.lineWidth = 2.5;
    ctx.strokeRect(W / 2 - 140, 26, 280, 48);

    ctx.fillStyle = state.banner.color;
    ctx.font = "800 22px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(state.banner.text, W / 2, 51);
    ctx.restore();
  }

  function drawTutorialHint() {
    if (state.mode !== "playing" || !state.tutorial.active || state.tutorial.hintDismissed) {
      return;
    }
    const midX = (BASES[0].x + BASES[1].x) / 2 + 12;
    const midY = (BASES[0].y + BASES[1].y) / 2 + 44;
    const bob = Math.sin(state.time * 4) * 3;

    ctx.save();
    ctx.fillStyle = "rgba(15, 23, 42, 0.88)";
    ctx.strokeStyle = "#22c55e";
    ctx.lineWidth = 2;
    const boxW = 228;
    const boxH = 34;
    ctx.beginPath();
    ctx.roundRect(midX - boxW / 2, midY - boxH / 2 + bob, boxW, boxH, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#f8fafc";
    ctx.font = "700 12px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("GREEN lane → Tap / Space to run!", midX, midY + bob + 0.5);
    ctx.restore();
  }

  function drawPauseOverlay() {
    if (state.mode !== "playing" || !state.paused) return;
    ctx.save();
    ctx.fillStyle = "rgba(15, 23, 42, 0.58)";
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "rgba(30, 41, 59, 0.94)";
    ctx.strokeStyle = "#f59e0b";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(W / 2 - 170, H / 2 - 42, 340, 84, 12);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#f8fafc";
    ctx.font = "800 22px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("PAUSED", W / 2, H / 2 - 10);

    ctx.fillStyle = "#cbd5e1";
    ctx.font = "600 13px Segoe UI, sans-serif";
    ctx.fillText("Press P / Esc or Resume to continue", W / 2, H / 2 + 18);
    ctx.restore();
  }

  function drawCrossHazard() {
    if (state.mode !== "playing" || !state.crossHazard.active) return;

    // Dashed sweep lane indicator (Level 2 visual distinction)
    const cfg = LEVEL_CONFIGS[state.level] || LEVEL_CONFIGS[1];
    const ampX = cfg.hazardAmpX || 145;
    const ampY = cfg.hazardAmpY || 96;
    ctx.save();
    ctx.strokeStyle = "rgba(249, 115, 22, 0.45)";
    ctx.lineWidth = 2;
    ctx.setLineDash([7, 7]);
    ctx.beginPath();
    for (let i = 0; i <= 40; i++) {
      const p = (i / 40) * Math.PI * 2;
      const px = CENTER.x + Math.sin(p) * ampX;
      const py = CENTER.y + Math.sin(p * 2) * ampY;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.restore();

    // Roaming Shortstop (SS) hazard with distinct warning / active / recovery visuals
    const h = state.crossHazard;
    ctx.save();
    ctx.beginPath();
    ctx.arc(h.x, h.y, h.radius + 9, 0, Math.PI * 2);
    if (h.mode === "warning") {
      ctx.fillStyle = "rgba(250, 204, 21, 0.22)";
      ctx.strokeStyle = "rgba(250, 204, 21, 0.95)";
      ctx.setLineDash([4, 4]);
    } else if (h.mode === "active") {
      ctx.fillStyle = "rgba(239, 68, 68, 0.28)";
      ctx.strokeStyle = "rgba(239, 68, 68, 0.98)";
    } else {
      ctx.fillStyle = "rgba(34, 197, 94, 0.14)";
      ctx.strokeStyle = "rgba(34, 197, 94, 0.75)";
      ctx.setLineDash([6, 4]);
    }
    ctx.lineWidth = 2.5;
    ctx.fill();
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.beginPath();
    ctx.arc(h.x, h.y, h.radius, 0, Math.PI * 2);
    ctx.fillStyle = h.mode === "warning" ? "#eab308" : h.mode === "active" ? "#dc2626" : "#475569";
    ctx.fill();
    ctx.strokeStyle = "#fef3c7";
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = h.mode === "warning" ? "#0f172a" : "#ffffff";
    ctx.font = "800 10px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("SS", h.x, h.y + 0.5);

    // Compact phase label
    ctx.font = "700 9px Segoe UI, sans-serif";
    ctx.fillStyle = h.mode === "warning" ? "#fde047" : h.mode === "active" ? "#fca5a5" : "#86efac";
    ctx.fillText(h.mode.toUpperCase(), h.x, h.y - h.radius - 13);
    ctx.restore();
  }

  function render() {
    ctx.clearRect(0, 0, W, H);
    drawField();
    drawBases();
    drawDefenders();
    drawCrossHazard();
    drawRunnerAndBall();
    drawTutorialHint();
    drawBanner();
    drawPauseOverlay();
  }

  // Single requestAnimationFrame loop (started strictly once)
  let loopStarted = false;
  let lastTime = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;

    update(dt);
    render();
    requestAnimationFrame(loop);
  }

  function startLoopOnce() {
    if (loopStarted) return;
    loopStarted = true;
    requestAnimationFrame(loop);
  }

  // Map client pointer coordinates into 960x540 logical canvas space
  function mapPointerToCanvas(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) {
      return { x: 0, y: 0, inside: false };
    }
    const x = ((clientX - rect.left) / rect.width) * W;
    const y = ((clientY - rect.top) / rect.height) * H;
    const inside = x >= 0 && x <= W && y >= 0 && y <= H;
    return { x, y, inside };
  }

  // Unified input state (cleared on window blur)
  const heldKeys = new Set();
  let pointerHeld = false;

  // Map both keyboard and pointer inputs to the exact same game actions
  function dispatchAction(action) {
    unlockAudio();
    switch (action) {
      case "run":
        if (state.mode === "playing" && !state.paused) {
          triggerRun();
        }
        break;
      case "pause":
        togglePause();
        break;
      case "mute":
        toggleMute();
        break;
      case "retry":
        startGame(state.level);
        break;
      case "start":
        startGame(1);
        break;
      case "next":
        startGame(2);
        break;
      default:
        break;
    }
  }

  function clearHeldInputs() {
    heldKeys.clear();
    pointerHeld = false;
  }

  // Controls
  startBtn.addEventListener("click", () => dispatchAction("start"));
  if (nextLevelBtn) {
    nextLevelBtn.addEventListener("click", () => dispatchAction("next"));
  }
  restartBtn.addEventListener("click", () => dispatchAction("start"));
  if (muteBtn) {
    muteBtn.addEventListener("click", () => dispatchAction("mute"));
  }
  if (pauseBtn) {
    pauseBtn.addEventListener("click", () => dispatchAction("pause"));
  }
  if (retryBtn) {
    retryBtn.addEventListener("click", () => dispatchAction("retry"));
  }

  canvas.addEventListener("pointerdown", (e) => {
    const pos = mapPointerToCanvas(e.clientX, e.clientY);
    if (!pos.inside) return;
    if (pointerHeld) return;
    pointerHeld = true;
    dispatchAction("run");
  });
  window.addEventListener("pointerup", () => {
    pointerHeld = false;
  });
  window.addEventListener("pointercancel", () => {
    pointerHeld = false;
  });

  window.addEventListener("keydown", (e) => {
    if (heldKeys.has(e.code)) return;
    heldKeys.add(e.code);

    if (e.code === "Space" || e.code === "Enter") {
      if (state.mode === "playing") {
        e.preventDefault();
        dispatchAction("run");
      } else {
        e.preventDefault();
        dispatchAction("start");
      }
    } else if (e.code === "KeyP" || e.code === "Escape") {
      e.preventDefault();
      dispatchAction("pause");
    } else if (e.code === "KeyM") {
      e.preventDefault();
      dispatchAction("mute");
    } else if (e.code === "KeyR") {
      e.preventDefault();
      dispatchAction("retry");
    }
  });
  window.addEventListener("keyup", (e) => {
    heldKeys.delete(e.code);
  });
  window.addEventListener("blur", clearHeldInputs);

  updateHUD();
  startLoopOnce();
})();
