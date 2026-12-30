/**
 * Pebble & Iron — Curling rules, end scoring, hammer tracking, and Free Guard Zone logic.
 */

import { RULES, SHEET } from './constants.js';
import { distanceToButton, isInFreeGuardZone, isInHouse } from './physics.js';

/**
 * Evaluates which stones are currently scoring in the house.
 * Returns { winner: 'home' | 'away' | null, points: number, countingIds: string[], sorted: Array }.
 */
export function evaluateHouse(stones) {
  const inHouse = stones
    .filter((s) => isInHouse(s))
    .map((stone) => ({
      stone,
      dist: distanceToButton(stone),
    }))
    .sort((a, b) => a.dist - b.dist);

  if (inHouse.length === 0) {
    return {
      winner: null,
      points: 0,
      countingIds: [],
      shotRock: null,
      sorted: [],
    };
  }

  const winner = inHouse[0].stone.team;
  const countingIds = [];
  for (const entry of inHouse) {
    if (entry.stone.team === winner) {
      countingIds.push(entry.stone.id);
    } else {
      break;
    }
  }

  return {
    winner,
    points: countingIds.length,
    countingIds,
    shotRock: inHouse[0].stone,
    sorted: inHouse,
  };
}

/**
 * Checks whether the Free Guard Zone rule is violated after a shot.
 * During the first 4 delivered stones of an end, an opponent stone sitting
 * in the Free Guard Zone before the shot cannot be knocked out of play.
 */
export function checkFreeGuardViolation(beforeSnapshot, afterStones, throwingTeam, totalDeliveredCount) {
  if (totalDeliveredCount > 4) return null;

  const opponent = throwingTeam === 'home' ? 'away' : 'home';
  const protectedIds = beforeSnapshot
    .filter((s) => s.active && s.team === opponent && isInFreeGuardZone(s))
    .map((s) => s.id);

  if (protectedIds.length === 0) return null;

  for (const id of protectedIds) {
    const after = afterStones.find((s) => s.id === id);
    if (!after || !after.active) {
      return id;
    }
  }

  return null;
}

/**
 * Resolves the end result and updates match totals + hammer holder.
 * In curling, the team that scores gives up the hammer in the next end;
 * on a blank end (0–0), the hammer holder retains the hammer.
 */
export function applyEndResult(match, evaluation) {
  const { winner, points } = evaluation;
  const endRecord = {
    end: match.end,
    home: winner === 'home' ? points : 0,
    away: winner === 'away' ? points : 0,
    winner,
    hammerBefore: match.hammer,
  };

  match.endHistory.push(endRecord);

  if (winner === 'home') {
    match.scores.home += points;
    match.hammer = 'away';
  } else if (winner === 'away') {
    match.scores.away += points;
    match.hammer = 'home';
  }
  // Blank end keeps hammer unchanged

  return endRecord;
}

/**
 * Determines which team throws next based on stone count and hammer holder.
 * The non-hammer team always throws first in an end.
 */
export function nextThrowingTeam(hammer, stonesThrownInEnd) {
  const firstTeam = hammer === 'home' ? 'away' : 'home';
  return stonesThrownInEnd % 2 === 0 ? firstTeam : hammer;
}

export function createInitialMatch(totalEnds = RULES.defaultEnds) {
  return {
    end: 1,
    totalEnds,
    hammer: 'home', // Player opens with last-stone advantage
    scores: { home: 0, away: 0 },
    stonesThrown: { home: 0, away: 0 },
    endHistory: [],
  };
}

export function remainingStonesForTeam(match, team) {
  return Math.max(0, RULES.stonesPerTeam - match.stonesThrown[team]);
}

export function isHogged(stone) {
  return stone.active && stone.x < SHEET.farHogX + SHEET.stoneRadius;
}

export function formatDistanceFeet(meters) {
  // Convert visual house radius to classic curling feet display (ring12 = 6 ft radius)
  const feet = (meters / SHEET.ring12) * 6;
  if (feet < 0.08) return 'Pin';
  if (feet < 1) return `${Math.round(feet * 12)}"`;
  return `${feet.toFixed(1)}'`;
}
