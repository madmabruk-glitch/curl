/**
 * Pebble & Iron — Core game controller and state machine.
 * Coordinates fixed-timestep physics, sweeping trails, tactical AI turns,
 * Free Guard Zone enforcement, end scoring, camera framing, and HUD sync.
 */

import { chooseAiShot } from './ai.js';
import { CurlingAudio } from './audio.js';
import { PHYSICS, RULES, SHEET, TEAMS, getWeightLabel } from './constants.js';
import {
  allStonesStopped,
  buildDeliveryVelocity,
  cloneStone,
  createStone,
  predictTrajectory,
  stepPhysics,
} from './physics.js';
import { CurlingRenderer } from './renderer.js';
import {
  applyEndResult,
  checkFreeGuardViolation,
  createInitialMatch,
  evaluateHouse,
  isHogged,
  nextThrowingTeam,
  remainingStonesForTeam,
} from './scoring.js';
import { buildShotScene } from './shots.js';

export class PebbleAndIronGame {
  constructor(canvas, ui) {
    this.canvas = canvas;
    this.ui = ui;
    this.renderer = new CurlingRenderer(canvas);
    this.audio = new CurlingAudio();

    this.mode = 'ai'; // 'ai' | 'local'
    this.aiLevel = 'competitive';
    this.totalEnds = RULES.defaultEnds;
    this.cameraMode = 'sheet'; // 'sheet' | 'house'

    this.phase = 'TITLE'; // TITLE | AIM | AI_THINK | SLIDE | END_SUMMARY | MATCH_OVER
    this.match = createInitialMatch(this.totalEnds);
    this.stones = [];
    this.beforeShotSnapshot = [];
    this.activeStoneId = null;
    this.currentTeam = 'away';

    this.aim = {
      hackY: 0,
      angle: -0.025,
      weight: 0.45,
      curl: 1, // +1 CW (in-turn), -1 CCW (out-turn)
    };
    this.preview = null;
    this.previewSwept = null;

    this.sweepHeld = false;
    this.aiSweep = false;
    this.isSweeping = false;
    this.sweepEnergy = PHYSICS.maxSweepEnergy;
    this.brushTrails = [];
    this.activeTrail = null;
    this.particles = [];
    this.banner = null;
    this.showCalipers = false;

    this.evaluation = evaluateHouse([]);
    this.aiThinkTimer = 0;
    this.pendingAiShot = null;
    this.stoneCounter = 1;

    this.time = 0;
    this.accumulator = 0;
    this.lastFrame = 0;
    this.rafId = 0;
    this.frozen = false;

    this.bindUi();
  }

  bindUi() {
    this.ui.btnStart?.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playClick();
      this.startMatch();
    });
    this.ui.btnNextEnd?.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playClick();
      this.advanceEnd();
    });
    this.ui.btnPlayAgain?.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playClick();
      this.startMatch();
    });
    this.ui.btnDeliver?.addEventListener('click', () => {
      this.audio.unlock();
      this.deliverCurrentStone();
    });
    this.ui.btnCurlLeft?.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playClick();
      this.setCurl(-1);
    });
    this.ui.btnCurlRight?.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playClick();
      this.setCurl(1);
    });
    this.ui.btnCamera?.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playClick();
      this.toggleCameraMode();
    });
    this.ui.btnSweep?.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.audio.unlock();
      this.setSweepHeld(true);
    });
    this.ui.btnSweep?.addEventListener('pointerup', () => this.setSweepHeld(false));
    this.ui.btnSweep?.addEventListener('pointerleave', () => this.setSweepHeld(false));

    this.ui.btnMute?.addEventListener('click', () => {
      this.audio.unlock();
      this.toggleMute();
    });
    this.ui.btnRestart?.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playClick();
      this.startMatch();
    });
    this.ui.weightSlider?.addEventListener('input', (e) => {
      if (this.phase === 'AIM' && this.isHumanTurn()) {
        this.aim.weight = Math.max(0.05, Math.min(1, Number(e.target.value) / 100));
        this.recomputePreview();
        this.syncHud();
      }
    });

    this.ui.modeButtons?.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.mode = btn.dataset.mode;
        this.ui.modeButtons.forEach((b) => b.classList.toggle('active', b === btn));
        this.ui.aiGroup?.classList.toggle('hidden', this.mode !== 'ai');
        this.audio.unlock();
        this.audio.playClick();
      });
    });

    this.ui.endsButtons?.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.totalEnds = Number(btn.dataset.ends) || 4;
        this.ui.endsButtons.forEach((b) => b.classList.toggle('active', b === btn));
        this.audio.unlock();
        this.audio.playClick();
      });
    });

    this.ui.aiButtons?.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.aiLevel = btn.dataset.level;
        this.ui.aiButtons.forEach((b) => b.classList.toggle('active', b === btn));
        this.audio.unlock();
        this.audio.playClick();
      });
    });
  }

  start() {
    this.lastFrame = performance.now();
    const tick = (now) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrame) / 1000));
      this.lastFrame = now;
      this.update(dt);
      this.render();
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
    this.syncHud();
  }

  loadShowcaseShot(shotName) {
    const ok = buildShotScene(shotName, this);
    if (ok) {
      this.syncHud();
      this.render();
    }
    return ok;
  }

  startMatch() {
    this.frozen = false;
    this.match = createInitialMatch(this.totalEnds);
    this.stones = [];
    this.brushTrails = [];
    this.particles = [];
    this.activeTrail = null;
    this.activeStoneId = null;
    this.showCalipers = false;
    this.cameraMode = 'sheet';
    this.renderer.setCameraTarget('sheet');
    this.prepareNextTurn();
    this.showBanner(`End 1 · ${TEAMS[this.match.hammer].name} holds hammer`, 2.8);
    this.syncHud();
  }

  advanceEnd() {
    if (this.phase !== 'END_SUMMARY') return;
    if (this.match.end >= this.match.totalEnds) {
      this.phase = 'MATCH_OVER';
      this.audio.playEndChime(true);
      this.syncHud();
      return;
    }

    this.match.end += 1;
    this.match.stonesThrown = { home: 0, away: 0 };
    this.stones = [];
    this.brushTrails = [];
    this.particles = [];
    this.activeStoneId = null;
    this.showCalipers = false;
    this.cameraMode = 'sheet';
    this.renderer.setCameraTarget('sheet');
    this.prepareNextTurn();
    this.showBanner(`End ${this.match.end} · ${TEAMS[this.match.hammer].name} holds hammer`, 2.8);
    this.syncHud();
  }

  prepareNextTurn() {
    const totalThrown = this.match.stonesThrown.home + this.match.stonesThrown.away;
    if (totalThrown >= RULES.stonesPerTeam * 2) {
      this.finishEnd();
      return;
    }

    this.currentTeam = nextThrowingTeam(this.match.hammer, totalThrown);
    this.sweepHeld = false;
    this.aiSweep = false;
    this.isSweeping = false;
    this.sweepEnergy = PHYSICS.maxSweepEnergy;
    this.activeStoneId = null;
    this.activeTrail = null;

    // Gentle default aiming line pointing down the center toward the button
    this.aim = {
      hackY: 0,
      angle: this.aim.curl > 0 ? -0.042 : 0.042,
      weight: 0.45,
      curl: this.aim.curl,
    };

    if (this.cameraMode === 'sheet') {
      this.renderer.setCameraTarget('sheet');
    }

    this.updateEvaluation();

    if (this.isHumanTurn()) {
      this.phase = 'AIM';
      this.recomputePreview();
    } else {
      this.phase = 'AI_THINK';
      this.aiThinkTimer = 0.72;
      this.pendingAiShot = chooseAiShot(this.stones, this.currentTeam, this.match, this.aiLevel);
      this.aim.hackY = this.pendingAiShot.hackY;
      this.aim.curl = this.pendingAiShot.curl;
      this.aim.angle = this.pendingAiShot.aimAngle;
      this.aim.weight = this.pendingAiShot.weight;
      this.recomputePreview();
    }

    this.syncHud();
  }

  isHumanTurn() {
    return this.mode === 'local' || this.currentTeam === 'home';
  }

  setHackOffset(y) {
    this.aim.hackY = Math.max(-SHEET.hackMaxOffset, Math.min(SHEET.hackMaxOffset, y));
    this.recomputePreview();
  }

  setAim(angle, weight) {
    this.aim.angle = angle;
    this.aim.weight = Math.max(0.08, Math.min(1, weight));
    this.recomputePreview();
    this.syncHud();
  }

  nudgeAim(delta) {
    this.aim.angle = Math.max(-0.24, Math.min(0.24, this.aim.angle + delta));
    this.recomputePreview();
    this.syncHud();
  }

  nudgeWeight(delta) {
    this.aim.weight = Math.max(0.08, Math.min(1, this.aim.weight + delta));
    this.recomputePreview();
    this.syncHud();
  }

  setCurl(curlDir) {
    this.aim.curl = curlDir >= 0 ? 1 : -1;
    this.recomputePreview();
    this.syncHud();
  }

  setSweepHeld(held) {
    this.sweepHeld = held;
  }

  toggleCameraMode() {
    this.cameraMode = this.cameraMode === 'sheet' ? 'house' : 'sheet';
    this.renderer.setCameraTarget(this.cameraMode);
    this.syncHud();
  }

  toggleMute() {
    this.audio.setMuted(!this.audio.muted);
    this.syncHud();
  }

  recomputePreview() {
    this.preview = predictTrajectory(
      this.stones,
      this.aim.hackY,
      this.aim.angle,
      this.aim.weight,
      this.aim.curl,
      false
    );
    this.previewSwept = predictTrajectory(
      this.stones,
      this.aim.hackY,
      this.aim.angle,
      this.aim.weight,
      this.aim.curl,
      true
    );
  }

  deliverCurrentStone(override = null) {
    if (this.phase !== 'AIM' && this.phase !== 'AI_THINK') return;

    const hackY = override ? override.hackY : this.aim.hackY;
    const angle = override ? override.aimAngle : this.aim.angle;
    const weight = override ? override.weight : this.aim.weight;
    const curl = override ? override.curl : this.aim.curl;

    this.beforeShotSnapshot = this.stones.map(cloneStone);
    const vel = buildDeliveryVelocity(hackY, angle, weight);
    const id = `s_${this.stoneCounter++}`;
    const stone = createStone({
      id,
      team: this.currentTeam,
      x: SHEET.releaseX,
      y: hackY,
      vx: vel.vx,
      vy: vel.vy,
      curl,
    });
    stone.delivered = true;

    this.stones.push(stone);
    this.activeStoneId = id;
    this.match.stonesThrown[this.currentTeam] += 1;
    this.sweepHeld = false;
    this.aiSweep = false;
    this.isSweeping = false;
    this.sweepEnergy = PHYSICS.maxSweepEnergy;
    this.activeTrail = null;

    // Fade older brush trails subtly so the newest swept line shines clearly
    for (const trail of this.brushTrails) {
      trail.alpha = Math.max(0.18, (trail.alpha ?? 1) * 0.56);
    }
    if (this.brushTrails.length > 8) {
      this.brushTrails.shift();
    }

    this.phase = 'SLIDE';
    this.audio.playRelease();
    this.announce(`${TEAMS[this.currentTeam].name} delivers ${getWeightLabel(weight)} weight.`);
    this.syncHud();
  }

  update(dt) {
    if (!this.frozen) {
      this.time += dt;
    }

    this.renderer.updateCamera(dt);

    if (this.banner && this.banner.timer > 0 && !this.frozen) {
      this.banner.timer -= dt;
    }

    this.updateParticles(dt);

    if (this.frozen) return;

    if (this.phase === 'AI_THINK') {
      this.aiThinkTimer -= dt;
      if (this.aiThinkTimer <= 0 && this.pendingAiShot) {
        const shot = this.pendingAiShot;
        this.pendingAiShot = null;
        this.showBanner(`${TEAMS[this.currentTeam].name} calls ${shot.intent}`, 1.7);
        this.deliverCurrentStone(shot);
      }
      return;
    }

    if (this.phase !== 'SLIDE') {
      this.audio.updateSlide(0, false);
      return;
    }

    const activeStone = this.stones.find((s) => s.id === this.activeStoneId && s.active);

    // AI dynamically sweeps its own stone if it sees it falling short of the target tee
    if (!this.isHumanTurn() && activeStone && activeStone.x > SHEET.nearHogX && activeStone.x < SHEET.teeX - 1.2) {
      const speed = Math.hypot(activeStone.vx, activeStone.vy);
      this.aiSweep = speed < 2.2 && this.sweepEnergy > 18;
    } else {
      this.aiSweep = false;
    }

    const wantSweep = this.isHumanTurn() ? this.sweepHeld : this.aiSweep;
    const canSweep =
      activeStone &&
      activeStone.x >= SHEET.nearHogX &&
      Math.hypot(activeStone.vx, activeStone.vy) > 0.14 &&
      this.sweepEnergy > 1;

    this.isSweeping = Boolean(wantSweep && canSweep);

    if (this.isSweeping) {
      this.sweepEnergy = Math.max(0, this.sweepEnergy - PHYSICS.sweepDrainPerSec * dt);
    } else {
      this.sweepEnergy = Math.min(PHYSICS.maxSweepEnergy, this.sweepEnergy + PHYSICS.sweepRegenPerSec * dt);
    }

    // Fixed-timestep physics accumulator prevents stone tunneling at takeout speed
    this.accumulator += dt;
    const events = [];
    while (this.accumulator >= PHYSICS.fixedDt) {
      const stepEvents = stepPhysics(this.stones, PHYSICS.fixedDt, {
        sweeping: this.isSweeping,
        activeStoneId: this.activeStoneId,
      });
      events.push(...stepEvents);
      this.accumulator -= PHYSICS.fixedDt;
    }

    for (const ev of events) {
      if (ev.type === 'hit') {
        this.audio.playStoneHit(ev.impact);
        this.renderer.triggerShake(Math.min(7, ev.impact * 1.45));
        this.spawnImpactSparks(ev.x, ev.y, ev.impact);
      } else if (ev.type === 'board' || ev.type === 'out') {
        this.audio.playBoardThud();
        this.renderer.triggerShake(2.2);
      }
    }

    // Record continuous brushed-ice trail segments & frost spray ahead of active stone
    if (activeStone && Math.hypot(activeStone.vx, activeStone.vy) > 0.1) {
      this.recordTrailPoint(activeStone, this.isSweeping);
      if (this.isSweeping && Math.random() < 0.72) {
        this.spawnFrostSpray(activeStone);
      }
    }

    const maxSpeed = this.stones.reduce(
      (m, s) => (s.active ? Math.max(m, Math.hypot(s.vx, s.vy)) : m),
      0
    );
    this.audio.updateSlide(maxSpeed, this.isSweeping);

    if (allStonesStopped(this.stones)) {
      this.resolveAfterShot();
    }
  }

  recordTrailPoint(stone, swept) {
    if (!this.activeTrail || this.activeTrail.swept !== swept) {
      this.activeTrail = {
        swept,
        alpha: 1,
        points: [{ x: stone.x, y: stone.y }],
      };
      this.brushTrails.push(this.activeTrail);
      return;
    }

    const last = this.activeTrail.points[this.activeTrail.points.length - 1];
    if (!last || Math.hypot(stone.x - last.x, stone.y - last.y) >= 0.22) {
      this.activeTrail.points.push({ x: stone.x, y: stone.y });
      if (this.activeTrail.points.length > PHYSICS.maxBrushPoints) {
        this.activeTrail.points.shift();
      }
    }
  }

  spawnFrostSpray(stone) {
    const speed = Math.hypot(stone.vx, stone.vy);
    const dirX = stone.vx / speed;
    const dirY = stone.vy / speed;
    const frontX = stone.x + dirX * (SHEET.stoneRadius + 0.34);
    const frontY = stone.y + dirY * (SHEET.stoneRadius + 0.34);
    const side = (Math.random() - 0.5) * 0.58;
    this.particles.push({
      x: frontX - dirY * side,
      y: frontY + dirX * side,
      vx: -dirX * (0.2 + Math.random() * 0.4) + (Math.random() - 0.5) * 0.7,
      vy: -dirY * (0.2 + Math.random() * 0.4) + (Math.random() - 0.5) * 0.7,
      size: 0.032 + Math.random() * 0.04,
      life: 0.42 + Math.random() * 0.22,
      maxLife: 0.64,
      color: 'rgba(255, 255, 255, ALPHA)',
      kind: 'frost',
    });
  }

  spawnImpactSparks(x, y, impact) {
    this.particles.push({
      x,
      y,
      vx: 0,
      vy: 0,
      size: Math.min(0.95, 0.38 + impact * 0.14),
      life: 0.35,
      maxLife: 0.35,
      color: 'rgba(255, 255, 255, ALPHA)',
      kind: 'ring',
    });

    const count = Math.min(18, Math.round(6 + impact * 3));
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 0.6 + Math.random() * (1.2 + impact * 0.5);
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: 0.04 + Math.random() * 0.035,
        life: 0.28 + Math.random() * 0.2,
        maxLife: 0.48,
        color: 'rgba(238, 246, 255, ALPHA)',
        kind: 'spark',
      });
    }
  }

  updateParticles(dt) {
    if (this.frozen) return;
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.94;
      p.vy *= 0.94;
    }
  }

  resolveAfterShot() {
    this.isSweeping = false;
    this.audio.updateSlide(0, false);
    const activeStone = this.stones.find((s) => s.id === this.activeStoneId);
    const totalDelivered = this.match.stonesThrown.home + this.match.stonesThrown.away;

    // 1. Free Guard Zone protection during first 4 stones
    const violatedId = checkFreeGuardViolation(
      this.beforeShotSnapshot,
      this.stones,
      this.currentTeam,
      totalDelivered
    );
    if (violatedId) {
      this.stones = this.beforeShotSnapshot.map(cloneStone);
      this.showBanner('Free Guard Zone violation — opponent guard restored', 2.8);
      this.prepareNextTurn();
      return;
    }

    // 2. Hogged stone removal (did not clear far hog line)
    if (activeStone && isHogged(activeStone)) {
      activeStone.active = false;
      activeStone.outReason = 'hog';
      this.showBanner(`${TEAMS[this.currentTeam].name} stone hogged — removed`, 2.2);
    }

    this.updateEvaluation();
    this.prepareNextTurn();
  }

  finishEnd() {
    this.updateEvaluation();
    const record = applyEndResult(this.match, this.evaluation);
    this.showCalipers = true;
    this.cameraMode = 'sheet';
    this.renderer.setCameraTarget('sheet');

    if (this.match.end >= this.match.totalEnds) {
      this.phase = 'MATCH_OVER';
      this.audio.playEndChime(true);
    } else {
      this.phase = 'END_SUMMARY';
      this.audio.playEndChime(false);
    }

    if (record.winner) {
      this.announce(`${TEAMS[record.winner].name} scores ${record.points} in End ${record.end}.`);
    } else {
      this.announce(`End ${record.end} is blanked. Hammer stays with ${TEAMS[this.match.hammer].name}.`);
    }
    this.syncHud();
  }

  updateEvaluation() {
    this.evaluation = evaluateHouse(this.stones);
  }

  showBanner(text, seconds = 2.4) {
    this.banner = { text, timer: seconds, maxTimer: seconds };
  }

  announce(text) {
    if (this.ui.statusRegion) {
      this.ui.statusRegion.textContent = text;
    }
  }

  render() {
    this.renderer.render({
      phase: this.phase,
      match: this.match,
      stones: this.stones,
      currentTeam: this.currentTeam,
      activeStoneId: this.activeStoneId,
      aim: this.aim,
      preview: this.preview,
      previewSwept: this.previewSwept,
      brushTrails: this.brushTrails,
      isSweeping: this.isSweeping,
      sweepEnergy: this.sweepEnergy,
      particles: this.particles,
      banner: this.banner,
      evaluation: this.evaluation,
      showCalipers: this.showCalipers,
      time: this.time,
    });
  }

  syncHud() {
    const ui = this.ui;
    const m = this.match;

    if (ui.endReadout) {
      ui.endReadout.textContent = `End ${m.end} / ${m.totalEnds}`;
    }
    if (ui.homeScore) ui.homeScore.textContent = String(m.scores.home);
    if (ui.awayScore) ui.awayScore.textContent = String(m.scores.away);

    // Hammer emblem visibility
    ui.homeHammer?.classList.toggle('hidden', m.hammer !== 'home');
    ui.awayHammer?.classList.toggle('hidden', m.hammer !== 'away');

    // Remaining stone pips for both teams
    this.renderStonePips(ui.homePips, remainingStonesForTeam(m, 'home'), 'home');
    this.renderStonePips(ui.awayPips, remainingStonesForTeam(m, 'away'), 'away');

    // End-by-end scoreboard cells
    if (ui.endCells) {
      ui.endCells.innerHTML = '';
      for (let i = 1; i <= m.totalEnds; i++) {
        const rec = m.endHistory.find((e) => e.end === i);
        const col = document.createElement('div');
        col.className = `sb-end-col${i === m.end && this.phase !== 'MATCH_OVER' ? ' current' : ''}`;
        col.innerHTML = `
          <span class="sb-end-num">${i}</span>
          <span class="sb-end-val">${rec ? rec.away : '–'}</span>
          <span class="sb-end-val">${rec ? rec.home : '–'}</span>
        `;
        ui.endCells.appendChild(col);
      }
    }

    // Active turn indicator
    if (ui.turnText) {
      if (this.phase === 'TITLE') ui.turnText.textContent = 'Ready to throw';
      else if (this.phase === 'END_SUMMARY') ui.turnText.textContent = `End ${m.end} complete`;
      else if (this.phase === 'MATCH_OVER') ui.turnText.textContent = 'Final score';
      else if (this.phase === 'AI_THINK') ui.turnText.textContent = `${TEAMS[this.currentTeam].name} reading ice`;
      else if (this.phase === 'SLIDE') ui.turnText.textContent = this.isSweeping ? 'Sweeping' : `${TEAMS[this.currentTeam].name} sliding`;
      else ui.turnText.textContent = `${TEAMS[this.currentTeam].name} to throw`;
    }

    // Weight gauge & curl controls
    if (ui.weightSlider) ui.weightSlider.value = String(Math.round(this.aim.weight * 100));
    if (ui.weightLabel) ui.weightLabel.textContent = `${getWeightLabel(this.aim.weight)} · ${Math.round(this.aim.weight * 100)}%`;
    ui.btnCurlLeft?.classList.toggle('active', this.aim.curl < 0);
    ui.btnCurlRight?.classList.toggle('active', this.aim.curl > 0);

    // Enable/disable shot bar controls by phase
    const canAim = this.phase === 'AIM' && this.isHumanTurn();
    const canSweep = this.phase === 'SLIDE' && this.isHumanTurn();
    if (ui.btnDeliver) ui.btnDeliver.disabled = !canAim;
    if (ui.btnSweep) {
      ui.btnSweep.disabled = !canSweep;
      ui.btnSweep.classList.toggle('sweeping', canSweep && this.isSweeping);
    }
    if (ui.sweepBarFill) {
      ui.sweepBarFill.style.width = `${Math.round(this.sweepEnergy)}%`;
    }

    if (ui.btnCamera) {
      ui.btnCamera.textContent = this.cameraMode === 'house' ? 'Full Sheet' : 'House View';
    }
    if (ui.btnMute) {
      ui.btnMute.textContent = this.audio.muted ? 'Sound Off' : 'Sound On';
    }

    // Overlays
    ui.titleOverlay?.classList.toggle('hidden', this.phase !== 'TITLE');
    ui.endOverlay?.classList.toggle('hidden', this.phase !== 'END_SUMMARY');
    ui.overOverlay?.classList.toggle('hidden', this.phase !== 'MATCH_OVER');

    if (this.phase === 'END_SUMMARY' && ui.endSummaryTitle && ui.endSummaryDetail) {
      const last = m.endHistory[m.endHistory.length - 1];
      if (last?.winner) {
        ui.endSummaryTitle.textContent = `${TEAMS[last.winner].club} scores ${last.points}`;
        ui.endSummaryDetail.textContent = `Score: Crimson ${m.scores.home} – ${m.scores.away} Amber · ${TEAMS[m.hammer].name} takes hammer for End ${m.end + 1}`;
      } else {
        ui.endSummaryTitle.textContent = `End ${m.end} Blanked`;
        ui.endSummaryDetail.textContent = `No stone in the house · ${TEAMS[m.hammer].name} keeps hammer for End ${m.end + 1}`;
      }
    }

    if (this.phase === 'MATCH_OVER' && ui.overTitle && ui.overDetail) {
      if (m.scores.home > m.scores.away) {
        ui.overTitle.textContent = 'Iron Crimson Wins';
      } else if (m.scores.away > m.scores.home) {
        ui.overTitle.textContent = 'Harvest Amber Wins';
      } else {
        ui.overTitle.textContent = 'Match Drawn';
      }
      ui.overDetail.textContent = `Final score after ${m.totalEnds} ends · Crimson ${m.scores.home} – ${m.scores.away} Amber`;
    }

    // Keep footer toolbar subtle during Title/Match Over
    ui.controlBar?.classList.toggle('dimmed', this.phase === 'TITLE');
  }

  renderStonePips(container, count, team) {
    if (!container) return;
    container.innerHTML = '';
    for (let i = 0; i < RULES.stonesPerTeam; i++) {
      const pip = document.createElement('span');
      pip.className = `stone-pip ${team}${i < count ? ' remaining' : ''}`;
      container.appendChild(pip);
    }
  }
}
