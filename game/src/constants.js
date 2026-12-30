/**
 * Pebble & Iron — Sheet geometry, physics constants, and club visual tokens.
 * Coordinates use meters in a horizontal layout (hack at left, house at right)
 * so widescreen desktop viewports display the full curling sheet clearly.
 */

export const SHEET = {
  // Playable ice dimensions (meters, tuned for bold widescreen legibility)
  length: 28.8,
  width: 7.4,
  halfWidth: 3.7,

  // Key longitudinal markings along X
  hackX: 1.55,
  releaseX: 3.15,
  nearHogX: 7.4,
  farHogX: 18.2,
  teeX: 23.4,
  backLineX: 26.2,
  backBoardX: 27.6,
  nearBoardX: 0.45,

  // House center and ring radii (meters, real WCF ring proportions: 12 / 8 / 4 / button)
  houseX: 23.4,
  houseY: 0,
  ring12: 2.68,
  ring8: 1.79,
  ring4: 0.92,
  button: 0.28,

  // Stone radius tuned for crisp top-down legibility and satisfying take-outs
  stoneRadius: 0.255,

  // Lateral hack adjustment limits
  hackMaxOffset: 0.95,
};

export const PHYSICS = {
  fixedDt: 1 / 120,
  gravity: 9.81,

  // Pebbled ice friction coefficients
  dragNormal: 0.0255,
  dragSwept: 0.0168,

  // Asymmetric late-breaking curl acceleration factor
  curlBase: 0.088,
  curlSweepFactor: 0.52,

  // Delivery speed mapping (m/s) from normalized weight [0..1]
  minSpeed: 1.9,
  maxSpeed: 6.35,

  // Granite-on-granite collision restitution and velocity floor
  restitution: 0.9,
  tangentialFriction: 0.08,
  stopSpeed: 0.018,

  // Sweeping stamina mechanics (keeps sweeping rhythmic & strategic)
  maxSweepEnergy: 100,
  sweepDrainPerSec: 18,
  sweepRegenPerSec: 28,
  maxBrushPoints: 240,

  // Free Guard Zone protects first 4 stones of each end
  fgzStones: 4,
};

export const RULES = {
  stonesPerTeam: 4, // 4 stones/team per end (8 stones total) keeps matches snappy & tactical
  endOptions: [4, 8],
  defaultEnds: 4,
};

export const TEAMS = {
  home: {
    id: 'home',
    name: 'Crimson',
    shortName: 'CRM',
    club: 'Iron Crimson',
    handleFill: '#c93538',
    handleHighlight: '#f06769',
    handleDark: '#7d1b1d',
    graniteOuter: '#30343c',
    graniteInner: '#565d68',
    graniteRing: '#8c94a0',
    trailColor: 'rgba(201, 53, 56, 0.22)',
  },
  away: {
    id: 'away',
    name: 'Amber',
    shortName: 'AMB',
    club: 'Harvest Amber',
    handleFill: '#d6971c',
    handleHighlight: '#f7c95c',
    handleDark: '#825607',
    graniteOuter: '#35383e',
    graniteInner: '#636870',
    graniteRing: '#a0a5ad',
    trailColor: 'rgba(214, 151, 28, 0.22)',
  },
};

export const PALETTE = {
  hallFloor: '#11161d',
  hallShadow: '#0a0e14',
  woodDark: '#3f2818',
  woodMid: '#644026',
  woodLight: '#8a5b38',
  brass: '#c9a152',
  brassBright: '#ebd08b',
  iceTop: '#e9f2f7',
  iceBottom: '#d7e6f0',
  iceDeep: '#c8dbe8',
  ringBlue: '#1f4f8e',
  ringRed: '#b93136',
  lineBlue: '#2f65a8',
  lineRed: '#bf4548',
  lineMuted: 'rgba(40, 74, 112, 0.32)',
  brushGlow: 'rgba(130, 185, 224, 0.42)',
  brushCore: 'rgba(72, 134, 184, 0.26)',
};

export const WEIGHT_LABELS = [
  { max: 0.22, label: 'Guard' },
  { max: 0.42, label: 'Draw' },
  { max: 0.56, label: 'Tee' },
  { max: 0.72, label: 'Hack' },
  { max: 0.88, label: 'Hit' },
  { max: 1.01, label: 'Peel' },
];

export const AI_LEVELS = {
  club: {
    id: 'club',
    label: 'Club',
    angleJitter: 0.022,
    speedJitter: 0.14,
    sweepAccuracy: 0.45,
    candidates: 16,
  },
  competitive: {
    id: 'competitive',
    label: 'Varsity',
    angleJitter: 0.011,
    speedJitter: 0.075,
    sweepAccuracy: 0.75,
    candidates: 24,
  },
  skip: {
    id: 'skip',
    label: 'Skip',
    angleJitter: 0.0045,
    speedJitter: 0.032,
    sweepAccuracy: 0.94,
    candidates: 32,
  },
};

export function weightToSpeed(weight) {
  const clamped = Math.max(0, Math.min(1, weight));
  return PHYSICS.minSpeed + clamped * (PHYSICS.maxSpeed - PHYSICS.minSpeed);
}

export function speedToWeight(speed) {
  return Math.max(0, Math.min(1, (speed - PHYSICS.minSpeed) / (PHYSICS.maxSpeed - PHYSICS.minSpeed)));
}

export function getWeightLabel(weight) {
  for (const band of WEIGHT_LABELS) {
    if (weight <= band.max) return band.label;
  }
  return 'Peel';
}
