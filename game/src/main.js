/**
 * Pebble & Iron — Browser entry point.
 * Bootstraps canvas sizing, controls, game loop, and optional ?shot= scene preview.
 */

import { attachControls } from './controls.js';
import { PebbleAndIronGame } from './game.js';

function collectUiElements() {
  return {
    endReadout: document.getElementById('end-readout'),
    homeScore: document.getElementById('home-score'),
    awayScore: document.getElementById('away-score'),
    homeHammer: document.getElementById('home-hammer'),
    awayHammer: document.getElementById('away-hammer'),
    homePips: document.getElementById('home-pips'),
    awayPips: document.getElementById('away-pips'),
    endCells: document.getElementById('end-cells'),
    turnText: document.getElementById('turn-text'),
    weightSlider: document.getElementById('weight-slider'),
    weightLabel: document.getElementById('weight-label'),
    sweepBarFill: document.getElementById('sweep-bar-fill'),
    btnCurlLeft: document.getElementById('btn-curl-ccw'),
    btnCurlRight: document.getElementById('btn-curl-cw'),
    btnDeliver: document.getElementById('btn-deliver'),
    btnSweep: document.getElementById('btn-sweep'),
    btnCamera: document.getElementById('btn-camera'),
    btnMute: document.getElementById('btn-mute'),
    btnRestart: document.getElementById('btn-restart'),
    btnStart: document.getElementById('btn-start'),
    btnNextEnd: document.getElementById('btn-next-end'),
    btnPlayAgain: document.getElementById('btn-play-again'),
    titleOverlay: document.getElementById('title-overlay'),
    endOverlay: document.getElementById('end-overlay'),
    endSummaryTitle: document.getElementById('end-summary-title'),
    endSummaryDetail: document.getElementById('end-summary-detail'),
    overOverlay: document.getElementById('over-overlay'),
    overTitle: document.getElementById('over-title'),
    overDetail: document.getElementById('over-detail'),
    controlBar: document.getElementById('control-bar'),
    statusRegion: document.getElementById('status'),
    modeButtons: [...document.querySelectorAll('[data-mode]')],
    endsButtons: [...document.querySelectorAll('[data-ends]')],
    aiButtons: [...document.querySelectorAll('[data-level]')],
    aiGroup: document.getElementById('ai-level-group'),
  };
}

function boot() {
  const canvas = document.getElementById('game-canvas');
  const ui = collectUiElements();
  const game = new PebbleAndIronGame(canvas, ui);

  const resize = () => {
    game.renderer.resize(window.innerWidth, window.innerHeight, window.devicePixelRatio || 1);
  };
  resize();
  window.addEventListener('resize', resize);

  attachControls(canvas, game);

  // Expose minimal debug hook for deterministic screenshot verification
  window.__PEBBLE_AND_IRON__ = game;

  const params = new URLSearchParams(window.location.search);
  const shot = params.get('shot');
  if (shot) {
    game.loadShowcaseShot(shot);
  } else {
    game.loadShowcaseShot('start');
  }

  game.start();
}

boot();
