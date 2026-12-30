/**
 * Pebble & Iron — Desktop mouse & keyboard input bindings.
 * Supports intuitive point-to-aim on the sheet, wheel/arrow weight tuning,
 * Q/E curl flip, Space / hold-click sweeping, V camera zoom, and quick shortcuts.
 */

import { SHEET, speedToWeight } from './constants.js';

export function attachControls(canvas, game) {
  let pointerActive = false;

  const getCanvasPoint = (event) => {
    const rect = canvas.getBoundingClientRect();
    return {
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
    };
  };

  const aimFromPointer = (sx, sy) => {
    if (game.phase !== 'AIM' || !game.isHumanTurn()) return;
    const world = game.renderer.screenToWorld(sx, sy);

    // If pointer sits near the delivery hack, allow lateral adjustment
    if (world.x < SHEET.nearHogX) {
      game.setHackOffset(world.y);
      return;
    }

    const dx = Math.max(2.0, world.x - SHEET.releaseX);
    const dy = world.y - game.aim.hackY;
    const angle = Math.max(-0.24, Math.min(0.24, Math.atan2(dy, dx)));
    const dist = Math.hypot(dx, dy);

    // Map cursor distance naturally across Guard → Draw → Tee → Takeout weight
    const targetSpeed = 1.9 + Math.max(0, Math.min(1, (dist - 10) / 16.5)) * 4.45;
    game.setAim(angle, speedToWeight(targetSpeed));
  };

  const onPointerMove = (e) => {
    const pt = getCanvasPoint(e);
    if (game.phase === 'AIM' && game.isHumanTurn()) {
      aimFromPointer(pt.x, pt.y);
    }
  };

  const onPointerDown = (e) => {
    if (e.button !== 0) return;
    game.audio.unlock();
    pointerActive = true;

    if (game.phase === 'SLIDE' && game.isHumanTurn()) {
      game.setSweepHeld(true);
      return;
    }

    if (game.phase === 'AIM' && game.isHumanTurn()) {
      const pt = getCanvasPoint(e);
      const world = game.renderer.screenToWorld(pt.x, pt.y);
      if (world.x >= SHEET.nearHogX) {
        aimFromPointer(pt.x, pt.y);
        game.deliverCurrentStone();
      }
    }
  };

  const onPointerUp = () => {
    pointerActive = false;
    game.setSweepHeld(false);
  };

  const onWheel = (e) => {
    if (game.phase !== 'AIM' || !game.isHumanTurn()) return;
    e.preventDefault();
    const delta = e.deltaY > 0 ? -0.025 : 0.025;
    game.nudgeWeight(delta);
  };

  const onKeyDown = (e) => {
    const code = e.code;
    game.audio.unlock();

    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(code)) {
      e.preventDefault();
    }

    if (code === 'Space') {
      if (game.phase === 'SLIDE' && game.isHumanTurn()) {
        game.setSweepHeld(true);
      } else if (game.phase === 'AIM' && game.isHumanTurn()) {
        game.deliverCurrentStone();
      } else if (game.phase === 'END_SUMMARY') {
        game.advanceEnd();
      } else if (game.phase === 'TITLE') {
        game.startMatch();
      }
      return;
    }

    if (code === 'Enter') {
      if (game.phase === 'TITLE') game.startMatch();
      else if (game.phase === 'AIM' && game.isHumanTurn()) game.deliverCurrentStone();
      else if (game.phase === 'END_SUMMARY') game.advanceEnd();
      else if (game.phase === 'MATCH_OVER') game.startMatch();
      return;
    }

    if (code === 'KeyQ' || code === 'KeyE') {
      if (game.phase === 'AIM' && game.isHumanTurn()) {
        game.setCurl(code === 'KeyQ' ? -1 : 1);
      }
      return;
    }

    if (code === 'KeyV') {
      game.toggleCameraMode();
      return;
    }

    if (code === 'KeyM') {
      game.toggleMute();
      return;
    }

    if (code === 'KeyR' && game.phase !== 'TITLE') {
      game.startMatch();
      return;
    }

    if (game.phase === 'AIM' && game.isHumanTurn()) {
      if (code === 'ArrowUp' || code === 'KeyW') game.nudgeWeight(0.025);
      if (code === 'ArrowDown' || code === 'KeyS') game.nudgeWeight(-0.025);
      if (code === 'ArrowLeft') game.nudgeAim(-0.008);
      if (code === 'ArrowRight') game.nudgeAim(0.008);
      if (code === 'KeyA') game.setHackOffset(game.aim.hackY - 0.1);
      if (code === 'KeyD') game.setHackOffset(game.aim.hackY + 0.1);
    }
  };

  const onKeyUp = (e) => {
    if (e.code === 'Space' && !pointerActive) {
      game.setSweepHeld(false);
    }
  };

  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  return () => {
    canvas.removeEventListener('pointermove', onPointerMove);
    canvas.removeEventListener('pointerdown', onPointerDown);
    window.removeEventListener('pointerup', onPointerUp);
    canvas.removeEventListener('wheel', onWheel);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
  };
}
