/**
 * Pebble & Iron — Fixed-timestep curling ice physics engine.
 * Models pebbled drag, late-breaking asymmetric curl, sweep frost polishing,
 * elastic granite collisions, out-of-play removal, and trajectory prediction.
 */

import { PHYSICS, SHEET, weightToSpeed } from './constants.js';

export function createStone({ id, team, x, y, vx = 0, vy = 0, curl = 1, active = true }) {
  return {
    id,
    team,
    x,
    y,
    vx,
    vy,
    angle: Math.random() * Math.PI * 2,
    spinRate: curl * 2.2,
    curl, // +1 = clockwise (in-turn curls +y / downward), -1 = counter-clockwise (-y / upward)
    active,
    delivered: false,
    sweptDistance: 0,
    outReason: null, // 'hog' | 'back' | 'side' | null
    hitFlash: 0,
  };
}

export function cloneStone(stone) {
  return { ...stone };
}

export function isInHouse(stone) {
  if (!stone.active) return false;
  const dist = Math.hypot(stone.x - SHEET.houseX, stone.y - SHEET.houseY);
  return dist <= SHEET.ring12 + SHEET.stoneRadius;
}

export function distanceToButton(stone) {
  return Math.hypot(stone.x - SHEET.houseX, stone.y - SHEET.houseY);
}

export function isInFreeGuardZone(stone) {
  if (!stone.active) return false;
  const betweenHogAndTee =
    stone.x >= SHEET.farHogX + SHEET.stoneRadius &&
    stone.x <= SHEET.teeX;
  return betweenHogAndTee && !isInHouse(stone);
}

/**
 * Computes delivery vector from hack offset, aim target point, and normalized weight.
 */
export function buildDeliveryVelocity(hackY, aimAngle, weight) {
  const speed = weightToSpeed(weight);
  return {
    vx: Math.cos(aimAngle) * speed,
    vy: Math.sin(aimAngle) * speed,
  };
}

/**
 * Advance all stones by one fixed physics step.
 * Returns collision events for audio, sparks, and camera shake.
 */
export function stepPhysics(stones, dt, options = {}) {
  const { sweeping = false, activeStoneId = null, silent = false } = options;
  const events = [];

  for (const stone of stones) {
    if (!stone.active) continue;
    if (stone.hitFlash > 0) {
      stone.hitFlash = Math.max(0, stone.hitFlash - dt * 4.5);
    }

    const speed = Math.hypot(stone.vx, stone.vy);
    if (speed <= PHYSICS.stopSpeed) {
      stone.vx = 0;
      stone.vy = 0;
      stone.spinRate *= Math.pow(0.05, dt);
      continue;
    }

    const isBeingSwept = sweeping && stone.id === activeStoneId && stone.x >= SHEET.nearHogX;
    const dragMu = isBeingSwept ? PHYSICS.dragSwept : PHYSICS.dragNormal;
    const decel = dragMu * PHYSICS.gravity;

    const dirX = stone.vx / speed;
    const dirY = stone.vy / speed;

    // Asymmetric curling break: stronger lateral bite as the stone decelerates toward the house
    const curlFactor = isBeingSwept ? PHYSICS.curlSweepFactor : 1.0;
    const lateBreak = 0.34 + 1.05 / (1 + speed * 0.65);
    const curlAccel = stone.curl * PHYSICS.curlBase * curlFactor * lateBreak;

    // Perpendicular right-hand vector for clockwise turn (+y on screen)
    const perpX = -dirY;
    const perpY = dirX;

    let nextVx = stone.vx + (-dirX * decel + perpX * curlAccel) * dt;
    let nextVy = stone.vy + (-dirY * decel + perpY * curlAccel) * dt;

    // Prevent drag from reversing velocity
    if (nextVx * dirX + nextVy * dirY <= 0) {
      nextVx = 0;
      nextVy = 0;
    }

    stone.vx = nextVx;
    stone.vy = nextVy;
    stone.x += stone.vx * dt;
    stone.y += stone.vy * dt;

    // Visual granite rotation matching handle curl direction
    const nextSpeed = Math.hypot(stone.vx, stone.vy);
    const rotScale = Math.min(1, nextSpeed / 2.2);
    stone.angle += stone.curl * (1.25 + 1.45 * rotScale) * dt;

    if (isBeingSwept) {
      stone.sweptDistance += nextSpeed * dt;
    }

    // Track sideboard / backline out of bounds
    const maxLat = SHEET.halfWidth - SHEET.stoneRadius;
    if (Math.abs(stone.y) > maxLat) {
      stone.active = false;
      stone.outReason = 'side';
      if (!silent) {
        events.push({ type: 'board', x: stone.x, y: Math.sign(stone.y) * maxLat, speed: nextSpeed });
      }
    } else if (stone.x - SHEET.stoneRadius > SHEET.backLineX) {
      stone.active = false;
      stone.outReason = 'back';
      if (!silent) {
        events.push({ type: 'out', x: SHEET.backLineX, y: stone.y, speed: nextSpeed });
      }
    }
  }

  // Pairwise granite stone collisions with impulse & positional correction
  const minDist = SHEET.stoneRadius * 2;
  for (let i = 0; i < stones.length; i++) {
    const a = stones[i];
    if (!a.active) continue;
    for (let j = i + 1; j < stones.length; j++) {
      const b = stones[j];
      if (!b.active) continue;

      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const distSq = dx * dx + dy * dy;
      if (distSq >= minDist * minDist || distSq === 0) continue;

      const dist = Math.sqrt(distSq);
      const nx = dx / dist;
      const ny = dy / dist;

      // Separate overlap evenly
      const overlap = minDist - dist;
      a.x -= nx * overlap * 0.501;
      a.y -= ny * overlap * 0.501;
      b.x += nx * overlap * 0.501;
      b.y += ny * overlap * 0.501;

      const rvx = b.vx - a.vx;
      const rvy = b.vy - a.vy;
      const velAlongNormal = rvx * nx + rvy * ny;
      if (velAlongNormal > 0) continue;

      const impulse = (-(1 + PHYSICS.restitution) * velAlongNormal) / 2;
      a.vx -= impulse * nx;
      a.vy -= impulse * ny;
      b.vx += impulse * nx;
      b.vy += impulse * ny;

      // Subtle tangential granite rub
      const tx = -ny;
      const ty = nx;
      const vt = rvx * tx + rvy * ty;
      const tImpulse = -vt * PHYSICS.tangentialFriction * 0.5;
      a.vx -= tImpulse * tx;
      a.vy -= tImpulse * ty;
      b.vx += tImpulse * tx;
      b.vy += tImpulse * ty;

      // Slight curl handoff on hard hits
      if (Math.abs(velAlongNormal) > 0.6) {
        const contactAngle = Math.sign(vt || a.curl);
        b.curl = contactAngle || a.curl;
      }

      a.hitFlash = 1;
      b.hitFlash = 1;

      if (!silent && Math.abs(velAlongNormal) > 0.14) {
        events.push({
          type: 'hit',
          x: (a.x + b.x) * 0.5,
          y: (a.y + b.y) * 0.5,
          impact: Math.abs(velAlongNormal),
        });
      }
    }
  }

  return events;
}

export function allStonesStopped(stones) {
  for (const stone of stones) {
    if (!stone.active) continue;
    if (Math.hypot(stone.vx, stone.vy) > PHYSICS.stopSpeed) {
      return false;
    }
  }
  return true;
}

/**
 * Predict a single stone's path forward using the real physics integrator
 * (both unswept base line and swept reach line for visual aiming clarity).
 */
export function predictTrajectory(existingStones, hackY, aimAngle, weight, curl, sweepFull = false) {
  const simStones = existingStones
    .filter((s) => s.active)
    .map(cloneStone);

  const vel = buildDeliveryVelocity(hackY, aimAngle, weight);
  const ghost = createStone({
    id: '__preview__',
    team: 'home',
    x: SHEET.releaseX,
    y: hackY,
    vx: vel.vx,
    vy: vel.vy,
    curl,
  });
  simStones.push(ghost);

  const points = [{ x: ghost.x, y: ghost.y }];
  let firstHit = null;
  const maxSteps = 1200;

  for (let step = 0; step < maxSteps; step++) {
    const evs = stepPhysics(simStones, PHYSICS.fixedDt, {
      sweeping: sweepFull,
      activeStoneId: '__preview__',
      silent: false,
    });

    if (!firstHit) {
      const hit = evs.find((e) => e.type === 'hit');
      if (hit) {
        firstHit = { x: hit.x, y: hit.y };
        // Show short deflected path after contact, then stop preview
      }
    }

    if (step % 5 === 0) {
      points.push({ x: ghost.x, y: ghost.y });
    }

    if (!ghost.active) break;
    if (Math.hypot(ghost.vx, ghost.vy) <= PHYSICS.stopSpeed) break;
    if (firstHit && step > 5 && points.length > 2 && Math.hypot(ghost.x - firstHit.x, ghost.y - firstHit.y) > 2.2) {
      break;
    }
  }

  points.push({ x: ghost.x, y: ghost.y });
  return { points, endX: ghost.x, endY: ghost.y, active: ghost.active, firstHit };
}
