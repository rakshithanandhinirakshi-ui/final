(() => {
  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");

  const startOverlay = document.getElementById("start-overlay");
  const gameoverOverlay = document.getElementById("gameover-overlay");
  const startBtn = document.getElementById("start-btn");
  const restartBtn = document.getElementById("restart-btn");
  const retryBtn = document.getElementById("retry-btn");

  const runsEl = document.getElementById("runs-value");
  const outsEl = document.getElementById("outs-value");
  const streakEl = document.getElementById("streak-value");
  const bestEl = document.getElementById("best-value");
  const finalRunsEl = document.getElementById("final-runs");
  const finalBestEl = document.getElementById("final-best");
  const statusTipEl = document.getElementById("status-tip");
  const nextBaseLabelEl = document.getElementById("next-base-label");

  const W = canvas.width;
  const H = canvas.height;

  // Diamond geometry (single-screen centered infield for 960x540 logical canvas)
  const CENTER = { x: W / 2, y: H / 2 + 12 };
  const RADIUS = 165;
  const BASES = [
    { name: "Home", x: CENTER.x, y: CENTER.y + RADIUS },
    { name: "1st", x: CENTER.x + RADIUS, y: CENTER.y },
    { name: "2nd", x: CENTER.x, y: CENTER.y - RADIUS },
    { name: "3rd", x: CENTER.x - RADIUS, y: CENTER.y },
  ];

  const BEST_KEY = "g0215_diamond_dash_best";
  let bestScore = Number(localStorage.getItem(BEST_KEY) || 0);

  const state = {
    mode: "menu", // "menu" | "playing" | "gameover"
    runs: 0,
    outs: 0,
    streak: 0,
    difficulty: 1,
    time: 0,
    runner: {
      baseIndex: 0,
      targetIndex: 1,
      running: false,
      progress: 0,
      speed: 2.15,
      x: BASES[0].x,
      y: BASES[0].y,
      safeFlash: 0,
      outFlash: 0,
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
  };

  function createDefenders() {
    // Each defender guards a base and patrols back and forth along an arc
    return [
      {
        label: "1B",
        baseIndex: 1,
        x: BASES[1].x,
        y: BASES[1].y,
        phase: 0.4,
        speed: 1.55,
        patrolRadius: 68,
        angleBase: Math.PI * 0.72,
        angleSwing: 0.62,
        coverageRadius: 48,
      },
      {
        label: "2B",
        baseIndex: 2,
        x: BASES[2].x,
        y: BASES[2].y,
        phase: 1.8,
        speed: 1.85,
        patrolRadius: 74,
        angleBase: Math.PI * 0.5,
        angleSwing: 0.75,
        coverageRadius: 50,
      },
      {
        label: "3B",
        baseIndex: 3,
        x: BASES[3].x,
        y: BASES[3].y,
        phase: 3.1,
        speed: 1.7,
        patrolRadius: 68,
        angleBase: Math.PI * 0.28,
        angleSwing: 0.62,
        coverageRadius: 48,
      },
      {
        label: "C",
        baseIndex: 0,
        x: BASES[0].x,
        y: BASES[0].y + 24,
        phase: 4.2,
        speed: 1.4,
        patrolRadius: 42,
        angleBase: Math.PI * 0.5,
        angleSwing: 0.85,
        coverageRadius: 44,
      },
    ];
  }

  state.defenders = createDefenders();

  function updateHUD() {
    runsEl.textContent = String(state.runs);
    outsEl.textContent = `${state.outs} / 3`;
    streakEl.textContent = String(state.streak);
    bestEl.textContent = String(bestScore);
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

  function startGame() {
    state.mode = "playing";
    state.runs = 0;
    state.outs = 0;
    state.streak = 0;
    state.difficulty = 1;
    state.time = 0;
    state.ball.active = false;
    state.particles = [];
    state.defenders = createDefenders();
    state.banner.timer = 0;
    state.tutorial.active = true;
    state.tutorial.hintDismissed = false;
    resetRunnerToBase(0);

    startOverlay.classList.add("hidden");
    gameoverOverlay.classList.add("hidden");
    statusTipEl.textContent = "Tutorial: Wait for the 1B lane to turn green, then tap or press Space.";
    updateHUD();
  }

  function endGame() {
    state.mode = "gameover";
    if (state.runs > bestScore) {
      bestScore = state.runs;
      localStorage.setItem(BEST_KEY, String(bestScore));
    }
    finalRunsEl.textContent = String(state.runs);
    finalBestEl.textContent = String(bestScore);
    gameoverOverlay.classList.remove("hidden");
    statusTipEl.textContent = "Inning over. Click Play Again to start a fresh inning.";
    updateHUD();
  }

  function distToBase(defender) {
    const b = BASES[defender.baseIndex];
    return Math.hypot(defender.x - b.x, defender.y - b.y);
  }

  function triggerRun() {
    if (state.mode !== "playing") return;
    if (state.runner.running) return;

    const targetIdx = (state.runner.baseIndex + 1) % 4;
    const defender = state.defenders.find((d) => d.baseIndex === targetIdx);
    const gap = defender ? distToBase(defender) : 60;

    state.runner.running = true;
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

  function resolveBaseAttempt() {
    const targetIdx = state.runner.targetIndex;
    const ballArrivedFirst = state.ball.active && state.ball.progress >= 1;

    state.runner.running = false;
    state.ball.active = false;

    if (ballArrivedFirst) {
      // OUT
      state.outs += 1;
      state.streak = 0;
      state.runner.outFlash = 0.5;
      spawnDust(BASES[targetIdx].x, BASES[targetIdx].y, "#ef4444", 14);
      showBanner("OUT!", "#ef4444", 1.1);
      statusTipEl.textContent = `Thrown out at ${BASES[targetIdx].name}! Wait for the defender to drift away.`;

      if (state.outs >= 3) {
        updateHUD();
        endGame();
        return;
      }
      // Return to Home after an out
      resetRunnerToBase(0);
    } else {
      // SAFE
      state.streak += 1;
      state.runner.safeFlash = 0.45;
      spawnDust(BASES[targetIdx].x, BASES[targetIdx].y, "#22c55e", 12);

      if (state.tutorial.active) {
        state.tutorial.active = false;
        state.tutorial.hintDismissed = true;
      }

      if (targetIdx === 0) {
        state.runs += 1;
        state.difficulty = 1 + state.runs * 0.35;
        showBanner("RUN SCORED! +1", "#f59e0b", 1.25);
        statusTipEl.textContent = "Nice slide home! Next runner ready.";
        if (state.runs > bestScore) {
          bestScore = state.runs;
          localStorage.setItem(BEST_KEY, String(bestScore));
        }
      } else {
        showBanner("SAFE!", "#22c55e", 0.85);
        statusTipEl.textContent = `Safe at ${BASES[targetIdx].name}! Read ${BASES[(targetIdx + 1) % 4].name} defender.`;
      }
      resetRunnerToBase(targetIdx);
    }
  }

  function update(dt) {
    state.time += dt;

    // Update defenders even on menu so the field feels alive.
    // During the opening tutorial challenge, keep later hazards (2B, 3B, C) inactive.
    const speedScale = state.mode === "playing" ? 1 + (state.difficulty - 1) * 0.18 : 0.75;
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

    if (state.runner.safeFlash > 0) state.runner.safeFlash = Math.max(0, state.runner.safeFlash - dt);
    if (state.runner.outFlash > 0) state.runner.outFlash = Math.max(0, state.runner.outFlash - dt);
    if (state.banner.timer > 0) state.banner.timer = Math.max(0, state.banner.timer - dt);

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
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = i === 0 ? "#fef3c7" : "#f8fafc";
      ctx.strokeStyle = "#0f172a";
      ctx.lineWidth = 2.5;
      ctx.fillRect(-12, -12, 24, 24);
      ctx.strokeRect(-12, -12, 24, 24);
      ctx.restore();

      ctx.fillStyle = "rgba(15, 23, 42, 0.72)";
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

    // Runner
    ctx.save();
    ctx.beginPath();
    ctx.arc(state.runner.x, state.runner.y, 14, 0, Math.PI * 2);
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
    ctx.fillText("YOU", state.runner.x, state.runner.y + 0.5);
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

  function render() {
    ctx.clearRect(0, 0, W, H);
    drawField();
    drawBases();
    drawDefenders();
    drawRunnerAndBall();
    drawTutorialHint();
    drawBanner();
  }

  // Single requestAnimationFrame loop
  let lastTime = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;

    update(dt);
    render();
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

  // Controls
  startBtn.addEventListener("click", startGame);
  restartBtn.addEventListener("click", startGame);
  if (retryBtn) {
    retryBtn.addEventListener("click", startGame);
  }
  canvas.addEventListener("pointerdown", (e) => {
    const pos = mapPointerToCanvas(e.clientX, e.clientY);
    if (pos.inside && state.mode === "playing") {
      triggerRun();
    }
  });
  window.addEventListener("keydown", (e) => {
    if (e.code === "Space" || e.code === "Enter") {
      if (state.mode === "playing") {
        e.preventDefault();
        triggerRun();
      }
    }
  });

  updateHUD();
  requestAnimationFrame(loop);
})();
