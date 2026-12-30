/**
 * Pebble & Iron — Tactical club skip AI.
 * Evaluates candidate draws, guards, freezes, and takeouts using the real physics
 * simulator, then chooses the shot that maximizes expected end score.
 */

import { AI_LEVELS, PHYSICS, SHEET, speedToWeight, weightToSpeed } from './constants.js';
import {
  allStonesStopped,
  buildDeliveryVelocity,
  cloneStone,
  createStone,
  distanceToButton,
  isInFreeGuardZone,
  isInHouse,
  stepPhysics,
} from './physics.js';
import { checkFreeGuardViolation, evaluateHouse } from './scoring.js';

function simulateCandidate(stones, team, hackY, aimAngle, weight, curl, sweepFull, totalDelivered) {
  const before = stones.map(cloneStone);
  const sim = stones.filter((s) => s.active).map(cloneStone);
  const vel = buildDeliveryVelocity(hackY, aimAngle, weight);
  const thrown = createStone({
    id: '__ai_sim__',
    team,
    x: SHEET.releaseX,
    y: hackY,
    vx: vel.vx,
    vy: vel.vy,
    curl,
  });
  sim.push(thrown);

  for (let i = 0; i < 1200; i++) {
    stepPhysics(sim, PHYSICS.fixedDt, {
      sweeping: sweepFull,
      activeStoneId: '__ai_sim__',
      silent: true,
    });
    if (allStonesStopped(sim)) break;
  }

  // Remove hogged simulation stone
  if (thrown.active && thrown.x < SHEET.farHogX + SHEET.stoneRadius) {
    thrown.active = false;
  }

  const fgzViolation = checkFreeGuardViolation(before, sim, team, totalDelivered);
  if (fgzViolation) return { score: -999, label: 'Invalid FGZ', endX: thrown.x, endY: thrown.y };

  const opponent = team === 'home' ? 'away' : 'home';
  const houseEval = evaluateHouse(sim);
  let score = 0;

  if (houseEval.winner === team) {
    score += 45 + houseEval.points * 28;
  } else if (houseEval.winner === opponent) {
    score -= 38 + houseEval.points * 26;
  }

  // Reward closeness to button & penalize opponent shot stone closeness
  const myInHouse = sim.filter((s) => s.active && s.team === team && isInHouse(s));
  const oppInHouse = sim.filter((s) => s.active && s.team === opponent && isInHouse(s));
  for (const s of myInHouse) {
    const d = distanceToButton(s);
    score += Math.max(0, 18 - d * 7);
    if (s.y * s.y < 0.45 && s.x > SHEET.teeX - 0.1) score += 2;
  }
  for (const s of oppInHouse) {
    const d = distanceToButton(s);
    score -= Math.max(0, 16 - d * 6.5);
  }

  // Reward guards positioned in front of house if we hold shot or early stones
  const myGuards = sim.filter((s) => s.active && s.team === team && isInFreeGuardZone(s));
  if (totalDelivered <= 4 && myGuards.length > 0) {
    score += 12 * Math.min(2, myGuards.length);
  }

  // Reward well-placed front cover shielding our button stones
  if (houseEval.winner === team && houseEval.shotRock) {
    const shielded = myGuards.some(
      (g) => Math.abs(g.y - houseEval.shotRock.y) < 0.65 && g.x < houseEval.shotRock.x
    );
    if (shielded) score += 11;
  }

  // Slightly penalize leaving the thrown stone hogged/wasted
  if (!thrown.active && oppInHouse.length === before.filter((s) => s.active && s.team === opponent && isInHouse(s)).length) {
    score -= 10;
  }

  return { score, endX: thrown.x, endY: thrown.y, thrownActive: thrown.active };
}

/**
 * Generates candidate shots tailored to the current house state and picks the best.
 */
export function chooseAiShot(stones, team, match, levelId = 'competitive') {
  const level = AI_LEVELS[levelId] || AI_LEVELS.competitive;
  const opponent = team === 'home' ? 'away' : 'home';
  const totalDelivered = match.stonesThrown.home + match.stonesThrown.away + 1;
  const candidates = [];

  const drawAngles = [-0.075, -0.055, -0.036, -0.018, 0.0, 0.018, 0.036, 0.055, 0.075];
  const curls = [1, -1];

  // 1. Draws to button / rings (both in-turn and out-turn)
  for (const curl of curls) {
    const hackY = curl === 1 ? -0.35 : 0.35;
    for (const w of [0.39, 0.44, 0.49]) {
      for (const ang of [-0.06, -0.025, 0.025, 0.06]) {
        const aimAngle = ang - curl * 0.042;
        candidates.push({ hackY, aimAngle, weight: w, curl, sweepPlan: w < 0.42, intent: 'Draw' });
      }
    }
  }

  // 2. Strategic center guard on early shots
  if (totalDelivered <= 3) {
    for (const curl of curls) {
      candidates.push({
        hackY: curl * -0.15,
        aimAngle: -curl * 0.032,
        weight: 0.25,
        curl,
        sweepPlan: false,
        intent: 'Guard',
      });
    }
  }

  // 3. Direct takeouts targeting opponent stones inside the house (only after FGZ or in house)
  const targets = stones
    .filter((s) => s.active && s.team === opponent && (isInHouse(s) || totalDelivered > 4))
    .sort((a, b) => distanceToButton(a) - distanceToButton(b))
    .slice(0, 3);

  for (const target of targets) {
    for (const curl of curls) {
      const hackY = Math.max(-SHEET.hackMaxOffset, Math.min(SHEET.hackMaxOffset, target.y * 0.25));
      const dx = target.x - SHEET.releaseX;
      const dy = target.y - hackY;
      const directAngle = Math.atan2(dy, dx);
      // Slight curl compensation at takeout weight
      const weight = 0.78;
      candidates.push({
        hackY,
        aimAngle: directAngle - curl * 0.021,
        weight,
        curl,
        sweepPlan: false,
        intent: 'Takeout',
      });
      candidates.push({
        hackY,
        aimAngle: directAngle - curl * 0.028,
        weight: 0.62,
        curl,
        sweepPlan: false,
        intent: 'Hit & Roll',
      });
    }
  }

  // Also sample a couple of quiet side draws around guards
  for (const a of drawAngles) {
    if (candidates.length >= level.candidates * 2) break;
    candidates.push({
      hackY: 0,
      aimAngle: a,
      weight: 0.43,
      curl: a >= 0 ? -1 : 1,
      sweepPlan: false,
      intent: 'Draw',
    });
  }

  let best = null;
  let bestScore = -Infinity;

  const limit = Math.min(candidates.length, level.candidates);
  const stride = Math.max(1, Math.floor(candidates.length / limit));

  for (let i = 0; i < candidates.length; i += stride) {
    const c = candidates[i];
    const result = simulateCandidate(
      stones,
      team,
      c.hackY,
      c.aimAngle,
      c.weight,
      c.curl,
      c.sweepPlan,
      totalDelivered
    );
    if (result.score > bestScore) {
      bestScore = result.score;
      best = { ...c, simEndX: result.endX, simEndY: result.endY };
    }
  }

  if (!best) {
    best = { hackY: 0, aimAngle: -0.04, weight: 0.45, curl: 1, sweepPlan: false, intent: 'Draw' };
  }

  // Apply difficulty-calibrated execution jitter
  const speed = weightToSpeed(best.weight);
  const jitteredSpeed = speed + (Math.random() * 2 - 1) * level.speedJitter * speed;
  const jitteredAngle = best.aimAngle + (Math.random() * 2 - 1) * level.angleJitter;

  return {
    hackY: best.hackY,
    aimAngle: jitteredAngle,
    weight: speedToWeight(jitteredSpeed),
    curl: best.curl,
    intent: best.intent,
    targetX: best.simEndX ?? SHEET.teeX,
    targetY: best.simEndY ?? 0,
    sweepAccuracy: level.sweepAccuracy,
  };
}
