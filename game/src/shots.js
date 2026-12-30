/**
 * Pebble & Iron — Deterministic scene setups for reproducible showcase shots (?shot=...).
 * Every scene drives the real renderer, physics state, stones, brush trails, and scoreboard.
 */

import { SHEET } from './constants.js';
import { createStone } from './physics.js';
import { evaluateHouse } from './scoring.js';

export function buildShotScene(shotName, game) {
  game.particles = [];
  game.brushTrails = [];

  if (shotName === 'start') {
    // Atmospheric title screen with live inviting sheet & stacked stones in house
    game.match = {
      end: 1,
      totalEnds: 4,
      hammer: 'home',
      scores: { home: 0, away: 0 },
      stonesThrown: { home: 0, away: 0 },
      endHistory: [],
    };
    game.stones = [
      createStone({ id: 't1', team: 'away', x: SHEET.houseX - 0.65, y: -0.45, curl: 1 }),
      createStone({ id: 't2', team: 'home', x: SHEET.houseX + 0.12, y: 0.18, curl: -1 }),
      createStone({ id: 't3', team: 'away', x: SHEET.houseX - 1.95, y: 0.72, curl: 1 }),
    ];
    game.brushTrails = [
      {
        swept: true,
        alpha: 0.75,
        points: [
          { x: 10.5, y: -0.62 },
          { x: 13.0, y: -0.5 },
          { x: 16.0, y: -0.32 },
          { x: 19.0, y: -0.1 },
          { x: 21.8, y: 0.1 },
          { x: SHEET.houseX + 0.12, y: 0.18 },
        ],
      },
    ];
    game.phase = 'TITLE';
    game.cameraMode = 'sheet';
    game.renderer.setCameraTarget('sheet');
    game.renderer.snapCamera();
    game.updateEvaluation();
    return true;
  }

  if (shotName === 'play') {
    // Signature active mid-shot: full sheet from above, both teams in house, sweeping brooms & brush trail!
    game.match = {
      end: 3,
      totalEnds: 4,
      hammer: 'home',
      scores: { home: 2, away: 1 },
      stonesThrown: { home: 3, away: 3 },
      endHistory: [
        { end: 1, home: 1, away: 0, winner: 'home', hammerBefore: 'home' },
        { end: 2, home: 0, away: 1, winner: 'away', hammerBefore: 'away' },
      ],
    };
    const slidingStone = createStone({
      id: 'h_live',
      team: 'home',
      x: 15.85,
      y: -0.16,
      vx: 2.85,
      vy: 0.18,
      curl: 1,
    });
    slidingStone.angle = 0.82;
    game.stones = [
      createStone({ id: 'a1', team: 'away', x: SHEET.houseX - 0.18, y: -0.32, curl: 1 }),
      createStone({ id: 'a2', team: 'away', x: SHEET.houseX + 0.86, y: 0.62, curl: -1 }),
      createStone({ id: 'a3', team: 'away', x: 19.65, y: -0.92, curl: 1 }), // Corner guard
      createStone({ id: 'h1', team: 'home', x: SHEET.houseX + 0.56, y: -0.58, curl: -1 }),
      createStone({ id: 'h2', team: 'home', x: SHEET.houseX - 1.12, y: 0.58, curl: 1 }),
      slidingStone,
    ];
    game.activeStoneId = 'h_live';
    game.currentTeam = 'home';
    game.isSweeping = true;
    game.sweepEnergy = 78;
    game.time = 1.4;
    game.frozen = true;

    // Dramatic sweeping brush trail curling from delivery line to running stone
    game.brushTrails = [
      {
        swept: true,
        alpha: 0.96,
        points: [
          { x: 7.4, y: -0.68 },
          { x: 8.6, y: -0.65 },
          { x: 9.8, y: -0.6 },
          { x: 11.0, y: -0.53 },
          { x: 12.2, y: -0.45 },
          { x: 13.4, y: -0.35 },
          { x: 14.6, y: -0.25 },
          { x: 15.85, y: -0.16 },
        ],
      },
      {
        swept: false,
        alpha: 0.55,
        points: [
          { x: 11.5, y: 0.18 },
          { x: 14.5, y: 0.34 },
          { x: 17.5, y: 0.48 },
          { x: 20.5, y: 0.55 },
          { x: SHEET.houseX - 1.12, y: 0.58 },
        ],
      },
    ];

    // Add shimmering frost dust spray kicked up ahead of brooms
    for (let i = 0; i < 24; i++) {
      game.particles.push({
        x: 16.35 + (Math.random() - 0.3) * 0.75,
        y: -0.12 + (Math.random() - 0.5) * 0.65,
        vx: 0,
        vy: 0,
        size: 0.03 + Math.random() * 0.045,
        life: 0.75,
        maxLife: 1.0,
        color: 'rgba(255, 255, 255, ALPHA)',
        kind: 'frost',
      });
    }

    game.phase = 'SLIDE';
    game.cameraMode = 'sheet';
    game.renderer.setCameraTarget('sheet');
    game.renderer.snapCamera();
    game.updateEvaluation();
    game.showBanner('Sweeping — holding the line for shot rock', 6);
    game.banner.timer = 4.2;
    return true;
  }

  if (shotName === 'house') {
    // Dramatic zoomed-in house shot showing tactical aim curve & measurement precision
    game.match = {
      end: 4,
      totalEnds: 4,
      hammer: 'home',
      scores: { home: 3, away: 3 },
      stonesThrown: { home: 3, away: 4 },
      endHistory: [
        { end: 1, home: 1, away: 0, winner: 'home', hammerBefore: 'home' },
        { end: 2, home: 0, away: 2, winner: 'away', hammerBefore: 'away' },
        { end: 3, home: 2, away: 0, winner: 'home', hammerBefore: 'home' },
      ],
    };
    game.stones = [
      createStone({ id: 'a1', team: 'away', x: SHEET.houseX + 0.12, y: 0.18, curl: 1 }),
      createStone({ id: 'a2', team: 'away', x: SHEET.houseX - 0.88, y: -0.46, curl: -1 }),
      createStone({ id: 'a3', team: 'away', x: SHEET.houseX + 1.08, y: -0.88, curl: 1 }),
      createStone({ id: 'h1', team: 'home', x: SHEET.houseX - 0.68, y: 0.82, curl: 1 }),
      createStone({ id: 'h2', team: 'home', x: SHEET.houseX + 0.62, y: 1.08, curl: -1 }),
      createStone({ id: 'g1', team: 'away', x: 19.8, y: -0.22, curl: 1 }),
    ];
    game.brushTrails = [
      {
        swept: true,
        alpha: 0.88,
        points: [
          { x: 18.0, y: -0.58 },
          { x: 19.4, y: -0.34 },
          { x: 20.8, y: -0.12 },
          { x: 22.1, y: 0.05 },
          { x: SHEET.houseX + 0.12, y: 0.18 },
        ],
      },
    ];
    game.currentTeam = 'home';
    game.aim = { hackY: -0.25, angle: 0.055, weight: 0.44, curl: -1 };
    game.phase = 'AIM';
    game.showCalipers = true;
    game.cameraMode = 'house';
    game.renderer.setCameraTarget('house', SHEET.houseX - 2.3);
    game.renderer.snapCamera();
    game.updateEvaluation();
    game.recomputePreview();
    return true;
  }

  if (shotName === 'end') {
    // Final end result showing counting stones measured with brass calipers & club scoreboard
    game.match = {
      end: 4,
      totalEnds: 4,
      hammer: 'away',
      scores: { home: 5, away: 3 },
      stonesThrown: { home: 4, away: 4 },
      endHistory: [
        { end: 1, home: 1, away: 0, winner: 'home', hammerBefore: 'home' },
        { end: 2, home: 0, away: 2, winner: 'away', hammerBefore: 'away' },
        { end: 3, home: 2, away: 0, winner: 'home', hammerBefore: 'home' },
        { end: 4, home: 2, away: 0, winner: 'home', hammerBefore: 'home' },
      ],
    };
    game.stones = [
      createStone({ id: 'h1', team: 'home', x: SHEET.houseX + 0.1, y: -0.18, curl: 1 }),
      createStone({ id: 'h2', team: 'home', x: SHEET.houseX - 0.62, y: 0.36, curl: -1 }),
      createStone({ id: 'a1', team: 'away', x: SHEET.houseX + 1.05, y: 0.64, curl: 1 }),
      createStone({ id: 'a2', team: 'away', x: SHEET.houseX - 1.38, y: -0.92, curl: 1 }),
      createStone({ id: 'h3', team: 'home', x: SHEET.houseX + 1.28, y: -1.12, curl: -1 }),
    ];
    game.brushTrails = [
      {
        swept: true,
        alpha: 0.88,
        points: [
          { x: 10.2, y: -0.82 },
          { x: 13.5, y: -0.68 },
          { x: 17.0, y: -0.48 },
          { x: 20.4, y: -0.26 },
          { x: SHEET.houseX + 0.06, y: -0.12 },
        ],
      },
    ];
    game.phase = 'MATCH_OVER';
    game.showCalipers = true;
    game.cameraMode = 'sheet';
    game.renderer.setCameraTarget('sheet');
    game.renderer.snapCamera();
    game.evaluation = evaluateHouse(game.stones);
    return true;
  }

  return false;
}
