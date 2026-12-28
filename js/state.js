// Game state, biomes, 12-node origami upgrade tree and localStorage persistence
export const STORAGE_KEY = "paper_horizon_v1";

export const BIOMES = [
  {
    id: 0,
    name: "Sunlit Valley",
    startDist: 0,
    dot: "#D96B43",
    skyTop: 0x4E9FD4,
    skyHorizon: 0xD9F0FA,
    fog: 0xD4EAF4,
    terrainA: 0x99B87A,
    terrainB: 0xD8BC83,
    accent: 0xD96B43,
    sunColor: 0xFFF6E4,
    ambient: 0xE4F2FA,
    sunDir: [0.38, 0.58, -0.72],
    sunIntensity: 1.38,
    hemiIntensity: 1.12,
    stars: 0,
  },
  {
    id: 1,
    name: "Wind Canyon",
    startDist: 350,
    dot: "#C9563C",
    skyTop: 0xC96545,
    skyHorizon: 0xF6B56A,
    fog: 0xE89A62,
    terrainA: 0xC96846,
    terrainB: 0xE29E6B,
    accent: 0xE8A838,
    sunColor: 0xFFC078,
    ambient: 0xF6B888,
    sunDir: [0.78, 0.26, -0.56],
    sunIntensity: 1.62,
    hemiIntensity: 0.92,
    stars: 0,
  },
  {
    id: 2,
    name: "Cloud Spires",
    startDist: 800,
    dot: "#2F86A6",
    skyTop: 0x2B8FD4,
    skyHorizon: 0xC8ECFF,
    fog: 0xC5E8FA,
    terrainA: 0xDCE7EE,
    terrainB: 0xA8C8DC,
    accent: 0x2F86A6,
    sunColor: 0xF4FBFF,
    ambient: 0xD2EEFC,
    sunDir: [0.08, 0.82, -0.56],
    sunIntensity: 1.78,
    hemiIntensity: 1.22,
    stars: 0.12,
  },
  {
    id: 3,
    name: "Golden Stratosphere",
    startDist: 1400,
    dot: "#E8A838",
    skyTop: 0x232B52,
    skyHorizon: 0xE89558,
    fog: 0x7E5470,
    terrainA: 0x3D345C,
    terrainB: 0x784C69,
    accent: 0xF2BA49,
    sunColor: 0xFFB15A,
    ambient: 0x8A6288,
    sunDir: [0.62, 0.06, -0.78],
    sunIntensity: 1.28,
    hemiIntensity: 0.7,
    stars: 1,
  },
];

export const PLANE_TIERS = [
  { minUpgrades: 0, name: "White Sheet" },
  { minUpgrades: 3, name: "Terracotta Dart" },
  { minUpgrades: 7, name: "Golden Glider" },
  { minUpgrades: 12, name: "Wind Swallow" },
  { minUpgrades: 18, name: "Royal Horizon" },
];

// 3 branches × 4 tiers = 12 origami nodes (SVG 360x390)
export const UPGRADE_NODES = [
  // Branch 1: Launch & Thrust (left, terracotta)
  {
    id: "launch_power",
    branch: "launch",
    branchLabel: "Launch & Thrust",
    name: "Launch Power",
    desc: "Stronger ramp push for higher initial launch speed.",
    max: 5,
    baseCost: 18,
    costMult: 1.65,
    req: null,
    x: 68,
    y: 332,
    icon: '<path d="M5 19L19 5M19 5H9M19 5V15" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>',
    statText: (lvl) => `${(24 + lvl * 2.8).toFixed(0)} m/s → ${(24 + (lvl + 1) * 2.8).toFixed(0)} m/s`,
    statMax: (lvl) => `${(24 + lvl * 2.8).toFixed(0)} m/s (max)`,
  },
  {
    id: "golden_zone",
    branch: "launch",
    branchLabel: "Launch & Thrust",
    name: "Golden Zone",
    desc: "Widens the golden launch window and increases its speed bonus.",
    max: 4,
    baseCost: 34,
    costMult: 1.75,
    req: "launch_power",
    x: 62,
    y: 238,
    icon: '<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2.1"/><circle cx="12" cy="12" r="3.2" fill="currentColor"/>',
    statText: (lvl) => `+${Math.round(25 + lvl * 6)}% → +${Math.round(25 + (lvl + 1) * 6)}% boost`,
    statMax: (lvl) => `+${Math.round(25 + lvl * 6)}% boost (max)`,
  },
  {
    id: "wind_gust",
    branch: "launch",
    branchLabel: "Launch & Thrust",
    name: "Wind Gust",
    desc: "Unlocks and adds mid-air wind bursts (bottom-right button).",
    max: 4,
    baseCost: 55,
    costMult: 1.85,
    req: "golden_zone",
    x: 72,
    y: 144,
    icon: '<path d="M3 9H15C16.8 9 18 7.6 18 6C18 4.4 16.8 3 15 3M3 14H18.5C20 14 21 15 21 16.5C21 18 20 19 18.5 19M3 11.5H11" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/>',
    statText: (lvl) => `${lvl} → ${lvl + 1} charges / flight`,
    statMax: (lvl) => `${lvl} charges / flight (max)`,
  },
  {
    id: "sonic_fold",
    branch: "launch",
    branchLabel: "Launch & Thrust",
    name: "Sonic Fold",
    desc: "Supercharges Wind Gust thrust and raises top glider airspeed.",
    max: 3,
    baseCost: 110,
    costMult: 1.95,
    req: "wind_gust",
    x: 92,
    y: 52,
    icon: '<path d="M13 2L4 14H11L10 22L20 10H13L13 2Z" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linejoin="round"/>',
    statText: (lvl) => `+${lvl * 15}% → +${(lvl + 1) * 15}% burst power`,
    statMax: (lvl) => `+${lvl * 15}% burst power (max)`,
  },

  // Branch 2: Aerodynamics (center, sky blue)
  {
    id: "glide_drag",
    branch: "aero",
    branchLabel: "Aerodynamics",
    name: "Lighter Paper",
    desc: "Cuts air drag so your glider holds speed and glides farther.",
    max: 5,
    baseCost: 20,
    costMult: 1.68,
    req: null,
    x: 180,
    y: 344,
    icon: '<polygon points="21,4 3,11 10,14 13,20 15.5,15.5 19,17.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
    statText: (lvl) => `-${lvl * 9}% → -${(lvl + 1) * 9}% drag`,
    statMax: (lvl) => `-${lvl * 9}% drag (max)`,
  },
  {
    id: "stall_control",
    branch: "aero",
    branchLabel: "Aerodynamics",
    name: "Wing Stability",
    desc: "Lowers stall threshold when climbing and sharpens sideways dodging.",
    max: 4,
    baseCost: 38,
    costMult: 1.75,
    req: "glide_drag",
    x: 180,
    y: 248,
    icon: '<path d="M2 15L12 7L22 15M6 18L12 13L18 18" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>',
    statText: (lvl) => `Stall below ${(13.5 - lvl * 1.1).toFixed(1)} → ${(13.5 - (lvl + 1) * 1.1).toFixed(1)} m/s`,
    statMax: (lvl) => `Stall below ${(13.5 - lvl * 1.1).toFixed(1)} m/s (max)`,
  },
  {
    id: "thermal_lift",
    branch: "aero",
    branchLabel: "Aerodynamics",
    name: "Thermal Sense",
    desc: "Thermal updrafts lift you higher and feed extra forward speed.",
    max: 4,
    baseCost: 60,
    costMult: 1.85,
    req: "stall_control",
    x: 180,
    y: 152,
    icon: '<path d="M12 20V5M7 10L12 5L17 10M6 17C8 15 10 15 12 17C14 19 16 19 18 17" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>',
    statText: (lvl) => `+${lvl * 22}% → +${(lvl + 1) * 22}% lift`,
    statMax: (lvl) => `+${lvl * 22}% lift (max)`,
  },
  {
    id: "thermal_mastery",
    branch: "aero",
    branchLabel: "Aerodynamics",
    name: "Thermal Mastery",
    desc: "Generates passive glide lift at high speeds and softer stall recovery.",
    max: 3,
    baseCost: 115,
    costMult: 1.95,
    req: "thermal_lift",
    x: 180,
    y: 56,
    icon: '<path d="M4 16C7 10 17 10 20 16M7 11C9 7 15 7 17 11M12 4V7" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/>',
    statText: (lvl) => `+${lvl * 12}% → +${(lvl + 1) * 12}% high-speed lift`,
    statMax: (lvl) => `+${lvl * 12}% high-speed lift (max)`,
  },

  // Branch 3: Path & Rewards (right, gold)
  {
    id: "crystal_value",
    branch: "path",
    branchLabel: "Path & Rewards",
    name: "Crystal Value",
    desc: "Boosts crystal value collected in flight and distance payouts.",
    max: 5,
    baseCost: 22,
    costMult: 1.7,
    req: null,
    x: 292,
    y: 332,
    icon: '<polygon points="12,2 20,10 12,22 4,10" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linejoin="round"/>',
    statText: (lvl) => `×${(1 + lvl * 0.28).toFixed(2)} → ×${(1 + (lvl + 1) * 0.28).toFixed(2)} crystals`,
    statMax: (lvl) => `×${(1 + lvl * 0.28).toFixed(2)} crystals (max)`,
  },
  {
    id: "nearmiss_bonus",
    branch: "path",
    branchLabel: "Path & Rewards",
    name: "Daredevil",
    desc: "Close calls past obstacles and arch gates grant bigger bursts and crystals.",
    max: 4,
    baseCost: 42,
    costMult: 1.78,
    req: "crystal_value",
    x: 298,
    y: 238,
    icon: '<path d="M4 18L12 4L20 18H4Z" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linejoin="round"/>',
    statText: (lvl) => `+${8 + lvl * 5} → +${8 + (lvl + 1) * 5} per Close Call`,
    statMax: (lvl) => `+${8 + lvl * 5} per Close Call (max)`,
  },
  {
    id: "wind_magnet",
    branch: "path",
    branchLabel: "Path & Rewards",
    name: "Wind Magnet",
    desc: "Pulls nearby crystals in and spawns more golden speed rings.",
    max: 4,
    baseCost: 65,
    costMult: 1.88,
    req: "nearmiss_bonus",
    x: 288,
    y: 144,
    icon: '<path d="M6 4V12C6 15.3 8.7 18 12 18C15.3 18 18 15.3 18 12V4M6 8H10M14 8H18" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/>',
    statText: (lvl) => `Range ${(2.4 + lvl * 1.4).toFixed(1)} m → ${(2.4 + (lvl + 1) * 1.4).toFixed(1)} m`,
    statMax: (lvl) => `Range ${(2.4 + lvl * 1.4).toFixed(1)} m (max)`,
  },
  {
    id: "golden_draft",
    branch: "path",
    branchLabel: "Path & Rewards",
    name: "Golden Draft",
    desc: "Golden Draft Gates and speed rings extend combo time and pay extra crystals.",
    max: 3,
    baseCost: 120,
    costMult: 1.95,
    req: "wind_magnet",
    x: 268,
    y: 52,
    icon: '<path d="M6 20V5M18 20V5M6 10H18M6 15H18" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/>',
    statText: (lvl) => `+${lvl * 30}% → +${(lvl + 1) * 30}% gate & combo bonus`,
    statMax: (lvl) => `+${lvl * 30}% gate & combo bonus (max)`,
  },
];

export const PAPER_SKINS = [
  { id: "ivory", name: "Classic Ivory", unlock: 0, wing: 0xFFFDF8, shade: 0xE6DAC3, trim: 0xD96B43, trail: 0xFFFDF8, swatch: "#F4EFE4" },
  { id: "crimson", name: "Crane Crimson", unlock: 200, wing: 0xC4473C, shade: 0x8E2E2A, trim: 0xF6D7A8, trail: 0xF0B2A4, swatch: "#C4473C" },
  { id: "blueprint", name: "Blueprint Cyan", unlock: 450, wing: 0x3E9FCB, shade: 0x1E6E96, trim: 0xE8F7FF, trail: 0xB9E7F6, swatch: "#3E9FCB" },
  { id: "gold", name: "Origami Gold", unlock: 800, wing: 0xE8B84A, shade: 0xC48A22, trim: 0xFFF4D0, trail: 0xFFE08A, swatch: "#E8B84A" },
  { id: "indigo", name: "Starlight Indigo", unlock: 1300, wing: 0x3A3F86, shade: 0x24285C, trim: 0xD7DCFF, trail: 0xC5CBFF, swatch: "#3A3F86" },
];

export function isSkinUnlocked(skin, bestDist) {
  return (bestDist || 0) >= skin.unlock;
}

export function getSkinById(id) {
  return PAPER_SKINS.find((s) => s.id === id) || PAPER_SKINS[0];
}

export function getNextMilestone(bestDist) {
  const dist = Math.max(0, bestDist || 0);
  const items = [];
  for (const b of BIOMES) {
    if (b.startDist > 0) items.push({ kind: "biome", name: b.name, at: b.startDist });
  }
  for (const s of PAPER_SKINS) {
    if (s.unlock > 0) items.push({ kind: "skin", name: s.name, at: s.unlock });
  }
  items.sort((a, b) => a.at - b.at || (a.kind === "skin" ? -1 : 1));
  const next = items.find((i) => dist < i.at);
  if (!next) {
    return { done: true, kind: "done", name: "All horizons folded", at: dist, remain: 0, progress: 1 };
  }
  let from = 0;
  for (const i of items) {
    if (i.at <= dist) from = i.at;
  }
  const span = Math.max(1, next.at - from);
  return {
    done: false,
    kind: next.kind,
    name: next.name,
    at: next.at,
    remain: Math.max(0, Math.ceil(next.at - dist)),
    progress: Math.max(0, Math.min(1, (dist - from) / span)),
  };
}


export function getTodayKey() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function dateKeyToSeed(key) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h || 1337;
}

export function createSeededRng(seed) {
  let a = (seed >>> 0) || 1;
  return function rng() {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getDailyBest(state, key = getTodayKey()) {
  if (!state.dailyBest || typeof state.dailyBest !== "object") return 0;
  return Number(state.dailyBest[key] || 0);
}

export function setDailyBest(state, dist, key = getTodayKey()) {
  if (!state.dailyBest || typeof state.dailyBest !== "object") state.dailyBest = {};
  const prev = Number(state.dailyBest[key] || 0);
  if (dist > prev) {
    state.dailyBest[key] = dist;
    // Keep only recent 14 daily records
    const keys = Object.keys(state.dailyBest).sort();
    while (keys.length > 14) {
      delete state.dailyBest[keys.shift()];
    }
    return true;
  }
  return false;
}

export function createDefaultState() {
  const upgrades = {};
  for (const n of UPGRADE_NODES) upgrades[n.id] = 0;
  return {
    crystals: 20,
    bestDist: 0,
    flights: 0,
    maxBiome: 0,
    muted: false,
    skin: "ivory",
    flightMode: "free",
    dailyBest: {},
    bestFlow: 1,
    archesThreaded: 0,
    swoops: 0,
    haptics: true,
    upgrades,
  };
}

export function loadState() {
  const def = createDefaultState();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return def;
    const parsed = JSON.parse(raw);
    return {
      ...def,
      ...parsed,
      upgrades: { ...def.upgrades, ...(parsed.upgrades || {}) },
      skin: typeof parsed.skin === "string" ? parsed.skin : "ivory",
      flightMode: parsed.flightMode === "daily" ? "daily" : "free",
      dailyBest: parsed.dailyBest && typeof parsed.dailyBest === "object" ? { ...parsed.dailyBest } : {},
      bestFlow: Number(parsed.bestFlow) > 0 ? Number(parsed.bestFlow) : 1,
      archesThreaded: Math.max(0, Number(parsed.archesThreaded) || 0),
      swoops: Math.max(0, Number(parsed.swoops) || 0),
      haptics: parsed.haptics !== false,
    };
  } catch {
    return def;
  }
}

export function saveState(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

export function getNodeCost(node, lvl) {
  if (lvl >= node.max) return Infinity;
  return Math.round(node.baseCost * Math.pow(node.costMult, lvl));
}

export function isNodeUnlocked(node, state) {
  if (!node.req) return true;
  return (state.upgrades[node.req] || 0) >= 1;
}

export function getTotalUpgrades(state) {
  return Object.values(state.upgrades).reduce((a, b) => a + b, 0);
}

export function getPlaneTier(state) {
  const total = getTotalUpgrades(state);
  let tierIdx = 0;
  for (let i = 0; i < PLANE_TIERS.length; i++) {
    if (total >= PLANE_TIERS[i].minUpgrades) tierIdx = i;
  }
  return { index: tierIdx, ...PLANE_TIERS[tierIdx], total };
}

export function canAffordAnyUpgrade(state) {
  return UPGRADE_NODES.some((n) => {
    const lvl = state.upgrades[n.id] || 0;
    return isNodeUnlocked(n, state) && lvl < n.max && state.crystals >= getNodeCost(n, lvl);
  });
}

export function getBiomeForDistance(dist) {
  let b = BIOMES[0];
  for (const item of BIOMES) {
    if (dist >= item.startDist) b = item;
  }
  return b;
}

export function computeFlightParams(state) {
  const u = state.upgrades;
  const sonic = u.sonic_fold || 0;
  const mastery = u.thermal_mastery || 0;
  const draft = u.golden_draft || 0;
  return {
    launchBaseSpeed: 24 + u.launch_power * 2.8,
    goldenWidth: 0.22 + u.golden_zone * 0.045,
    goldenMult: 1.25 + u.golden_zone * 0.06,
    gustCharges: u.wind_gust,
    gustPowerMult: 1 + sonic * 0.15,
    maxSpeed: 54 + sonic * 4,
    dragCoeff: 0.0038 * (1 - u.glide_drag * 0.09),
    stallSpeed: 13.5 - u.stall_control * 1.1,
    lateralAccel: 26 + u.stall_control * 4.5,
    thermalMult: 1 + u.thermal_lift * 0.22,
    highSpeedLift: 1 + mastery * 0.12,
    crystalMult: 1 + u.crystal_value * 0.28,
    nearMissReward: 8 + u.nearmiss_bonus * 5,
    nearMissBoost: 4.5 + u.nearmiss_bonus * 1.1,
    magnetRadius: 2.4 + u.wind_magnet * 1.4,
    ringChance: 0.42 + u.wind_magnet * 0.08,
    draftMult: 1 + draft * 0.3,
    comboDuration: 4.5 + draft * 1.0,
  };
}
