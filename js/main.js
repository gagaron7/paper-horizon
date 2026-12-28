import * as THREE from "./three.module.min.js";
import { SoundEngine } from "./audio.js";
import {
  BIOMES,
  UPGRADE_NODES,
  loadState,
  saveState,
  getNodeCost,
  isNodeUnlocked,
  getPlaneTier,
  canAffordAnyUpgrade,
  getBiomeForDistance,
  computeFlightParams,
  PAPER_SKINS,
  isSkinUnlocked,
  getSkinById,
  getNextMilestone,
  getTodayKey,
  dateKeyToSeed,
  createSeededRng,
  getDailyBest,
  setDailyBest,
} from "./state.js";
import { World3D, getGroundHeight } from "./world.js";

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}

const $ = (id) => document.getElementById(id);

const ui = {
  canvas: $("scene"),
  hudDistWrap: $("hud-dist-wrap"),
  hudDist: $("hud-dist"),
  hudBiome: $("hud-biome"),
  hudBiomeName: $("hud-biome-name"),
  hudBestVal: $("hud-best-val"),
  hudCrystals: $("hud-crystals"),
  btnCrystals: $("btn-crystals"),
  btnMute: $("btn-mute"),
  icSoundOn: $("ic-sound-on"),
  icSoundOff: $("ic-sound-off"),

  flightGauges: $("flight-gauges"),
  gaugeSpeedFill: $("gauge-speed-fill"),
  gaugeSpeedPin: $("gauge-speed-pin"),
  hudSpeed: $("hud-speed"),
  hudAlt: $("hud-alt"),
  pitchArcWrap: $("pitch-arc-wrap"),
  pitchDot: $("pitch-dot"),
  pitchDeg: $("pitch-deg"),
  objectivePill: $("objective-pill"),
  objText: $("obj-text"),
  objProg: $("obj-prog"),
  objReward: $("obj-reward"),
  biomeBanner: $("biome-banner"),
  biomeBannerName: $("biome-banner-name"),
  touchRibbon: $("touch-ribbon"),
  touchLine: $("touch-line"),
  touchAnchor: $("touch-anchor"),
  touchFinger: $("touch-finger"),

  stallBanner: $("stall-banner"),
  gustDir: $("gust-dir"),
  btnHaptics: $("btn-haptics"),
  logBest: $("log-best"),
  logDaily: $("log-daily"),
  logFlow: $("log-flow"),
  logArches: $("log-arches"),
  logSwoops: $("log-swoops"),
  flowPill: $("flow-pill"),
  flowMult: $("flow-mult"),
  flowBarFill: $("flow-bar-fill"),
  comboPill: $("combo-pill"),
  comboText: $("combo-text"),
  toastFeed: $("toast-feed"),

  flightBottom: $("flight-bottom"),
  flightHint: $("flight-hint"),
  btnGust: $("btn-gust"),
  gustCount: $("gust-count"),

  launchArcWrap: $("launch-arc-wrap"),
  launchSweetArc: $("launch-sweet-arc"),
  launchNeedle: $("launch-needle"),
  launchLabel: $("launch-label"),

  screenTitle: $("screen-title"),
  titlePlaneName: $("title-plane-name"),
  titleBiomesCount: $("title-biomes-count"),
  btnModeFree: $("btn-mode-free"),
  btnModeDaily: $("btn-mode-daily"),
  dailyMeta: $("daily-meta"),
  dailyBestVal: $("daily-best-val"),
  btnLaunch: $("btn-launch"),
  btnOpenTree: $("btn-open-tree"),
  treeAffordDot: $("tree-afford-dot"),

  screenSummary: $("screen-summary"),
  sumReason: $("sum-reason"),
  sumNewRecord: $("sum-new-record"),
  sumDistVal: $("sum-dist-val"),
  sumBiomeReached: $("sum-biome-reached"),
  sumEarned: $("sum-earned"),
  sumRings: $("sum-rings"),
  sumNearMiss: $("sum-nearmiss"),
  btnRetry: $("btn-retry"),
  btnSummaryTree: $("btn-summary-tree"),
  sumAffordDot: $("sum-afford-dot"),

  screenTree: $("screen-tree"),
  btnCloseTree: $("btn-close-tree"),
  treeTierLabel: $("tree-tier-label"),
  treeCrystalsVal: $("tree-crystals-val"),
  treeLines: $("tree-lines"),
  treeNodes: $("tree-nodes"),
  detailBranch: $("detail-branch"),
  detailName: $("detail-name"),
  detailLvl: $("detail-lvl"),
  detailDesc: $("detail-desc"),
  detailStat: $("detail-stat"),
  btnBuyNode: $("btn-buy-node"),
  buyCost: $("buy-cost"),
  skinList: $("skin-list"),
  skinCurrentName: $("skin-current-name"),
  sumMilestoneName: $("sum-ms-name"),
  sumMilestoneRemain: $("sum-ms-remain"),
  sumMilestoneFill: $("sum-ms-fill"),
};

const state = loadState();
const sound = new SoundEngine();
sound.setMuted(state.muted);
const world = new World3D(ui.canvas);

// Modes: "title" | "charging" | "flying" | "summary" | "tree"
let mode = "title";
let selectedNodeId = UPGRADE_NODES[0].id;
let params = computeFlightParams(state);

const flight = {
  pos: new THREE.Vector3(0, 13.8, 0),
  speed: 0,
  vy: 0,
  vx: 0,
  pitch: 0.06,
  targetPitch: 0.06,
  roll: 0,
  steerX: 0,
  stalling: false,
  dist: 0,
  crystalsRun: 0,
  ringsHit: 0,
  nearMisses: 0,
  combo: 0,
  comboTimer: 0,
  gustsLeft: 0,
  gustFlash: 0,
  currentBiomeId: 0,
  elapsed: 0,
  shake: 0,
  thermalToastCd: 0,
  recordBroken: false,
  crystalsPicked: 0,
  objIndex: 0,
  objDoneFlash: 0,
  trailBoost: 0,
  prevY: 13.8,
  slipstreamsHit: 0,
  pillowsHit: 0,
  flowLevel: 0,
  flowTimer: 0,
  maxFlow: 1,
  swoopArmTimer: 0,
  swoopCd: 0,
  swoopsHit: 0,
  archesThreaded: 0,
  gustVisual: 0,
  prevPitch: 0.06,
};

const FLIGHT_OBJECTIVES = [
  { label: "Reach 120 m", target: 120, reward: 14, getVal: () => Math.floor(flight.dist) },
  { label: "Collect 6 Crystals", target: 6, reward: 16, getVal: () => flight.crystalsPicked },
  { label: "Thread 2 Rings", target: 2, reward: 22, getVal: () => flight.ringsHit },
  { label: "2 Close Calls", target: 2, reward: 24, getVal: () => flight.nearMisses },
  { label: "Reach 300 m", target: 300, reward: 32, getVal: () => Math.floor(flight.dist) },
  { label: "Collect 14 Crystals", target: 14, reward: 35, getVal: () => flight.crystalsPicked },
  { label: "Reach 600 m", target: 600, reward: 55, getVal: () => Math.floor(flight.dist) },
];

let biomeBannerTimer = null;
function triggerBiomeBanner(name) {
  ui.biomeBannerName.textContent = name;
  ui.biomeBanner.classList.remove("hidden");
  // Restart animation cleanly
  ui.biomeBanner.style.animation = "none";
  void ui.biomeBanner.offsetWidth;
  ui.biomeBanner.style.animation = "";
  clearTimeout(biomeBannerTimer);
  biomeBannerTimer = setTimeout(() => ui.biomeBanner.classList.add("hidden"), 2250);
}

function updateObjectiveHUD(dt) {
  if (flight.objDoneFlash > 0) {
    flight.objDoneFlash -= dt;
    if (flight.objDoneFlash <= 0) {
      ui.objectivePill.classList.remove("done");
    }
  }
  const obj = FLIGHT_OBJECTIVES[flight.objIndex % FLIGHT_OBJECTIVES.length];
  const val = Math.min(obj.target, obj.getVal());
  ui.objText.textContent = obj.label;
  ui.objProg.textContent = `${val}/${obj.target}`;
  ui.objReward.textContent = `+${obj.reward}`;

  if (val >= obj.target) {
    const bonus = Math.round(obj.reward * params.crystalMult);
    flight.crystalsRun += bonus;
    flight.objIndex += 1;
    flight.objDoneFlash = 0.75;
    ui.objectivePill.classList.add("done");
    sound.playRing(6);
    world.spawnBurst(flight.pos, 0xF5BE4F, 12);
    showToast(`Goal Complete! +${bonus}`, true);
  }
}

const launcher = {
  active: false,
  val: 0,
  dir: 1,
  sweetCenter: 0.68,
  sweetHalf: 0.11,
  pointerDownAt: 0,
};

const input = {
  dragging: false,
  pointerId: null,
  lastX: 0,
  lastY: 0,
  keys: new Set(),
};

function showToast(text, gold = false) {
  const el = document.createElement("div");
  el.className = "toast-item" + (gold ? " gold" : "");
  el.textContent = text;
  ui.toastFeed.appendChild(el);
  while (ui.toastFeed.children.length > 3) {
    ui.toastFeed.removeChild(ui.toastFeed.firstChild);
  }
  setTimeout(() => {
    if (el.parentNode) el.parentNode.removeChild(el);
  }, 1300);
}


const FLOW_WINDOW = 4.5;
function getFlowMultiplier() {
  return 1 + flight.flowLevel * 0.5;
}

let flowPopTimer = null;
function bumpFlow(playChime = true) {
  flight.flowLevel = Math.min(4, flight.flowLevel + 1);
  flight.flowTimer = FLOW_WINDOW;
  const mult = getFlowMultiplier();
  flight.maxFlow = Math.max(flight.maxFlow, mult);
  ui.flowMult.textContent = `×${mult.toFixed(1)}`;
  ui.flowBarFill.style.width = "100%";
  ui.flowPill.classList.remove("hidden");
  ui.flowPill.classList.add("pop");
  clearTimeout(flowPopTimer);
  flowPopTimer = setTimeout(() => ui.flowPill.classList.remove("pop"), 180);
  if (playChime) sound.playFlowChime(flight.flowLevel);
  return mult;
}


function pulseHaptic(ms = 10) {
  if (!state.haptics) return;
  try { navigator.vibrate?.(ms); } catch { /* unsupported */ }
}

function renderFlightLog() {
  if (!ui.logBest) return;
  ui.logBest.textContent = `${Math.floor(state.bestDist || 0)} m`;
  ui.logDaily.textContent = `${Math.floor(getDailyBest(state))} m`;
  ui.logFlow.textContent = `×${Number(state.bestFlow || 1).toFixed(1)}`;
  ui.logArches.textContent = String(Math.floor(state.archesThreaded || 0));
  ui.logSwoops.textContent = String(Math.floor(state.swoops || 0));
  if (ui.btnHaptics) {
    const on = state.haptics !== false;
    ui.btnHaptics.textContent = on ? "Haptics On" : "Haptics Off";
    ui.btnHaptics.classList.toggle("off", !on);
    ui.btnHaptics.setAttribute("aria-pressed", String(on));
  }
}

function syncHeaderAndTitle() {
  const tier = getPlaneTier(state);
  const skin = getSkinById(state.skin);
  if (!isSkinUnlocked(skin, state.bestDist)) state.skin = "ivory";
  world.setPlaneTier(tier.index, getSkinById(state.skin));
  params = computeFlightParams(state);

  ui.hudCrystals.textContent = Math.floor(state.crystals);
  if (ui.treeCrystalsVal) ui.treeCrystalsVal.textContent = Math.floor(state.crystals);
  const isDaily = state.flightMode === "daily";
  const dailyBest = getDailyBest(state);
  ui.hudBestVal.textContent = `${Math.floor(isDaily ? dailyBest : state.bestDist)} m`;
  if (ui.btnModeFree && ui.btnModeDaily) {
    ui.btnModeFree.classList.toggle("active", !isDaily);
    ui.btnModeFree.setAttribute("aria-selected", String(!isDaily));
    ui.btnModeDaily.classList.toggle("active", isDaily);
    ui.btnModeDaily.setAttribute("aria-selected", String(isDaily));
  }
  if (ui.dailyMeta && ui.dailyBestVal) {
    ui.dailyMeta.classList.toggle("hidden", !isDaily);
    ui.dailyBestVal.textContent = `${Math.floor(dailyBest)} m`;
  }
  ui.titlePlaneName.textContent = tier.name;
  ui.treeTierLabel.textContent = tier.name;
  ui.titleBiomesCount.textContent = `${Math.min(BIOMES.length, state.maxBiome + 1)} / ${BIOMES.length}`;

  const afford = canAffordAnyUpgrade(state);
  ui.treeAffordDot.classList.toggle("hidden", !afford);
  ui.sumAffordDot.classList.toggle("hidden", !afford);

  ui.icSoundOn.classList.toggle("hidden", state.muted);
  ui.icSoundOff.classList.toggle("hidden", !state.muted);
  renderFlightLog();
}

function setBiomeUI(biome) {
  ui.hudBiomeName.textContent = biome.name;
  const dot = ui.hudBiome.querySelector(".biome-dot");
  if (dot) dot.style.background = biome.dot;
}

function resetPlaneOnRamp() {
  const isDaily = state.flightMode === "daily";
  world.setRng(isDaily ? createSeededRng(dateKeyToSeed(getTodayKey())) : Math.random);
  world.clearDynamicWorld();
  flight.pos.set(0, 13.7, 2);
  flight.speed = 0;
  flight.vy = 0;
  flight.vx = 0;
  flight.pitch = 0.08;
  flight.targetPitch = 0.08;
  flight.roll = 0;
  flight.steerX = 0;
  flight.stalling = false;
  flight.dist = 0;
  flight.crystalsRun = 0;
  flight.ringsHit = 0;
  flight.nearMisses = 0;
  flight.combo = 0;
  flight.comboTimer = 0;
  flight.gustsLeft = params.gustCharges;
  flight.gustFlash = 0;
  flight.currentBiomeId = 0;
  flight.elapsed = 0;
  flight.shake = 0;
  flight.thermalToastCd = 0;
  flight.recordBroken = false;
  flight.crystalsPicked = 0;
  flight.objIndex = state.flights % 3;
  flight.objDoneFlash = 0;
  flight.trailBoost = 0;
  flight.prevY = flight.pos.y;
  flight.slipstreamsHit = 0;
  flight.pillowsHit = 0;
  flight.flowLevel = 0;
  flight.flowTimer = 0;
  flight.maxFlow = 1;
  flight.swoopArmTimer = 0;
  flight.swoopCd = 0;
  flight.swoopsHit = 0;
  flight.archesThreaded = 0;
  ui.objectivePill.classList.remove("done");
  ui.flowPill.classList.add("hidden");

  const activeBest = isDaily ? getDailyBest(state) : state.bestDist;
  world.setRecordBanner(activeBest);
  world.planeGroup.position.copy(flight.pos);
  world.planeGroup.rotation.set(flight.pitch, 0, 0);
  world.resetTrails(flight.pos);
  world.ensureSpawnedAhead(flight.pos.z, params.ringChance);
  setBiomeUI(BIOMES[0]);
}

function setMode(nextMode) {
  mode = nextMode;
  ui.screenTitle.classList.toggle("hidden", mode !== "title");
  ui.screenSummary.classList.toggle("hidden", mode !== "summary");
  ui.screenTree.classList.toggle("hidden", mode !== "tree");
  document.getElementById("hud-top").classList.toggle("hidden", mode === "tree");
  ui.launchArcWrap.classList.toggle("hidden", mode !== "charging");

  const inAir = mode === "flying";
  ui.hudDistWrap.classList.toggle("hidden", !inAir);
  ui.flightGauges.classList.toggle("hidden", !inAir);
  ui.pitchArcWrap.classList.toggle("hidden", !inAir);
  ui.objectivePill.classList.toggle("hidden", !inAir);
  if (!inAir) {
    ui.touchRibbon.classList.add("hidden");
    ui.biomeBanner.classList.add("hidden");
  }
  ui.flightBottom.classList.toggle("hidden", !inAir);
  if (!inAir) {
    ui.stallBanner.classList.add("hidden");
    ui.comboPill.classList.add("hidden");
    ui.flowPill.classList.add("hidden");
    if (ui.gustDir) ui.gustDir.classList.add("hidden");
    sound.updateWind(0, false);
  }
}

// === Launch timing arc ===
function updateLaunchArcVisual() {
  const toXY = (t) => {
    const a = Math.PI * (1 - t);
    return [110 + Math.cos(a) * 86, 112 - Math.sin(a) * 86];
  };
  const s0 = Math.max(0.05, launcher.sweetCenter - launcher.sweetHalf);
  const s1 = Math.min(0.95, launcher.sweetCenter + launcher.sweetHalf);
  const [x0, y0] = toXY(s0);
  const [x1, y1] = toXY(s1);
  ui.launchSweetArc.setAttribute("d", `M ${x0.toFixed(1)} ${y0.toFixed(1)} A 86 86 0 0 1 ${x1.toFixed(1)} ${y1.toFixed(1)}`);

  const [nx, ny] = toXY(launcher.val);
  ui.launchNeedle.setAttribute("cx", nx.toFixed(1));
  ui.launchNeedle.setAttribute("cy", ny.toFixed(1));
  const inSweet = Math.abs(launcher.val - launcher.sweetCenter) <= launcher.sweetHalf;
  ui.launchNeedle.setAttribute("fill", inSweet ? "#E8A838" : "#D96B43");
  ui.launchLabel.textContent = inSweet ? "Golden stream — release!" : "Release in gold zone";
}

function beginCharging() {
  if (mode !== "title" && mode !== "summary") return;
  sound.ensure();
  resetPlaneOnRamp();
  launcher.active = true;
  launcher.val = 0.08;
  launcher.dir = 1;
  launcher.sweetHalf = params.goldenWidth * 0.5;
  launcher.pointerDownAt = performance.now();
  updateLaunchArcVisual();
  setMode("charging");
}

function executeLaunch() {
  if (mode !== "charging") return;
  launcher.active = false;
  const distFromSweet = Math.abs(launcher.val - launcher.sweetCenter);
  const inGolden = distFromSweet <= launcher.sweetHalf;
  const quality = inGolden
    ? params.goldenMult
    : 0.82 + 0.3 * (1 - Math.min(1, distFromSweet / 0.65));

  flight.speed = params.launchBaseSpeed * quality;
  flight.pitch = 0.14;
  flight.targetPitch = 0.04;
  flight.vy = Math.sin(flight.pitch) * flight.speed + 2.2;
  flight.gustsLeft = params.gustCharges;

  ui.btnGust.classList.toggle("hidden", params.gustCharges <= 0);
  ui.btnGust.classList.toggle("empty", flight.gustsLeft <= 0);
  ui.gustCount.textContent = flight.gustsLeft;
  ui.flightHint.classList.remove("faded");

  sound.playLaunch(inGolden);
  if (inGolden) {
    showToast("Golden Launch!", true);
    world.spawnBurst(flight.pos, 0xF5BE4F, 16);
  } else {
    showToast("Airborne!", false);
  }
  setMode("flying");
}

function triggerGust() {
  if (mode !== "flying" || flight.gustsLeft <= 0) return;
  flight.gustsLeft -= 1;
  flight.speed = Math.min(params.maxSpeed, flight.speed + 11.5 * params.gustPowerMult);
  flight.vy = Math.max(flight.vy + 5.2 * params.gustPowerMult, 6.2);
  flight.stalling = false;
  flight.gustFlash = 0.35;
  flight.gustVisual = 0.95;
  ui.gustCount.textContent = flight.gustsLeft;
  ui.btnGust.classList.toggle("empty", flight.gustsLeft <= 0);
  sound.playGust();
  world.spawnBurst(flight.pos, 0x7AD7F0, 14);
  showToast("Wind Gust!", true);
}

function finishFlight(reasonText, crashed) {
  if (mode !== "flying") return;
  sound.playLand(crashed);
  sound.updateWind(0, false);
  if (crashed) {
    world.spawnBurst(flight.pos, 0xD96B43, 18);
  }
  world.spawnLandingPuff(flight.pos);

  const distInt = Math.max(1, Math.floor(flight.dist));
  const distReward = Math.round(distInt * 0.095 * params.crystalMult);
  const totalEarned = Math.max(4, Math.round(flight.crystalsRun + distReward));
  const isDaily = state.flightMode === "daily";
  const isNewRecord = distInt > state.bestDist;
  const isNewDaily = isDaily ? setDailyBest(state, distInt) : false;

  state.crystals += totalEarned;
  state.flights += 1;
  if (isNewRecord) state.bestDist = distInt;
  if (flight.currentBiomeId > state.maxBiome) state.maxBiome = flight.currentBiomeId;
  state.bestFlow = Math.max(Number(state.bestFlow) || 1, flight.maxFlow || 1);
  state.archesThreaded = (Number(state.archesThreaded) || 0) + (flight.archesThreaded || 0);
  state.swoops = (Number(state.swoops) || 0) + (flight.swoopsHit || 0);
  saveState(state);
  syncHeaderAndTitle();

  ui.sumReason.textContent = isDaily ? `Daily Wind · ${reasonText}` : reasonText;
  const showRec = isDaily ? isNewDaily : isNewRecord;
  ui.sumNewRecord.textContent = isDaily ? "DAILY RECORD" : "NEW RECORD";
  ui.sumNewRecord.classList.toggle("hidden", !showRec);
  ui.sumDistVal.textContent = distInt;
  ui.sumBiomeReached.textContent = BIOMES[flight.currentBiomeId].name;
  ui.sumEarned.textContent = `+${totalEarned}`;
  ui.sumRings.textContent = flight.ringsHit;
  ui.sumNearMiss.textContent = flight.nearMisses;
  renderMilestone();

  setMode("summary");
}

function renderMilestone() {
  const ms = getNextMilestone(state.bestDist);
  if (ms.done) {
    ui.sumMilestoneName.textContent = ms.name;
    ui.sumMilestoneRemain.textContent = "Done";
    ui.sumMilestoneFill.style.width = "100%";
    return;
  }
  ui.sumMilestoneName.textContent = ms.name;
  ui.sumMilestoneRemain.textContent = `${ms.remain} m`;
  ui.sumMilestoneFill.style.width = `${Math.round(ms.progress * 100)}%`;
}

function renderSkins() {
  if (!ui.skinList) return;
  const current = getSkinById(state.skin);
  ui.skinCurrentName.textContent = current.name;
  ui.skinList.innerHTML = "";
  for (const skin of PAPER_SKINS) {
    const unlocked = isSkinUnlocked(skin, state.bestDist);
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = ["skin-chip", skin.id === state.skin ? "selected" : "", unlocked ? "" : "locked"].filter(Boolean).join(" ");
    btn.dataset.skinId = skin.id;
    btn.setAttribute("aria-label", unlocked ? skin.name : `${skin.name}, unlocks at ${skin.unlock} m`);
    btn.innerHTML = `<span class="skin-swatch" style="background:${skin.swatch}"></span><span class="skin-meta">${unlocked ? skin.name.replace(" ", "<br>") : skin.unlock + " m"}</span>`;
    btn.addEventListener("click", () => {
      if (!unlocked) return;
      state.skin = skin.id;
      saveState(state);
      sound.playFold();
      syncHeaderAndTitle();
      renderSkins();
    });
    ui.skinList.appendChild(btn);
  }
}

// === Origami Skill Tree ===
function renderTree() {
  const lines = [];
  const rootHub = { x: 180, y: 378 };
  for (const node of UPGRADE_NODES) {
    const unlocked = isNodeUnlocked(node, state);
    const lvl = state.upgrades[node.id] || 0;
    const stroke =
      lvl > 0
        ? node.branch === "launch"
          ? "#D96B43"
          : node.branch === "aero"
          ? "#2F86A6"
          : "#E8A838"
        : unlocked
        ? "rgba(30,38,56,0.28)"
        : "rgba(30,38,56,0.12)";

    if (node.req) {
      const parent = UPGRADE_NODES.find((n) => n.id === node.req);
      lines.push(
        `<line x1="${parent.x}" y1="${parent.y}" x2="${node.x}" y2="${node.y}" stroke="${stroke}" stroke-width="${lvl > 0 ? 3.5 : 2}" stroke-dasharray="${unlocked ? "" : "5 5"}" stroke-linecap="round"/>`
      );
    } else {
      lines.push(
        `<line x1="${rootHub.x}" y1="${rootHub.y}" x2="${node.x}" y2="${node.y}" stroke="${stroke}" stroke-width="2.2" stroke-linecap="round"/>`
      );
    }
  }
  const bgFold = `<polygon points="180,20 335,195 180,378 25,195" fill="none" stroke="rgba(30,38,56,0.08)" stroke-width="1.5"/>`;
  ui.treeLines.innerHTML = bgFold + lines.join("");

  ui.treeNodes.innerHTML = "";
  for (const node of UPGRADE_NODES) {
    const lvl = state.upgrades[node.id] || 0;
    const unlocked = isNodeUnlocked(node, state);
    const maxed = lvl >= node.max;
    const cost = getNodeCost(node, lvl);
    const affordable = unlocked && !maxed && state.crystals >= cost;

    const btn = document.createElement("button");
    btn.type = "button";
    btn.dataset.nodeId = node.id;
    btn.className = [
      "origami-node",
      `branch-${node.branch}`,
      node.id === selectedNodeId ? "selected" : "",
      !unlocked ? "locked" : "",
      affordable ? "affordable" : "",
      maxed ? "maxed" : "",
    ]
      .filter(Boolean)
      .join(" ");
    btn.style.left = `${(node.x / 360) * 100}%`;
    btn.style.top = `${(node.y / 390) * 100}%`;
    btn.setAttribute("aria-label", `${node.name}, level ${lvl} of ${node.max}`);

    btn.innerHTML = `
      <span class="node-diamond"></span>
      <span class="node-content">
        <svg class="ic node-ic" viewBox="0 0 24 24" aria-hidden="true">${node.icon}</svg>
        <span class="node-lvl">${lvl}/${node.max}</span>
      </span>
      <span class="node-price">${maxed ? "MAX" : cost}</span>
    `;

    btn.addEventListener("click", () => {
      if (selectedNodeId === node.id && affordable) {
        buyNode(node.id);
      } else {
        selectedNodeId = node.id;
        renderTree();
      }
    });
    ui.treeNodes.appendChild(btn);
  }

  renderNodeDetail();
}

function renderNodeDetail() {
  const node = UPGRADE_NODES.find((n) => n.id === selectedNodeId) || UPGRADE_NODES[0];
  const lvl = state.upgrades[node.id] || 0;
  const unlocked = isNodeUnlocked(node, state);
  const maxed = lvl >= node.max;
  const cost = getNodeCost(node, lvl);

  ui.detailBranch.textContent = node.branchLabel;
  ui.detailBranch.style.color =
    node.branch === "launch" ? "#D96B43" : node.branch === "aero" ? "#2F86A6" : "#B87E14";
  ui.detailName.textContent = node.name;
  ui.detailLvl.textContent = `${lvl} / ${node.max}`;
  ui.detailDesc.textContent = unlocked
    ? node.desc
    : `Unlock the previous node in the ${node.branchLabel} branch first.`;
  ui.detailStat.textContent = maxed ? node.statMax(lvl) : node.statText(lvl);

  if (maxed) {
    ui.buyCost.textContent = "Max";
    ui.btnBuyNode.disabled = true;
  } else if (!unlocked) {
    ui.buyCost.textContent = "Locked";
    ui.btnBuyNode.disabled = true;
  } else {
    ui.buyCost.textContent = cost;
    ui.btnBuyNode.disabled = state.crystals < cost;
  }
}

function buyNode(nodeId) {
  const node = UPGRADE_NODES.find((n) => n.id === nodeId);
  if (!node) return;
  const lvl = state.upgrades[node.id] || 0;
  if (!isNodeUnlocked(node, state) || lvl >= node.max) return;
  const cost = getNodeCost(node, lvl);
  if (state.crystals < cost) return;

  state.crystals -= cost;
  state.upgrades[node.id] = lvl + 1;
  saveState(state);
  sound.playFold();
  syncHeaderAndTitle();
  renderTree();
}

// === Controls ===
ui.btnLaunch.addEventListener("pointerdown", (e) => {
  e.preventDefault();
  beginCharging();
});

window.addEventListener("pointerup", () => {
  if (mode === "charging" && launcher.active) {
    if (performance.now() - launcher.pointerDownAt > 140) {
      executeLaunch();
    }
  }
  input.dragging = false;
  input.pointerId = null;
  ui.touchRibbon.classList.add("hidden");
});

ui.canvas.addEventListener("pointerdown", (e) => {
  if (mode === "charging") {
    executeLaunch();
    return;
  }
  if (mode !== "flying") return;
  sound.ensure();
  input.dragging = true;
  input.pointerId = e.pointerId;
  input.lastX = e.clientX;
  input.lastY = e.clientY;
  ui.touchAnchor.setAttribute("cx", e.clientX);
  ui.touchAnchor.setAttribute("cy", e.clientY);
  ui.touchFinger.setAttribute("cx", e.clientX);
  ui.touchFinger.setAttribute("cy", e.clientY);
  ui.touchLine.setAttribute("x1", e.clientX);
  ui.touchLine.setAttribute("y1", e.clientY);
  ui.touchLine.setAttribute("x2", e.clientX);
  ui.touchLine.setAttribute("y2", e.clientY);
  ui.touchRibbon.classList.remove("hidden");
});

window.addEventListener("pointermove", (e) => {
  if (mode !== "flying" || !input.dragging) return;
  const dx = e.clientX - input.lastX;
  const dy = e.clientY - input.lastY;
  input.lastX = e.clientX;
  input.lastY = e.clientY;

  flight.targetPitch = Math.max(-0.66, Math.min(0.6, flight.targetPitch - dy * 0.0048));
  flight.steerX = Math.max(-1, Math.min(1, flight.steerX + dx * 0.0075));
  ui.touchFinger.setAttribute("cx", e.clientX);
  ui.touchFinger.setAttribute("cy", e.clientY);
  ui.touchLine.setAttribute("x2", e.clientX);
  ui.touchLine.setAttribute("y2", e.clientY);
});

window.addEventListener("keydown", (e) => {
  input.keys.add(e.code);
  if (e.code === "Space") {
    if (mode === "title" || mode === "summary") beginCharging();
    else if (mode === "charging") executeLaunch();
    else if (mode === "flying") triggerGust();
  }
});
window.addEventListener("keyup", (e) => input.keys.delete(e.code));

ui.btnGust.addEventListener("click", (e) => {
  e.stopPropagation();
  triggerGust();
});

ui.btnRetry.addEventListener("click", () => {
  resetPlaneOnRamp();
  setMode("title");
  beginCharging();
});

const openTree = () => {
  sound.ensure();
  renderTree();
  renderSkins();
  setMode("tree");
};
ui.btnOpenTree.addEventListener("click", openTree);
ui.btnSummaryTree.addEventListener("click", openTree);
ui.btnCrystals.addEventListener("click", () => {
  if (mode === "title" || mode === "summary") openTree();
});
ui.btnCloseTree.addEventListener("click", () => {
  resetPlaneOnRamp();
  setMode("title");
});
ui.btnBuyNode.addEventListener("click", () => buyNode(selectedNodeId));

function setFlightMode(next) {
  if (state.flightMode === next) return;
  state.flightMode = next;
  saveState(state);
  sound.playFold();
  syncHeaderAndTitle();
  if (mode === "title") resetPlaneOnRamp();
}
if (ui.btnModeFree) ui.btnModeFree.addEventListener("click", () => setFlightMode("free"));
if (ui.btnModeDaily) ui.btnModeDaily.addEventListener("click", () => setFlightMode("daily"));

if (ui.btnHaptics) {
  ui.btnHaptics.addEventListener("click", () => {
    state.haptics = !(state.haptics !== false);
    saveState(state);
    renderFlightLog();
    if (state.haptics) pulseHaptic(10);
  });
}

ui.btnMute.addEventListener("click", () => {
  state.muted = !state.muted;
  sound.setMuted(state.muted);
  saveState(state);
  syncHeaderAndTitle();
});

// === Flight physics & interactions ===
function stepFlight(dt) {
  flight.elapsed += dt;
  flight.thermalToastCd = Math.max(0, flight.thermalToastCd - dt);
  if (flight.elapsed > 4.5) ui.flightHint.classList.add("faded");

  if (input.keys.has("ArrowUp") || input.keys.has("KeyW")) {
    flight.targetPitch = Math.min(0.6, flight.targetPitch + dt * 1.45);
  }
  if (input.keys.has("ArrowDown") || input.keys.has("KeyS")) {
    flight.targetPitch = Math.max(-0.66, flight.targetPitch - dt * 1.55);
  }
  if (input.keys.has("ArrowLeft") || input.keys.has("KeyA")) {
    flight.steerX = Math.max(-1, flight.steerX - dt * 2.8);
  } else if (input.keys.has("ArrowRight") || input.keys.has("KeyD")) {
    flight.steerX = Math.min(1, flight.steerX + dt * 2.8);
  } else if (!input.dragging) {
    flight.steerX *= Math.pow(0.08, dt);
  }

  if (!input.dragging && !input.keys.has("ArrowUp") && !input.keys.has("ArrowDown") && !input.keys.has("KeyW") && !input.keys.has("KeyS")) {
    flight.targetPitch += (-0.06 - flight.targetPitch) * Math.min(1, dt * 1.15);
  }

  flight.pitch += (flight.targetPitch - flight.pitch) * Math.min(1, dt * 8.5);

  const gravity = 9.8;
  const sinP = Math.sin(flight.pitch);
  const cosP = Math.cos(flight.pitch);

  const stallThresh = params.stallSpeed;
  const isStalling = flight.speed < stallThresh && flight.pitch > 0.19;
  flight.stalling = isStalling;
  ui.stallBanner.classList.toggle("hidden", !isStalling);

  const drag = params.dragCoeff * flight.speed * flight.speed + 0.22;
  flight.speed += (-gravity * sinP - drag) * dt;
  flight.speed = Math.max(4.5, Math.min(params.maxSpeed, flight.speed));

  const liftFactor = isStalling ? 0.25 : Math.min(1.38, (flight.speed / 19) * params.highSpeedLift);
  const desiredVy = sinP * flight.speed * 0.95 - (isStalling ? 8.4 : 1.75 / Math.max(0.48, liftFactor));
  flight.vy += (desiredVy - flight.vy) * Math.min(1, dt * 4.2);

  if (isStalling) {
    flight.targetPitch -= dt * 0.42;
  }

  const targetVx = flight.steerX * params.lateralAccel * 0.62;
  flight.vx += (targetVx - flight.vx) * Math.min(1, dt * 6.5);
  flight.roll += (-flight.steerX * 0.62 - flight.roll) * Math.min(1, dt * 8);

  const forwardSpeed = Math.max(3.5, cosP * flight.speed);
  flight.pos.z -= forwardSpeed * dt;
  flight.pos.y += flight.vy * dt;
  flight.pos.x += flight.vx * dt;

  if (flight.pos.x < -19) {
    flight.pos.x = -19;
    flight.vx = Math.max(0, flight.vx);
  } else if (flight.pos.x > 19) {
    flight.pos.x = 19;
    flight.vx = Math.min(0, flight.vx);
  }
  if (flight.pos.y > 46) {
    flight.pos.y = 46;
    flight.vy = Math.min(0, flight.vy);
  }

  flight.dist = Math.max(flight.dist, -flight.pos.z);

  if (flight.combo > 0) {
    flight.comboTimer -= dt;
    if (flight.comboTimer <= 0) {
      flight.combo = 0;
      ui.comboPill.classList.add("hidden");
    }
  }

  if (flight.flowLevel > 0) {
    flight.flowTimer -= dt;
    if (flight.flowTimer <= 0) {
      flight.flowLevel = 0;
      flight.flowTimer = 0;
      ui.flowPill.classList.add("hidden");
    if (ui.gustDir) ui.gustDir.classList.add("hidden");
    } else {
      ui.flowBarFill.style.width = `${Math.max(0, (flight.flowTimer / FLOW_WINDOW) * 100).toFixed(1)}%`;
    }
  }

  // Swoop Boost detection: dive for speed, then pull up cleanly low over terrain
  const groundNow = getGroundHeight(flight.pos.x, flight.pos.z);
  const altNow = flight.pos.y - groundNow;
  flight.swoopCd = Math.max(0, flight.swoopCd - dt);
  flight.swoopArmTimer = Math.max(0, flight.swoopArmTimer - dt);
  if (flight.pitch < -0.22 && flight.speed > 24 && altNow < 13) {
    flight.swoopArmTimer = 1.25;
  }
  if (
    flight.swoopArmTimer > 0 &&
    flight.swoopCd <= 0 &&
    altNow > 1.0 &&
    altNow < 7.8 &&
    flight.pitch > 0.02 &&
    flight.vy > -1.8
  ) {
    flight.swoopArmTimer = 0;
    flight.swoopCd = 3.2;
    flight.swoopsHit += 1;
    pulseHaptic(10);
    flight.speed = Math.min(params.maxSpeed, flight.speed + 6.5);
    flight.vy = Math.max(flight.vy + 2.2, 3.6);
    flight.trailBoost = Math.max(flight.trailBoost, 0.85);
    const mult = bumpFlow(true);
    const bonus = Math.round(15 * params.crystalMult * mult);
    flight.crystalsRun += bonus;
    world.spawnBurst(flight.pos, 0x7AD7F0, 14);
    showToast(`SWOOP! +${bonus}`, true);
  }

  const biome = getBiomeForDistance(flight.dist);
  if (biome.id !== flight.currentBiomeId) {
    flight.currentBiomeId = biome.id;
    setBiomeUI(biome);
    triggerBiomeBanner(biome.name);
  }

  // 1. Thermals
  for (const t of world.thermals) {
    const dx = flight.pos.x - t.x;
    const dz = flight.pos.z - t.z;
    if (dx * dx + dz * dz < t.radius * t.radius && flight.pos.y < t.baseY + t.height) {
      flight.vy = Math.min(14, flight.vy + 22 * params.thermalMult * dt);
      flight.speed = Math.min(48, flight.speed + 5.5 * params.thermalMult * dt);
      if (flight.thermalToastCd <= 0) {
        flight.thermalToastCd = 2.4;
        showToast("Thermal Lift!", true);
      }
    }
  }

  // 1b. Personal Best 3D Flag celebration
  const flagBest = state.flightMode === "daily" ? getDailyBest(state) : state.bestDist;
  if (!flight.recordBroken && flagBest >= 25 && flight.dist >= flagBest) {
    flight.recordBroken = true;
    sound.playNewRecord();
    world.spawnBurst(flight.pos, 0xF5BE4F, 18);
    world.spawnBurst(flight.pos, 0x7AD7F0, 12);
    showToast("NEW RECORD!", true);
  }

  // 1c. Golden Draft Gates
  for (const dg of world.draftGates) {
    if (dg.cleared) continue;
    const dz = Math.abs(flight.pos.z - dg.z);
    if (dz < 2.2) {
      const dx = Math.abs(flight.pos.x - dg.x);
      const relY = flight.pos.y - dg.baseY;
      if (dx < dg.halfGap - 0.5 && relY > 0.5 && relY < dg.height + 1.5) {
        dg.cleared = true;
        pulseHaptic(10);
        flight.ringsHit += 1;
        flight.combo = Math.min(10, flight.combo + 1);
        flight.comboTimer = params.comboDuration;
        flight.speed = Math.min(params.maxSpeed, flight.speed + 10 * params.gustPowerMult);
        flight.trailBoost = 1;
        flight.vy = Math.max(flight.vy + 2.6, 3.8);
        const fMult = bumpFlow(true);
        const reward = Math.round((9 + flight.combo * 3) * params.crystalMult * params.draftMult * fMult);
        flight.crystalsRun += reward;
        ui.comboText.textContent = `×${flight.combo}`;
        ui.comboPill.classList.remove("hidden");
        sound.playRing(flight.combo + 1);
        world.spawnBurst(flight.pos, 0xF5BE4F, 16);
        showToast(`Golden Draft! +${reward}`, true);
      }
    }
  }

  // 2. Speed Rings
  for (const r of world.rings) {
    if (r.hit) continue;
    const dz = Math.abs(flight.pos.z - r.z);
    if (dz < 2.2) {
      const dx = flight.pos.x - r.x;
      const dy = flight.pos.y - r.y;
      if (dx * dx + dy * dy < 3.4 * 3.4) {
        r.hit = true;
        r.mesh.visible = false;
        flight.ringsHit += 1;
        flight.combo = Math.min(10, flight.combo + 1);
        flight.comboTimer = params.comboDuration;
        flight.speed = Math.min(params.maxSpeed, flight.speed + 8.5 * params.gustPowerMult);
        flight.vy = Math.max(flight.vy + 2.4, 3.2);
        const reward = Math.round((5 + flight.combo * 2) * params.crystalMult);
        flight.crystalsRun += reward;
        ui.comboText.textContent = `×${flight.combo}`;
        ui.comboPill.classList.remove("hidden");
        sound.playRing(flight.combo);
        world.spawnBurst(flight.pos, 0xF5BE4F, 14);
        showToast(`Ring +${reward}`, true);
      }
    }
  }

  // 3. Wind Crystals + Magnet
  const magR = params.magnetRadius;
  for (const c of world.crystals) {
    if (c.collected) continue;
    const d = c.mesh.position.distanceTo(flight.pos);
    if (d < magR && d > 1.45) {
      c.mesh.position.lerp(flight.pos, Math.min(1, dt * 11));
    }
    if (d < 1.85) {
      c.collected = true;
      c.mesh.visible = false;
      const val = Math.max(1, Math.round(2 * params.crystalMult * getFlowMultiplier()));
      flight.crystalsRun += val;
      flight.crystalsPicked += 1;
      sound.playCrystal(Math.max(1, flight.combo));
    }
  }

  // 3b. Slipstream ribbons
  for (const sl of world.slipstreams) {
    const tail = sl.z - sl.length;
    const insideZ = flight.pos.z <= sl.z + 1.2 && flight.pos.z >= tail - 1.2;
    const insideX = Math.abs(flight.pos.x - sl.x) < sl.width * 0.62;
    const insideY = Math.abs(flight.pos.y - sl.y) < 2.6;
    const inside = insideZ && insideX && insideY;
    if (inside) {
      flight.speed = Math.min(params.maxSpeed, flight.speed + 9.5 * dt);
      flight.trailBoost = Math.max(flight.trailBoost, 0.55);
      if (!sl.rewarded) {
        sl.rewarded = true;
        flight.slipstreamsHit += 1;
        const fMult = bumpFlow(true);
        const bonus = Math.round(6 * params.crystalMult * fMult);
        flight.crystalsRun += bonus;
        sound.playSlipstream();
        world.spawnBurst(flight.pos, 0xE8F7FF, 12);
        showToast(`Slipstream +${bonus}`, true);
      }
    }
    sl.inside = inside;
  }

  // 3c. Bouncy cloud pillows (Cloud Spires and above)
  for (const p of world.pillows) {
    if (p.cool > 0) continue;
    const dx = flight.pos.x - p.x;
    const dz = flight.pos.z - p.z;
    if (dx * dx + dz * dz > p.radius * p.radius) continue;
    const topY = p.y + p.top;
    const fromAbove = flight.prevY >= topY - 0.35;
    const grazing = flight.pos.y <= topY + 1.15 && flight.pos.y >= topY - 1.7;
    if (fromAbove && grazing && flight.vy < 3.5) {
      p.cool = 0.85;
      p.squash = 1;
      flight.vy = Math.max(flight.vy, 0) + 8.6;
      flight.speed = Math.min(params.maxSpeed, flight.speed + 2.4);
      flight.pillowsHit += 1;
      flight.trailBoost = Math.max(flight.trailBoost, 0.4);
      const fMult = bumpFlow(true);
      const bonus = Math.round(4 * params.crystalMult * fMult);
      flight.crystalsRun += bonus;
      sound.playPillow();
      world.spawnBurst(new THREE.Vector3(flight.pos.x, topY, flight.pos.z), 0xFFFDF8, 14);
      showToast(`Cloud Bounce +${bonus}`, true);
    }
  }
  flight.prevY = flight.pos.y;

  // 3d. Canyon Stone Arches (ARCH THREAD! +25)
  for (const sa of world.stoneArches) {
    const dz = Math.abs(flight.pos.z - sa.z);
    if (dz > 3.2) continue;
    const relX = Math.abs(flight.pos.x - sa.x);
    const relY = flight.pos.y - sa.baseY;
    const hitPillar = relY < sa.archHeight + 1.2 && Math.abs(relX - sa.halfGap) < 1.7 && dz < 1.7;
    const hitCrown = relX < sa.halfGap + 1.6 && Math.abs(relY - (sa.archHeight + 1.1)) < 1.65 && dz < 1.7;
    if (hitPillar || hitCrown) {
      finishFlight("Stone Arch Hit", true);
      return;
    }
    if (!sa.threaded && relX < sa.halfGap - 1.4 && relY > 1.0 && relY < sa.archHeight - 0.8 && dz < 2.2) {
      sa.threaded = true;
      flight.archesThreaded += 1;
      pulseHaptic(10);
      flight.speed = Math.min(params.maxSpeed, flight.speed + 6.8);
      flight.vy = Math.max(flight.vy + 1.8, 2.8);
      flight.trailBoost = Math.max(flight.trailBoost, 0.9);
      const fMult = bumpFlow(true);
      const bonus = Math.round(25 * params.crystalMult * fMult);
      flight.crystalsRun += bonus;
      world.spawnBurst(flight.pos, 0xF5BE4F, 18);
      showToast(`ARCH THREAD! +${bonus}`, true);
    }
  }

  // 4. Obstacles + Close Calls + Arch Gates
  for (const o of world.obstacles) {
    const dz = Math.abs(flight.pos.z - o.z);
    if (dz > 3.2) continue;

    if (o.type === "pillar") {
      const dx = Math.abs(flight.pos.x - o.x);
      const inH = flight.pos.y < o.baseY + o.height + 0.5;
      if (inH && dx < o.radius + 0.65 && dz < 1.65) {
        finishFlight("Tower Hit", true);
        return;
      }
      if (!o.nearMissed && inH && dx < o.radius + 3.6 && dz < 1.8) {
        o.nearMissed = true;
        awardNearMiss("Close Call!");
      }
    } else if (o.type === "balloon") {
      const distSq =
        (flight.pos.x - o.x) ** 2 + (flight.pos.y - o.y) ** 2 + (flight.pos.z - o.z) ** 2;
      if (distSq < (o.radius + 0.6) ** 2) {
        finishFlight("Balloon Hit", true);
        return;
      }
      if (!o.nearMissed && distSq < (o.radius + 3.4) ** 2) {
        o.nearMissed = true;
        awardNearMiss("Close Call!");
      }
    } else if (o.type === "arch") {
      const relX = Math.abs(flight.pos.x - o.x);
      const relY = flight.pos.y - o.baseY;
      const hitPillar = relY < o.archHeight + 1.4 && Math.abs(relX - o.halfGap) < 1.45 && dz < 1.5;
      const hitTop = relX < o.halfGap + 1.8 && Math.abs(relY - (o.archHeight + 0.6)) < 1.45 && dz < 1.5;
      if (hitPillar || hitTop) {
        finishFlight("Arch Hit", true);
        return;
      }
      if (!o.gateCleared && relX < o.halfGap - 1.2 && relY > 1 && relY < o.archHeight - 0.8 && dz < 1.6) {
        o.gateCleared = true;
        pulseHaptic(10);
        awardNearMiss("Gate Clear!");
      }
    }
  }

  // 5. Ground landing
  const groundY = getGroundHeight(flight.pos.x, flight.pos.z);
  if (flight.pos.y <= groundY + 0.85) {
    flight.pos.y = groundY + 0.85;
    const hard = flight.vy < -12;
    finishFlight(hard ? "Hard Impact" : "Smooth Landing", hard);
    return;
  }

  const wobble = isStalling ? Math.sin(flight.elapsed * 26) * 0.22 : 0;
  world.planeGroup.position.copy(flight.pos);
  world.planeGroup.rotation.set(flight.pitch, 0, flight.roll + wobble);
  flight.trailBoost = Math.max(0, flight.trailBoost - dt * 0.85);
  const dive = Math.max(0, -flight.pitch);
  const speedGlow = Math.max(0, Math.min(1, (flight.speed - 16) / 34));
  const trailPower = Math.min(1, 0.22 + dive * 1.35 + speedGlow * 0.28 + flight.trailBoost * 0.7);
  world.updateTrails(trailPower);
  const pullUp = Math.max(0, flight.pitch - flight.prevPitch) / Math.max(dt, 0.001);
  flight.prevPitch = flight.pitch;
  const flex = Math.min(1, Math.max(0, pullUp * 0.22) + Math.max(0, (flight.speed - 26) / 28) * 0.7 + (flight.gustVisual > 0 ? 0.35 : 0));
  world.setWingFlex(flex);
  flight.gustVisual = Math.max(0, (flight.gustVisual || 0) - dt);
  world.updateGustStreaks(flight.gustVisual > 0, flight.pos, dt);
  if (ui.gustDir) ui.gustDir.classList.toggle("hidden", flight.gustVisual <= 0);

  ui.hudDist.textContent = Math.floor(flight.dist);
  ui.hudCrystals.textContent = Math.floor(state.crystals + flight.crystalsRun);
  const kmh = Math.round(flight.speed * 3.6);
  ui.hudSpeed.textContent = kmh;
  const speedPct = Math.max(4, Math.min(100, ((flight.speed - 4) / 48) * 100));
  ui.gaugeSpeedFill.style.height = `${speedPct}%`;
  ui.gaugeSpeedPin.style.bottom = `${speedPct}%`;
  ui.hudAlt.textContent = Math.max(0, Math.round(flight.pos.y - groundY));

  // Airflow / Pitch Arc update (pitch in [-0.66, 0.60])
  const pNorm = Math.max(0, Math.min(1, (flight.pitch + 0.66) / 1.26));
  // Arc centered at (104, 82), radius 76, angle from 2.22 rad (bottom) to 4.06 rad (top)
  const arcAngle = 2.22 + pNorm * (4.06 - 2.22);
  const px = 104 + Math.cos(arcAngle) * 76;
  const py = 82 + Math.sin(arcAngle) * 76;
  ui.pitchDot.setAttribute("cx", px.toFixed(1));
  ui.pitchDot.setAttribute("cy", py.toFixed(1));
  const deg = Math.round((flight.pitch * 180) / Math.PI);
  ui.pitchDeg.textContent = `${deg > 0 ? "+" : ""}${deg}°`;
  const nearStall = !isStalling && flight.pitch > 0.16 && flight.speed < stallThresh + 4.5;
  ui.pitchArcWrap.classList.toggle("near-stall", nearStall);
  ui.pitchArcWrap.classList.toggle("stalling", isStalling);

  updateObjectiveHUD(dt);
  sound.updateWind((flight.speed - 6) / 36, true);
  world.ensureSpawnedAhead(flight.pos.z, params.ringChance);
}

function awardNearMiss(label) {
  flight.nearMisses += 1;
  flight.speed = Math.min(54, flight.speed + params.nearMissBoost);
  const fMult = bumpFlow(true);
  const bonus = Math.round(params.nearMissReward * params.crystalMult * fMult);
  flight.crystalsRun += bonus;
  flight.shake = 0.16;
  sound.playNearMiss();
  world.spawnBurst(flight.pos, 0xFFF3CC, 10);
  showToast(`${label} +${bonus}`, true);
}

// === Main loop ===
let lastTime = performance.now();
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  const timeSec = now * 0.001;

  if (mode === "charging" && launcher.active) {
    launcher.val += launcher.dir * dt * 1.18;
    if (launcher.val >= 0.98) {
      launcher.val = 0.98;
      launcher.dir = -1;
    } else if (launcher.val <= 0.02) {
      launcher.val = 0.02;
      launcher.dir = 1;
    }
    updateLaunchArcVisual();
    world.planeGroup.position.set(0, 13.7 + Math.sin(timeSec * 8) * 0.06, 2 + launcher.val * 0.7);
    world.planeGroup.rotation.set(0.08 + launcher.val * 0.12, 0, 0);
  } else if (mode === "flying") {
    stepFlight(dt);
  } else if (mode === "title" || mode === "tree") {
    world.planeGroup.position.set(0, 13.7 + Math.sin(timeSec * 2.1) * 0.18, 2);
    world.planeGroup.rotation.set(0.08 + Math.sin(timeSec * 1.6) * 0.03, 0, Math.sin(timeSec * 1.3) * 0.05);
  }

  if (mode === "flying") {
    const camTargetX = flight.pos.x * 0.68;
    const camTargetY = flight.pos.y + 3.4 - flight.pitch * 2.4;
    const camTargetZ = flight.pos.z + 9.2 + Math.min(2.6, (flight.speed - 20) * 0.07);
    const shakeX = flight.shake > 0 ? (Math.random() - 0.5) * 0.45 : 0;
    const shakeY = flight.shake > 0 ? (Math.random() - 0.5) * 0.45 : 0;
    flight.shake = Math.max(0, flight.shake - dt);

    world.camera.position.x += (camTargetX + shakeX - world.camera.position.x) * Math.min(1, dt * 6);
    world.camera.position.y += (camTargetY + shakeY - world.camera.position.y) * Math.min(1, dt * 5.5);
    world.camera.position.z = camTargetZ;
    world.camera.lookAt(flight.pos.x * 0.85, flight.pos.y + 0.8, flight.pos.z - 16);

    const diveKick = Math.max(0, -flight.pitch) * 7.5;
    const targetFov = 60 + Math.max(0, (flight.speed - 18) * 0.52) + diveKick + flight.trailBoost * 4.5 + (flight.gustFlash > 0 ? 6 : 0);
    flight.gustFlash = Math.max(0, flight.gustFlash - dt);
    world.camera.fov += (targetFov - world.camera.fov) * Math.min(1, dt * 5);
    world.camera.updateProjectionMatrix();
  } else if (mode === "charging") {
    world.camera.position.lerp(new THREE.Vector3(0, 16.5, 11.2), Math.min(1, dt * 5));
    world.camera.lookAt(0, 13.5, -20);
  } else if (mode === "tree") {
    world.camera.position.lerp(new THREE.Vector3(3.6, 17.4, 18.5), Math.min(1, dt * 3.2));
    world.camera.lookAt(0, 13.4, 1.8);
    if (!world.camera.view || world.camera.view.enabled !== true || mode === "tree") {
      const h = window.innerHeight;
      world.camera.setViewOffset(window.innerWidth, h, 0, h * 0.33, window.innerWidth, h);
    }
  } else if (mode === "title") {
    const orbitX = Math.sin(timeSec * 0.32) * 3.8;
    world.camera.position.lerp(new THREE.Vector3(orbitX, 16.2, 10.6), Math.min(1, dt * 3));
    world.camera.lookAt(0, 13.2, -16);
  }

  if (world.rampGroup) world.rampGroup.visible = mode !== "tree";

  if (mode !== "tree" && world.camera.view && world.camera.view.enabled) {
    world.camera.clearViewOffset();
  }

  world.updateEnvironment(world.planeGroup.position, dt, timeSec);
  world.render();
}

syncHeaderAndTitle();
resetPlaneOnRamp();
setMode("title");
requestAnimationFrame(loop);

window.__PO_GAME__ = {
  getState: () => ({ mode, flight: { ...flight, pos: { x: flight.pos.x, y: flight.pos.y, z: flight.pos.z } }, saved: state }),
  forceFinish: () => finishFlight("Smooth Landing", false),
  debugWarp: (dist, y) => {
    flight.pos.z = -Math.abs(dist);
    flight.dist = Math.abs(dist);
    if (typeof y === "number") flight.pos.y = y;
    world.planeGroup.position.copy(flight.pos);
    world.ensureSpawnedAhead(flight.pos.z, params.ringChance);
  },
  debugPillows: () => world.pillows.map((p) => ({ x: p.x, y: p.y, z: p.z, top: p.top })),
  debugGust: () => ({ visual: flight.gustVisual, streaks: world.gustStreaks ? world.gustStreaks.filter((x) => x.line.visible).length : 0, flex: world.wingFlex }),
  debugStoneArches: () => world.stoneArches.map((a) => ({ x: a.x, y: a.baseY, z: a.z, halfGap: a.halfGap, archHeight: a.archHeight, threaded: a.threaded })),
  debugLandmarks: () => world.landmarks.map((l) => l.kind),
  debugTriggerSwoop: () => {
    const gy = getGroundHeight(flight.pos.x, flight.pos.z);
    flight.pos.y = gy + 4.5;
    flight.speed = 32;
    flight.pitch = 0.08;
    flight.vy = 0.5;
    flight.swoopArmTimer = 1.0;
    flight.swoopCd = 0;
  },
  debugFlow: () => ({ level: flight.flowLevel, mult: getFlowMultiplier(), timer: flight.flowTimer, maxFlow: flight.maxFlow, swoops: flight.swoopsHit, arches: flight.archesThreaded }),
  debugPlace: (x, y, z, vy) => {
    flight.pos.set(x, y, z);
    flight.prevY = y + 1.2;
    flight.vy = vy ?? -2;
    flight.speed = Math.max(flight.speed, 22);
  },
  debugWorld: () => ({
    trails: world.trails.length,
    trailOpacity: world.trails[0] ? world.trails[0].mat.opacity : 0,
    trailIntensity: world.trailIntensity,
    slipstreams: world.slipstreams.length,
    pillows: world.pillows.length,
    stars: world.skyMat.uniforms.starAmount.value,
    sunDir: world.skyMat.uniforms.sunDir.value.toArray(),
    skin: world.currentSkin,
    fov: world.camera.fov,
    skyTop: world.skyMat.uniforms.topColor.value.getHexString(),
  }),
};
