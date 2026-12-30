/**
 * Pebble & Iron — Procedural offscreen textures for pebbled ice and oiled cedar boards.
 * Keeps frame rendering crisp and fast while giving the rink genuine tactile character.
 */

import { PALETTE, SHEET } from './constants.js';

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generates a tileable pebbled ice frost canvas with subtle glacial sheen.
 */
export function createPebbleTile(size = 256, seed = 41) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rng = mulberry32(seed);

  // Subtle base tint (semi-transparent overlay on the painted ice sheet)
  ctx.clearRect(0, 0, size, size);

  // Fine water-droplet pebble texture
  for (let i = 0; i < 1600; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 0.5 + rng() * 1.45;
    const light = rng() > 0.42;
    ctx.fillStyle = light ? 'rgba(255, 255, 255, 0.24)' : 'rgba(130, 168, 198, 0.14)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Faint longitudinal blade/mop lines giving realistic directional ice gloss
  for (let i = 0; i < 48; i++) {
    const y = rng() * size;
    ctx.strokeStyle = rng() > 0.5 ? 'rgba(255,255,255,0.09)' : 'rgba(105,148,184,0.05)';
    ctx.lineWidth = 0.7 + rng() * 1.2;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y + (rng() - 0.5) * 3);
    ctx.stroke();
  }

  return canvas;
}

/**
 * Generates an oiled cedar-pine wood grain pattern for the curling hall sideboards.
 */
export function createWoodTile(width = 256, height = 96, seed = 17) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  const rng = mulberry32(seed);

  const grad = ctx.createLinearGradient(0, 0, 0, height);
  grad.addColorStop(0, '#5a3922');
  grad.addColorStop(0.5, '#6c462b');
  grad.addColorStop(1, '#482d1a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Flowing timber fibers
  for (let i = 0; i < 55; i++) {
    const y = rng() * height;
    ctx.strokeStyle = rng() > 0.45 ? 'rgba(34, 18, 8, 0.22)' : 'rgba(176, 128, 78, 0.12)';
    ctx.lineWidth = 0.8 + rng() * 1.8;
    ctx.beginPath();
    ctx.moveTo(0, y);
    for (let x = 32; x <= width; x += 32) {
      ctx.lineTo(x, y + Math.sin(x * 0.03 + i) * 2.2);
    }
    ctx.stroke();
  }

  return canvas;
}

/**
 * Generates a subtle granite mineral speckle pattern scaled per stone.
 */
export function createGranitePattern(size = 96, seed = 99) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rng = mulberry32(seed);

  ctx.clearRect(0, 0, size, size);
  for (let i = 0; i < 240; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 0.4 + rng() * 1.1;
    const shade = rng();
    if (shade > 0.72) ctx.fillStyle = 'rgba(220, 228, 236, 0.22)';
    else if (shade > 0.35) ctx.fillStyle = 'rgba(30, 34, 42, 0.28)';
    else ctx.fillStyle = 'rgba(145, 152, 165, 0.2)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  return canvas;
}

/**
 * Draws the subtle painted club logo / crest embedded under the ice sheet.
 */
export function drawSubIceMarkings(ctx, toX, toY, pxPerM) {
  // Subtle geometric center crest midway between hog lines
  const midX = toX((SHEET.nearHogX + SHEET.farHogX) * 0.5);
  const midY = toY(0);
  const r = 1.08 * pxPerM;

  ctx.save();
  ctx.globalAlpha = 0.14;
  ctx.strokeStyle = PALETTE.ringBlue;
  ctx.lineWidth = Math.max(1.5, 0.055 * pxPerM);
  ctx.beginPath();
  ctx.arc(midX, midY, r, 0, Math.PI * 2);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(midX, midY, r * 0.78, 0, Math.PI * 2);
  ctx.stroke();

  // Subtle compass tick marks inside crest
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    ctx.beginPath();
    ctx.moveTo(midX + Math.cos(a) * r * 0.45, midY + Math.sin(a) * r * 0.45);
    ctx.lineTo(midX + Math.cos(a) * r * 0.72, midY + Math.sin(a) * r * 0.72);
    ctx.stroke();
  }

  // Subtle club numeral below center crest
  ctx.fillStyle = PALETTE.ringBlue;
  ctx.font = `600 ${Math.max(10, Math.round(0.28 * pxPerM))}px "Georgia", serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('B', midX, midY);
  ctx.restore();
}
