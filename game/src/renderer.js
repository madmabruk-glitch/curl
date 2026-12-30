/**
 * Pebble & Iron — High-craft top-down curling rink renderer.
 * Draws the Nordic hall surround, timber sideboards, pebbled ice sheet,
 * painted house rings, persistent brushed-ice trails, articulated sweeping brooms,
 * multi-layered granite stones, trajectory curl arcs, and distance calipers.
 */

import { PALETTE, SHEET, TEAMS, getWeightLabel } from './constants.js';
import { createGranitePattern, createPebbleTile, createWoodTile, drawSubIceMarkings } from './ice-texture.js';
import { formatDistanceFeet } from './scoring.js';

export class CurlingRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.pebbleTile = createPebbleTile(256, 41);
    this.woodTile = createWoodTile(256, 96, 17);
    this.graniteTile = createGranitePattern(96, 99);
    this.pebblePattern = null;
    this.woodPattern = null;
    this.granitePattern = null;

    this.width = 1280;
    this.height = 720;
    this.dpr = 1;

    // Camera state (smoothly transitions between full-sheet view and house zoom)
    this.zoom = 1;
    this.targetZoom = 1;
    this.focusX = SHEET.length * 0.5;
    this.targetFocusX = SHEET.length * 0.5;
    this.shake = 0;

    // Current projection cache for pointer hit-testing
    this.view = {
      offsetX: 0,
      offsetY: 0,
      pxPerM: 40,
      topPad: 62,
      bottomPad: 64,
    };
  }

  resize(width, height, dpr = 1) {
    this.width = Math.max(320, width);
    this.height = Math.max(240, height);
    this.dpr = Math.min(2, dpr || 1);
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    if (!this.pebblePattern) {
      this.pebblePattern = this.ctx.createPattern(this.pebbleTile, 'repeat');
      this.woodPattern = this.ctx.createPattern(this.woodTile, 'repeat');
      this.granitePattern = this.ctx.createPattern(this.graniteTile, 'repeat');
    }
  }

  setCameraTarget(mode, focusX = null) {
    if (mode === 'house') {
      this.targetZoom = 1.62;
      this.targetFocusX = focusX ?? SHEET.teeX - 1.9;
    } else if (mode === 'follow' && focusX !== null) {
      this.targetZoom = 1.24;
      this.targetFocusX = Math.max(SHEET.length * 0.42, Math.min(SHEET.teeX - 2.6, focusX + 1.8));
    } else {
      this.targetZoom = 1;
      this.targetFocusX = SHEET.length * 0.487;
    }
  }

  snapCamera() {
    this.zoom = this.targetZoom;
    this.focusX = this.targetFocusX;
  }

  triggerShake(amount) {
    this.shake = Math.max(this.shake, Math.min(10, amount));
  }

  updateCamera(dt) {
    const k = 1 - Math.exp(-5.2 * dt);
    this.zoom += (this.targetZoom - this.zoom) * k;
    this.focusX += (this.targetFocusX - this.focusX) * k;
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt * 24);
    }
  }

  computeProjection() {
    const topHud = this.width < 760 ? 58 : 74;
    const bottomHud = this.width < 760 ? 64 : 74;
    const sidePad = this.width < 760 ? 18 : 34;

    const availW = Math.max(200, this.width - sidePad * 2);
    const availH = Math.max(160, this.height - topHud - bottomHud - 32);

    const baseScaleX = availW / (SHEET.backBoardX - SHEET.nearBoardX + 1.1);
    const baseScaleY = availH / (SHEET.width + 0.85);
    const baseScale = Math.min(baseScaleX, baseScaleY * 1.04);

    const pxPerM = baseScale * this.zoom;
    const centerScreenX = this.width * 0.5;
    const centerScreenY = topHud + (this.height - topHud - bottomHud) * 0.5;

    const jitterX = this.shake > 0 ? (Math.random() - 0.5) * this.shake : 0;
    const jitterY = this.shake > 0 ? (Math.random() - 0.5) * this.shake : 0;

    this.view = {
      pxPerM,
      offsetX: centerScreenX - this.focusX * pxPerM + jitterX,
      offsetY: centerScreenY + jitterY,
      topHud,
      bottomHud,
    };
    return this.view;
  }

  worldToScreen(wx, wy) {
    return {
      x: this.view.offsetX + wx * this.view.pxPerM,
      y: this.view.offsetY + wy * this.view.pxPerM,
    };
  }

  screenToWorld(sx, sy) {
    return {
      x: (sx - this.view.offsetX) / this.view.pxPerM,
      y: (sy - this.view.offsetY) / this.view.pxPerM,
    };
  }

  render(state) {
    const ctx = this.ctx;
    this.computeProjection();
    const { pxPerM } = this.view;
    const toX = (wx) => this.view.offsetX + wx * pxPerM;
    const toY = (wy) => this.view.offsetY + wy * pxPerM;

    // 1. Atmospheric Nordic curling hall background
    this.drawHallBackdrop(ctx);

    // 2. Oiled cedar wooden rink surround and brass corner plates
    this.drawWoodFrame(ctx, toX, toY, pxPerM);

    // 3. Ice sheet base, overhead lighting sheen, pebble frost texture
    this.drawIceSurface(ctx, toX, toY, pxPerM);

    // 4. Painted house rings, sheet lines, hog lines, hack, and club labels
    this.drawSheetMarkings(ctx, toX, toY, pxPerM, state);

    // 5. Persistent brushed-ice trails (behind running and settled stones)
    this.drawBrushTrails(ctx, toX, toY, pxPerM, state.brushTrails);

    // 6. Trajectory preview arc & ghost resting target during aiming
    if (state.phase === 'AIM' && state.preview) {
      this.drawTrajectoryPreview(ctx, toX, toY, pxPerM, state);
    }

    // 7. Measurement caliper lines under stones during end summary or house zoom
    const showMeasure = (state.phase === 'END_SUMMARY' || state.phase === 'MATCH_OVER' || state.showCalipers) && state.evaluation?.sorted?.length;
    if (showMeasure) {
      this.drawMeasurementLines(ctx, toX, toY, pxPerM, state.evaluation);
    }

    // 8. Granite stones (sorted softly by y for natural shadows)
    const activeStones = state.stones.filter((s) => s.active).sort((a, b) => a.y - b.y);
    for (const stone of activeStones) {
      const isCounting = state.evaluation?.countingIds?.includes(stone.id);
      const isShotRock = state.evaluation?.shotRock?.id === stone.id;
      this.drawStone(ctx, toX, toY, pxPerM, stone, {
        isCounting: (state.phase === 'END_SUMMARY' || state.phase === 'MATCH_OVER' || state.showCalipers) && isCounting,
        isShotRock: isShotRock && state.evaluation?.points > 0,
        isCurrent: stone.id === state.activeStoneId && state.phase === 'SLIDE',
      });
    }

    // 8b. Measurement distance badges above stones so readouts stay unoccluded
    if (showMeasure) {
      this.drawMeasurementLabels(ctx, toX, toY, pxPerM, state.evaluation);
    }

    // 9. Ghost stone held in hack during aiming
    if (state.phase === 'AIM' && state.currentTeam) {
      this.drawHackStone(ctx, toX, toY, pxPerM, state.currentTeam, state.aim.hackY, state.aim.curl);
    }

    // 10. Animated sweeping brooms + frost spray ahead of active sliding stone
    if (state.activeStoneId && state.isSweeping) {
      const sliding = state.stones.find((s) => s.id === state.activeStoneId && s.active);
      if (sliding && Math.hypot(sliding.vx, sliding.vy) > 0.12) {
        this.drawSweepingBrooms(ctx, toX, toY, pxPerM, sliding, state.time, state.sweepEnergy);
      }
    }

    // 11. Frost sparks & granite collision rings
    this.drawParticles(ctx, toX, toY, pxPerM, state.particles);

    // 12. Subtle on-ice notice (Free Guard Zone, Hogged, Shot Rock call)
    if (state.banner && state.banner.timer > 0) {
      this.drawIceBanner(ctx, state.banner);
    }

    // 13. Unthrown stone racks tucked cleanly outside left boards
    this.drawSideRacks(ctx, toX, toY, pxPerM, state.match);
  }

  drawHallBackdrop(ctx) {
    const grad = ctx.createRadialGradient(
      this.width * 0.54,
      this.height * 0.45,
      this.height * 0.12,
      this.width * 0.5,
      this.height * 0.5,
      this.width * 0.72
    );
    grad.addColorStop(0, '#1f2834');
    grad.addColorStop(0.55, '#141a23');
    grad.addColorStop(1, '#0c1016');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, this.width, this.height);

    // Subtle timber arena plank lines + warm recessed hall lamp strips
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.028)';
    ctx.lineWidth = 1;
    const step = 38;
    for (let y = 0; y < this.height; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(this.width, y);
      ctx.stroke();
    }
    const lampGrad = ctx.createLinearGradient(this.width * 0.14, 0, this.width * 0.86, 0);
    lampGrad.addColorStop(0, 'rgba(212, 176, 98, 0)');
    lampGrad.addColorStop(0.5, 'rgba(212, 176, 98, 0.08)');
    lampGrad.addColorStop(1, 'rgba(212, 176, 98, 0)');
    ctx.fillStyle = lampGrad;
    ctx.fillRect(this.width * 0.14, 82, this.width * 0.72, 2);
    ctx.fillRect(this.width * 0.14, this.height - 82, this.width * 0.72, 2);
    ctx.restore();
  }

  drawWoodFrame(ctx, toX, toY, pxPerM) {
    const x0 = toX(SHEET.nearBoardX);
    const x1 = toX(SHEET.backBoardX);
    const y0 = toY(-SHEET.halfWidth);
    const y1 = toY(SHEET.halfWidth);
    const pad = Math.max(12, 0.34 * pxPerM);

    // Outer ambient shadow on arena floor
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
    ctx.shadowBlur = 32;
    ctx.shadowOffsetY = 12;
    ctx.fillStyle = PALETTE.woodDark;
    this.roundRect(ctx, x0 - pad, y0 - pad, x1 - x0 + pad * 2, y1 - y0 + pad * 2, 10);
    ctx.fill();
    ctx.restore();

    // Oiled cedar rail fill
    ctx.save();
    this.roundRect(ctx, x0 - pad, y0 - pad, x1 - x0 + pad * 2, y1 - y0 + pad * 2, 10);
    ctx.clip();
    ctx.fillStyle = this.woodPattern || PALETTE.woodMid;
    ctx.fillRect(x0 - pad, y0 - pad, x1 - x0 + pad * 2, y1 - y0 + pad * 2);

    // Soft bevel highlight on upper timber rail
    const railGrad = ctx.createLinearGradient(0, y0 - pad, 0, y1 + pad);
    railGrad.addColorStop(0, 'rgba(255, 224, 185, 0.16)');
    railGrad.addColorStop(0.15, 'rgba(0, 0, 0, 0)');
    railGrad.addColorStop(0.85, 'rgba(0, 0, 0, 0)');
    railGrad.addColorStop(1, 'rgba(0, 0, 0, 0.32)');
    ctx.fillStyle = railGrad;
    ctx.fillRect(x0 - pad, y0 - pad, x1 - x0 + pad * 2, y1 - y0 + pad * 2);
    ctx.restore();

    // Fine inner brass inlay trim around ice well
    ctx.save();
    ctx.strokeStyle = 'rgba(201, 161, 82, 0.55)';
    ctx.lineWidth = 1.5;
    this.roundRect(ctx, x0 - 2, y0 - 2, x1 - x0 + 4, y1 - y0 + 4, 3);
    ctx.stroke();

    // Brass corner brackets
    const bSize = Math.max(8, 0.28 * pxPerM);
    ctx.fillStyle = PALETTE.brass;
    const corners = [
      [x0 - pad + 4, y0 - pad + 4],
      [x1 + pad - 4 - bSize, y0 - pad + 4],
      [x0 - pad + 4, y1 + pad - 4 - 4],
      [x1 + pad - 4 - bSize, y1 + pad - 4 - 4],
    ];
    for (const [cx, cy] of corners) {
      ctx.fillRect(cx, cy, bSize, 4);
    }

    // Subtle engraved hall lettering on top rail
    ctx.fillStyle = 'rgba(235, 208, 139, 0.62)';
    ctx.font = `600 ${Math.max(8, Math.min(12, Math.round(pad * 0.42)))}px "Georgia", serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('PEBBLE & IRON  ·  SHEET B', (x0 + x1) * 0.5, y0 - pad * 0.52);
    ctx.restore();
  }

  drawIceSurface(ctx, toX, toY, pxPerM) {
    const x0 = toX(SHEET.nearBoardX);
    const x1 = toX(SHEET.backBoardX);
    const y0 = toY(-SHEET.halfWidth);
    const y1 = toY(SHEET.halfWidth);
    const w = x1 - x0;
    const h = y1 - y0;

    ctx.save();
    ctx.beginPath();
    ctx.rect(x0, y0, w, h);
    ctx.clip();

    // Cool alabaster-glacial ice gradient
    const iceGrad = ctx.createLinearGradient(0, y0, 0, y1);
    iceGrad.addColorStop(0, '#d8e7f1');
    iceGrad.addColorStop(0.22, '#ecf4f8');
    iceGrad.addColorStop(0.5, '#f2f7fa');
    iceGrad.addColorStop(0.78, '#e8f1f7');
    iceGrad.addColorStop(1, '#d2e2ed');
    ctx.fillStyle = iceGrad;
    ctx.fillRect(x0, y0, w, h);

    // Overhead hall light pools (warm rink glow near delivery & crisp bright house)
    const housePool = ctx.createRadialGradient(
      toX(SHEET.houseX),
      toY(0),
      pxPerM * 0.4,
      toX(SHEET.houseX),
      toY(0),
      pxPerM * 5.2
    );
    housePool.addColorStop(0, 'rgba(255, 255, 255, 0.38)');
    housePool.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = housePool;
    ctx.fillRect(x0, y0, w, h);

    const midPool = ctx.createRadialGradient(
      toX(12.2),
      toY(-0.5),
      pxPerM * 0.5,
      toX(12.2),
      toY(-0.5),
      pxPerM * 6.5
    );
    midPool.addColorStop(0, 'rgba(255, 255, 255, 0.22)');
    midPool.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = midPool;
    ctx.fillRect(x0, y0, w, h);

    // Pebbled frost droplet texture
    if (this.pebblePattern) {
      ctx.globalAlpha = 0.82;
      ctx.fillStyle = this.pebblePattern;
      ctx.fillRect(x0, y0, w, h);
      ctx.globalAlpha = 1;
    }

    // Sub-ice club emblem
    drawSubIceMarkings(ctx, toX, toY, pxPerM);

    // Soft recessed edge shadow inside sideboards
    const edgeTop = ctx.createLinearGradient(0, y0, 0, y0 + 18);
    edgeTop.addColorStop(0, 'rgba(28, 46, 68, 0.18)');
    edgeTop.addColorStop(1, 'rgba(28, 46, 68, 0)');
    ctx.fillStyle = edgeTop;
    ctx.fillRect(x0, y0, w, 18);

    const edgeBot = ctx.createLinearGradient(0, y1 - 18, 0, y1);
    edgeBot.addColorStop(0, 'rgba(28, 46, 68, 0)');
    edgeBot.addColorStop(1, 'rgba(28, 46, 68, 0.2)');
    ctx.fillStyle = edgeBot;
    ctx.fillRect(x0, y1 - 18, w, 18);

    ctx.restore();
  }

  drawSheetMarkings(ctx, toX, toY, pxPerM, state) {
    const y0 = toY(-SHEET.halfWidth);
    const y1 = toY(SHEET.halfWidth);
    const houseX = toX(SHEET.houseX);
    const houseY = toY(SHEET.houseY);

    ctx.save();
    // Clip markings neatly to ice sheet
    ctx.beginPath();
    ctx.rect(toX(SHEET.nearBoardX), y0, toX(SHEET.backBoardX) - toX(SHEET.nearBoardX), y1 - y0);
    ctx.clip();

    // Subtle Free Guard Zone tint during first 4 stones of an end
    const totalDelivered = state.match.stonesThrown.home + state.match.stonesThrown.away;
    if (totalDelivered < 4 && state.phase !== 'MATCH_OVER') {
      const fgzX0 = toX(SHEET.farHogX);
      const fgzX1 = toX(SHEET.teeX);
      ctx.fillStyle = 'rgba(31, 79, 142, 0.045)';
      ctx.fillRect(fgzX0, y0, fgzX1 - fgzX0, y1 - y0);

      // Quiet label inside top of Free Guard Zone
      ctx.fillStyle = 'rgba(31, 79, 142, 0.5)';
      ctx.font = `600 ${Math.max(8, Math.round(0.2 * pxPerM))}px "Plus Jakarta Sans", sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText('FREE GUARD ZONE', (fgzX0 + fgzX1) * 0.5 - pxPerM * 1.15, y0 + Math.max(12, 0.34 * pxPerM));
    }

    // Center line
    ctx.strokeStyle = PALETTE.lineMuted;
    ctx.lineWidth = Math.max(1, 0.03 * pxPerM);
    ctx.beginPath();
    ctx.moveTo(toX(SHEET.hackX - 0.5), houseY);
    ctx.lineTo(toX(SHEET.backLineX + 0.5), houseY);
    ctx.stroke();

    // Painted House Rings (12-ft blue, 8-ft white, 4-ft crimson, button white + brass pin)
    const rings = [
      { r: SHEET.ring12, color: PALETTE.ringBlue },
      { r: SHEET.ring8, color: '#f3f8fb' },
      { r: SHEET.ring4, color: PALETTE.ringRed },
      { r: SHEET.button, color: '#f8fbfd' },
    ];
    for (const ring of rings) {
      ctx.fillStyle = ring.color;
      ctx.beginPath();
      ctx.arc(houseX, houseY, ring.r * pxPerM, 0, Math.PI * 2);
      ctx.fill();
    }

    // Faint translucent pebble glaze over painted house so paint reads *under* the ice
    if (this.pebblePattern) {
      ctx.save();
      ctx.globalAlpha = 0.28;
      ctx.beginPath();
      ctx.arc(houseX, houseY, SHEET.ring12 * pxPerM, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = this.pebblePattern;
      ctx.fillRect(
        houseX - SHEET.ring12 * pxPerM,
        houseY - SHEET.ring12 * pxPerM,
        SHEET.ring12 * pxPerM * 2,
        SHEET.ring12 * pxPerM * 2
      );
      ctx.restore();
    }

    // Subtle crisp ring edge outlines & ring yardage marks
    ctx.strokeStyle = 'rgba(20, 40, 66, 0.2)';
    ctx.lineWidth = 1;
    for (const r of [SHEET.ring12, SHEET.ring8, SHEET.ring4]) {
      ctx.beginPath();
      ctx.arc(houseX, houseY, r * pxPerM, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Subtle cross-house center & tee lines over rings
    ctx.strokeStyle = 'rgba(24, 38, 56, 0.42)';
    ctx.lineWidth = Math.max(1, 0.025 * pxPerM);
    ctx.beginPath();
    ctx.moveTo(houseX - SHEET.ring12 * pxPerM * 1.15, houseY);
    ctx.lineTo(houseX + SHEET.ring12 * pxPerM * 1.15, houseY);
    ctx.moveTo(houseX, y0);
    ctx.lineTo(houseX, y1);
    ctx.stroke();

    // Small house dimension markers (12', 8', 4') tucked cleanly on center line
    if (pxPerM >= 26) {
      ctx.font = `600 ${Math.max(8, Math.round(0.18 * pxPerM))}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillStyle = 'rgba(255,255,255,0.82)';
      ctx.fillText("12'", houseX, houseY - SHEET.ring12 * pxPerM + Math.max(11, 0.34 * pxPerM));
      ctx.fillStyle = 'rgba(22,45,74,0.68)';
      ctx.fillText("8'", houseX, houseY - SHEET.ring8 * pxPerM + Math.max(11, 0.34 * pxPerM));
      ctx.fillStyle = 'rgba(255,255,255,0.86)';
      ctx.fillText("4'", houseX, houseY - SHEET.ring4 * pxPerM + Math.max(10, 0.28 * pxPerM));
    }

    // Brass pin dot in center of button
    ctx.fillStyle = PALETTE.brass;
    ctx.beginPath();
    ctx.arc(houseX, houseY, Math.max(2.5, 0.065 * pxPerM), 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(40, 28, 10, 0.5)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Hog lines (thick authentic crimson bars)
    const hogW = Math.max(2.5, 0.11 * pxPerM);
    ctx.fillStyle = 'rgba(185, 49, 54, 0.78)';
    ctx.fillRect(toX(SHEET.nearHogX) - hogW * 0.5, y0, hogW, y1 - y0);
    ctx.fillRect(toX(SHEET.farHogX) - hogW * 0.5, y0, hogW, y1 - y0);

    // Subtle Hog line labels cleanly offset from the vertical crimson line
    ctx.fillStyle = 'rgba(145, 36, 40, 0.78)';
    ctx.font = `700 ${Math.max(9, Math.round(0.2 * pxPerM))}px "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    ctx.fillText('HOG', toX(SHEET.nearHogX) + 8, y1 - 8);
    ctx.fillText('HOG', toX(SHEET.farHogX) + 8, y1 - 8);

    // Back line (blue)
    ctx.fillStyle = 'rgba(31, 79, 142, 0.78)';
    const backW = Math.max(1.8, 0.055 * pxPerM);
    ctx.fillRect(toX(SHEET.backLineX) - backW * 0.5, y0, backW, y1 - y0);
    ctx.fillStyle = 'rgba(31, 79, 142, 0.76)';
    ctx.fillText('BACK', toX(SHEET.backLineX) + 8, y1 - 8);

    // Delivery hack zone (dark rubber footholds with brass backing strip)
    const hx = toX(SHEET.hackX);
    const hy = toY(state.phase === 'AIM' ? state.aim.hackY : 0);
    const hackH = Math.max(10, 0.42 * pxPerM);
    const hackW = Math.max(6, 0.18 * pxPerM);
    ctx.fillStyle = 'rgba(20, 32, 48, 0.25)';
    ctx.fillRect(hx - hackW * 0.8, toY(-SHEET.hackMaxOffset - 0.15), hackW * 0.5, (SHEET.hackMaxOffset * 2 + 0.3) * pxPerM);

    // Twin rubber footholds
    ctx.fillStyle = '#20262e';
    this.roundRect(ctx, hx - hackW * 0.5, hy - hackH * 0.9, hackW, hackH * 0.72, 2);
    ctx.fill();
    this.roundRect(ctx, hx - hackW * 0.5, hy + hackH * 0.18, hackW, hackH * 0.72, 2);
    ctx.fill();
    ctx.fillStyle = PALETTE.brass;
    ctx.fillRect(hx - hackW * 0.5 - 3, hy - hackH * 0.9, 3, hackH * 1.8);

    // Release marker dashes
    ctx.setLineDash([4, 5]);
    ctx.strokeStyle = 'rgba(40, 68, 98, 0.28)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(toX(SHEET.releaseX), toY(-1.4));
    ctx.lineTo(toX(SHEET.releaseX), toY(1.4));
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.restore();
  }

  drawBrushTrails(ctx, toX, toY, pxPerM, trails) {
    if (!trails || trails.length === 0) return;

    ctx.save();
    for (const trail of trails) {
      if (!trail.points || trail.points.length < 2) continue;

      const baseAlpha = Math.max(0.08, Math.min(1, trail.alpha ?? 1));
      const strokeWidth = Math.max(6, SHEET.stoneRadius * 2.15 * pxPerM);

      // Soft outer glossy melted-frost track
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = trail.swept
        ? `rgba(68, 146, 206, ${0.34 * baseAlpha})`
        : `rgba(120, 158, 190, ${0.1 * baseAlpha})`;
      ctx.lineWidth = strokeWidth * (trail.swept ? 1.24 : 0.85);
      ctx.beginPath();
      trail.points.forEach((pt, idx) => {
        const sx = toX(pt.x);
        const sy = toY(pt.y);
        if (idx === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      });
      ctx.stroke();

      // Brisk chevron bristle marks along swept segments (iconic curling visual!)
      if (trail.swept) {
        ctx.strokeStyle = `rgba(255, 255, 255, ${0.86 * baseAlpha})`;
        ctx.lineWidth = Math.max(1.6, 0.058 * pxPerM);
        for (let i = 1; i < trail.points.length; i++) {
          const p0 = trail.points[i - 1];
          const p1 = trail.points[i];
          const dx = p1.x - p0.x;
          const dy = p1.y - p0.y;
          const len = Math.hypot(dx, dy);
          if (len < 0.08) continue;
          const nx = -dy / len;
          const ny = dx / len;
          const steps = Math.max(1, Math.min(4, Math.floor(len / 0.42)));
          for (let s = 1; s <= steps; s++) {
            const t = s / steps;
            const cx = toX(p0.x + dx * t);
            const cy = toY(p0.y + dy * t);
            const sweepSpan = 0.28 * pxPerM;
            const tilt = ((s + i) % 2 === 0 ? 1 : -1) * 0.09 * pxPerM;
            ctx.beginPath();
            ctx.moveTo(cx - nx * sweepSpan + (dx / len) * tilt, cy - ny * sweepSpan + (dy / len) * tilt);
            ctx.lineTo(cx + nx * sweepSpan - (dx / len) * tilt, cy + ny * sweepSpan - (dy / len) * tilt);
            ctx.stroke();
          }
        }
      }
    }
    ctx.restore();
  }

  drawTrajectoryPreview(ctx, toX, toY, pxPerM, state) {
    const { preview, previewSwept, currentTeam, aim } = state;
    const team = TEAMS[currentTeam] || TEAMS.home;

    ctx.save();

    // Subtle swept-reach comparison ghost line (shows how sweeping lengthens & straightens the shot)
    if (previewSwept && previewSwept.points.length > 2) {
      ctx.strokeStyle = 'rgba(42, 118, 178, 0.34)';
      ctx.lineWidth = Math.max(1.4, 0.045 * pxPerM);
      ctx.setLineDash([4, 6]);
      ctx.beginPath();
      previewSwept.points.forEach((pt, idx) => {
        if (idx === 0) ctx.moveTo(toX(pt.x), toY(pt.y));
        else ctx.lineTo(toX(pt.x), toY(pt.y));
      });
      ctx.stroke();

      // Tiny hollow swept-end marker
      ctx.setLineDash([]);
      ctx.strokeStyle = 'rgba(42, 118, 178, 0.45)';
      ctx.beginPath();
      ctx.arc(toX(previewSwept.endX), toY(previewSwept.endY), SHEET.stoneRadius * pxPerM * 0.9, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Primary predicted curl line
    ctx.strokeStyle = currentTeam === 'home' ? 'rgba(195, 48, 52, 0.72)' : 'rgba(196, 134, 18, 0.78)';
    ctx.lineWidth = Math.max(2, 0.065 * pxPerM);
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    preview.points.forEach((pt, idx) => {
      if (idx === 0) ctx.moveTo(toX(pt.x), toY(pt.y));
      else ctx.lineTo(toX(pt.x), toY(pt.y));
    });
    ctx.stroke();
    ctx.setLineDash([]);

    // Resting ghost stone reticle at predicted stop (or hit point)
    const gx = toX(preview.firstHit ? preview.firstHit.x : preview.endX);
    const gy = toY(preview.firstHit ? preview.firstHit.y : preview.endY);
    const r = SHEET.stoneRadius * pxPerM;

    ctx.fillStyle = currentTeam === 'home' ? 'rgba(201, 53, 56, 0.16)' : 'rgba(214, 151, 28, 0.18)';
    ctx.strokeStyle = team.handleFill;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(gx, gy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Crisp weight callout anchored clearly below the reticle so it never covers house stones
    const label = `${getWeightLabel(aim.weight)} · ${Math.round(aim.weight * 100)}%`;
    ctx.font = `600 11px "JetBrains Mono", monospace`;
    const tw = ctx.measureText(label).width;
    const lx = Math.min(this.width - tw - 24, Math.max(12, gx - tw * 0.5));
    const ly = Math.min(this.height - this.view.bottomHud - 34, gy + r + 14);
    ctx.fillStyle = 'rgba(14, 19, 27, 0.92)';
    this.roundRect(ctx, lx - 6, ly, tw + 12, 19, 4);
    ctx.fill();
    ctx.strokeStyle = 'rgba(201, 161, 82, 0.45)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = '#f2f6fa';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, lx, ly + 10);

    ctx.restore();
  }

  drawHackStone(ctx, toX, toY, pxPerM, teamId, hackY, curl) {
    const fakeStone = {
      id: '__hack__',
      team: teamId,
      x: SHEET.releaseX,
      y: hackY,
      angle: 0,
      curl,
      hitFlash: 0,
    };
    this.drawStone(ctx, toX, toY, pxPerM, fakeStone, { isCurrent: true, isGhost: false });

    // Clear curl direction indicator arc around the stone in the hack
    const cx = toX(SHEET.releaseX);
    const cy = toY(hackY);
    const arcR = SHEET.stoneRadius * pxPerM * 1.48;
    ctx.save();
    ctx.strokeStyle = TEAMS[teamId].handleFill;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    if (curl > 0) {
      ctx.arc(cx, cy, arcR, -0.65, 0.65);
    } else {
      ctx.arc(cx, cy, arcR, 0.65, -0.65, true);
    }
    ctx.stroke();

    // Arrowhead showing curl bend direction (+y down for CW / in-turn)
    const tipAngle = curl > 0 ? 0.65 : -0.65;
    const tx = cx + Math.cos(tipAngle) * arcR;
    const ty = cy + Math.sin(tipAngle) * arcR;
    const dir = curl > 0 ? tipAngle + Math.PI * 0.5 : tipAngle - Math.PI * 0.5;
    ctx.fillStyle = TEAMS[teamId].handleFill;
    ctx.beginPath();
    ctx.moveTo(tx + Math.cos(dir) * 5, ty + Math.sin(dir) * 5);
    ctx.lineTo(tx + Math.cos(dir + 2.4) * 5, ty + Math.sin(dir + 2.4) * 5);
    ctx.lineTo(tx + Math.cos(dir - 2.4) * 5, ty + Math.sin(dir - 2.4) * 5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  drawStone(ctx, toX, toY, pxPerM, stone, flags = {}) {
    const team = TEAMS[stone.team] || TEAMS.home;
    const sx = toX(stone.x);
    const sy = toY(stone.y);
    const r = Math.max(7, SHEET.stoneRadius * pxPerM);

    ctx.save();

    // Subtle brass halo under counting stones during end summary / measuring
    if (flags.isCounting) {
      ctx.strokeStyle = PALETTE.brassBright;
      ctx.lineWidth = Math.max(2.5, r * 0.22);
      ctx.beginPath();
      ctx.arc(sx, sy, r + 4, 0, Math.PI * 2);
      ctx.stroke();
    } else if (flags.isShotRock) {
      ctx.strokeStyle = 'rgba(235, 208, 139, 0.72)';
      ctx.lineWidth = 1.8;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.arc(sx, sy, r + 3.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Contact shadow cast slightly down-right from overhead lights
    ctx.fillStyle = 'rgba(12, 22, 34, 0.34)';
    ctx.beginPath();
    ctx.ellipse(sx + r * 0.16, sy + r * 0.2, r * 1.01, r * 0.96, 0, 0, Math.PI * 2);
    ctx.fill();

    // Polished outer granite bevel body
    const bodyGrad = ctx.createRadialGradient(sx - r * 0.32, sy - r * 0.32, r * 0.12, sx, sy, r);
    bodyGrad.addColorStop(0, '#7e8692');
    bodyGrad.addColorStop(0.55, team.graniteInner);
    bodyGrad.addColorStop(0.88, team.graniteOuter);
    bodyGrad.addColorStop(1, '#1d2026');
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.fill();

    // Speckled mineral texture clipped to stone
    if (this.granitePattern) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.clip();
      ctx.translate(sx, sy);
      ctx.rotate(stone.angle || 0);
      ctx.fillStyle = this.granitePattern;
      ctx.fillRect(-r, -r, r * 2, r * 2);
      ctx.restore();
    }

    // Outer strike-band collar (authentic lighter grey granite striking ring)
    ctx.strokeStyle = stone.hitFlash > 0.1 ? '#ffffff' : team.graniteRing;
    ctx.lineWidth = Math.max(1.2, r * 0.14);
    ctx.beginPath();
    ctx.arc(sx, sy, r * 0.87, 0, Math.PI * 2);
    ctx.stroke();

    // Inner painted team ring collar
    ctx.fillStyle = team.handleDark;
    ctx.beginPath();
    ctx.arc(sx, sy, r * 0.62, 0, Math.PI * 2);
    ctx.fill();

    const collarGrad = ctx.createRadialGradient(sx - r * 0.16, sy - r * 0.16, r * 0.05, sx, sy, r * 0.58);
    collarGrad.addColorStop(0, team.handleHighlight);
    collarGrad.addColorStop(0.6, team.handleFill);
    collarGrad.addColorStop(1, team.handleDark);
    ctx.fillStyle = collarGrad;
    ctx.beginPath();
    ctx.arc(sx, sy, r * 0.56, 0, Math.PI * 2);
    ctx.fill();

    // Rotating handle bar oriented with stone angle
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(stone.angle || 0);

    // Handle recess shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    this.roundRect(ctx, -r * 0.16 + 1, -r * 0.44 + 1.5, r * 0.32, r * 0.88, r * 0.14);
    ctx.fill();

    // Sculpted team handle
    ctx.fillStyle = team.handleFill;
    this.roundRect(ctx, -r * 0.14, -r * 0.42, r * 0.28, r * 0.84, r * 0.12);
    ctx.fill();
    ctx.strokeStyle = team.handleHighlight;
    ctx.lineWidth = 1;
    ctx.stroke();

    // Center brass bolt
    ctx.fillStyle = PALETTE.brassBright;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.12, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Top specular glass-like ice highlight
    ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.beginPath();
    ctx.ellipse(sx - r * 0.3, sy - r * 0.32, r * 0.3, r * 0.15, -0.6, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  drawSweepingBrooms(ctx, toX, toY, pxPerM, stone, time, sweepEnergy) {
    const speed = Math.hypot(stone.vx, stone.vy);
    const dirX = stone.vx / speed;
    const dirY = stone.vy / speed;
    const perpX = -dirY;
    const perpY = dirX;

    const frontX = toX(stone.x + dirX * (SHEET.stoneRadius + 0.34));
    const frontY = toY(stone.y + dirY * (SHEET.stoneRadius + 0.34));
    const r = SHEET.stoneRadius * pxPerM;

    const sweepOsc = Math.sin(time * 24) * r * 0.72;
    const energyNorm = Math.max(0, Math.min(1, sweepEnergy / 100));

    ctx.save();
    // Bright gleaming frost-warmth patch immediately ahead of stone
    const patchGrad = ctx.createRadialGradient(frontX, frontY, 2, frontX, frontY, r * 1.4);
    patchGrad.addColorStop(0, `rgba(142, 210, 252, ${0.42 + 0.28 * energyNorm})`);
    patchGrad.addColorStop(1, 'rgba(142, 210, 252, 0)');
    ctx.fillStyle = patchGrad;
    ctx.beginPath();
    ctx.arc(frontX, frontY, r * 1.4, 0, Math.PI * 2);
    ctx.fill();

    // Two articulated club brooms sweeping ahead across the line
    [-1, 1].forEach((side, idx) => {
      const offset = sweepOsc * (idx === 0 ? 1 : -1) + side * r * 0.26;
      const headX = frontX + perpX * offset + dirX * (idx * r * 0.38);
      const headY = frontY + perpY * offset + dirY * (idx * r * 0.38);
      const handleLen = r * 2.5;
      const handleEndX = headX + perpX * side * handleLen - dirX * r * 0.65;
      const handleEndY = headY + perpY * side * handleLen - dirY * r * 0.65;

      // Subtle broom shadow
      ctx.strokeStyle = 'rgba(16, 26, 38, 0.28)';
      ctx.lineWidth = Math.max(3, r * 0.2);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(headX + 2, headY + 4);
      ctx.lineTo(handleEndX + 2, handleEndY + 4);
      ctx.stroke();

      // Broom carbon-ash shaft
      ctx.strokeStyle = idx === 0 ? '#2b313b' : '#714a2c';
      ctx.lineWidth = Math.max(2.6, r * 0.16);
      ctx.beginPath();
      ctx.moveTo(headX, headY);
      ctx.lineTo(handleEndX, handleEndY);
      ctx.stroke();

      // Brass ferrule & colored grip sleeve
      ctx.strokeStyle = PALETTE.brassBright;
      ctx.lineWidth = Math.max(2.8, r * 0.18);
      ctx.beginPath();
      ctx.moveTo(headX, headY);
      ctx.lineTo(headX + (handleEndX - headX) * 0.12, headY + (handleEndY - headY) * 0.12);
      ctx.stroke();

      // Articulated broom head pad
      ctx.save();
      ctx.translate(headX, headY);
      ctx.rotate(Math.atan2(dirY, dirX));
      ctx.fillStyle = '#1b2028';
      this.roundRect(ctx, -r * 0.22, -r * 0.62, r * 0.44, r * 1.24, 3);
      ctx.fill();
      ctx.fillStyle = idx === 0 ? '#e5c15d' : '#c93538';
      this.roundRect(ctx, -r * 0.15, -r * 0.56, r * 0.12, r * 1.12, 2);
      ctx.fill();
      ctx.restore();
    });

    ctx.restore();
  }

  drawMeasurementLines(ctx, toX, toY, pxPerM, evaluation) {
    const hx = toX(SHEET.houseX);
    const hy = toY(SHEET.houseY);
    const topTwo = evaluation.sorted.slice(0, 3);
    const r = SHEET.stoneRadius * pxPerM;

    ctx.save();
    for (let i = 0; i < topTwo.length; i++) {
      const entry = topTwo[i];
      const sx = toX(entry.stone.x);
      const sy = toY(entry.stone.y);
      const isCounting = evaluation.countingIds.includes(entry.stone.id);

      ctx.strokeStyle = isCounting ? 'rgba(235, 208, 139, 0.92)' : 'rgba(28, 42, 58, 0.45)';
      ctx.lineWidth = isCounting ? 2 : 1.2;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(hx, hy);
      ctx.lineTo(sx, sy);
      ctx.stroke();
      ctx.setLineDash([]);

      const dx = sx - hx;
      const dy = sy - hy;
      const dLen = Math.hypot(dx, dy) || 1;
      const ux = dx / dLen;
      const uy = dy / dLen;
      const spreadAngle = Math.atan2(uy, ux) + (i === 1 ? -0.18 : i === 2 ? 0.18 : 0);
      const calloutR = Math.max(Math.hypot(dx, dy) + r + 26, SHEET.ring4 * pxPerM + 26 + i * 20);
      const lx = hx + Math.cos(spreadAngle) * calloutR;
      const ly = hy + Math.sin(spreadAngle) * calloutR;

      ctx.strokeStyle = isCounting ? 'rgba(235, 208, 139, 0.72)' : 'rgba(40, 56, 74, 0.45)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(sx + ux * (r + 3), sy + uy * (r + 3));
      ctx.lineTo(lx, ly);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawMeasurementLabels(ctx, toX, toY, pxPerM, evaluation) {
    const hx = toX(SHEET.houseX);
    const hy = toY(SHEET.houseY);
    const topTwo = evaluation.sorted.slice(0, 3);
    const r = SHEET.stoneRadius * pxPerM;

    ctx.save();
    for (let i = 0; i < topTwo.length; i++) {
      const entry = topTwo[i];
      const sx = toX(entry.stone.x);
      const sy = toY(entry.stone.y);
      const isCounting = evaluation.countingIds.includes(entry.stone.id);

      const dx = sx - hx;
      const dy = sy - hy;
      const dLen = Math.hypot(dx, dy) || 1;
      const ux = dx / dLen;
      const uy = dy / dLen;
      const spreadAngle = Math.atan2(uy, ux) + (i === 1 ? -0.18 : i === 2 ? 0.18 : 0);
      const calloutR = Math.max(Math.hypot(dx, dy) + r + 26, SHEET.ring4 * pxPerM + 26 + i * 20);
      const lx = hx + Math.cos(spreadAngle) * calloutR;
      const ly = hy + Math.sin(spreadAngle) * calloutR;

      const text = `${i + 1}. ${formatDistanceFeet(entry.dist)}`;
      ctx.font = '600 10px "JetBrains Mono", monospace';
      const w = ctx.measureText(text).width + 10;
      ctx.fillStyle = isCounting ? 'rgba(22, 18, 10, 0.94)' : 'rgba(18, 24, 32, 0.88)';
      this.roundRect(ctx, lx - w * 0.5, ly - 8, w, 16, 4);
      ctx.fill();
      ctx.strokeStyle = isCounting ? 'rgba(235, 208, 139, 0.78)' : 'rgba(255, 255, 255, 0.18)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = isCounting ? PALETTE.brassBright : '#d6dee6';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, lx, ly);
    }
    ctx.restore();
  }

  drawParticles(ctx, toX, toY, pxPerM, particles) {
    if (!particles || particles.length === 0) return;
    ctx.save();
    for (const p of particles) {
      const alpha = Math.max(0, p.life / p.maxLife);
      const sx = toX(p.x);
      const sy = toY(p.y);
      if (p.kind === 'ring') {
        ctx.strokeStyle = `rgba(255, 255, 255, ${alpha * 0.8})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(sx, sy, (1 - alpha) * p.size * pxPerM + 4, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.fillStyle = p.color.replace('ALPHA', (alpha * 0.85).toFixed(3));
        ctx.beginPath();
        ctx.arc(sx, sy, Math.max(1.2, p.size * pxPerM * alpha), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  drawSideRacks(ctx, toX, toY, pxPerM, match) {
    const rackX = toX(SHEET.nearBoardX) - Math.max(24, 0.9 * pxPerM);
    if (rackX < 18) return;

    const r = Math.max(5, Math.min(11, 0.16 * pxPerM));
    const homeLeft = Math.max(0, 4 - match.stonesThrown.home);
    const awayLeft = Math.max(0, 4 - match.stonesThrown.away);

    ctx.save();
    for (let i = 0; i < awayLeft; i++) {
      const y = toY(-SHEET.halfWidth + 0.5 + i * 0.48);
      this.drawMiniRackStone(ctx, rackX, y, r, TEAMS.away);
    }
    for (let i = 0; i < homeLeft; i++) {
      const y = toY(SHEET.halfWidth - 0.5 - i * 0.48);
      this.drawMiniRackStone(ctx, rackX, y, r, TEAMS.home);
    }
    ctx.restore();
  }

  drawMiniRackStone(ctx, x, y, r, team) {
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.arc(x + 1, y + 2, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = team.graniteOuter;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = team.handleFill;
    ctx.beginPath();
    ctx.arc(x, y, r * 0.56, 0, Math.PI * 2);
    ctx.fill();
  }

  drawIceBanner(ctx, banner) {
    const alpha = Math.min(1, banner.timer * 1.4, (banner.maxTimer - banner.timer) * 6 + 0.25);
    ctx.save();
    ctx.globalAlpha = Math.max(0, alpha);
    const y = this.view.topHud + 32;
    ctx.font = '600 13px "Plus Jakarta Sans", sans-serif';
    const tw = ctx.measureText(banner.text).width;
    const bx = this.width * 0.5 - tw * 0.5 - 16;

    ctx.fillStyle = 'rgba(14, 19, 27, 0.88)';
    this.roundRect(ctx, bx, y - 16, tw + 32, 32, 6);
    ctx.fill();
    ctx.strokeStyle = 'rgba(201, 161, 82, 0.6)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = '#f4f0e6';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(banner.text, this.width * 0.5, y);
    ctx.restore();
  }

  roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
}
