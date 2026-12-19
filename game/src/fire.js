// Fire as a forest grid: green -> burning -> burnt, wet cells resist spread.
// The drop ring sits on the burning cell nearest this sortie's objective:
// the village (sortie 1), the river's east bank (sortie 2 — the cell
// closest to crossing), or the dirt strip (sortie 3, RUNWAY WATCH).
import { CELL, RUNWAY, VILLAGE, WIND, objectivePoint } from "./config.js";
import { isForest, landHeight, riverCenterX } from "./terrain.js";
import { clamp } from "./random.js";

export const GREEN = 0, BURNING = 1, BURNT = 2, WET = 3;

export function buildFireGrid(mission, rng) {
  const cells = [];
  for (let gx = -4; gx <= 16; gx++) for (let gz = -14; gz <= 14; gz++) {
    const x = gx * CELL + CELL / 2, z = gz * CELL + CELL / 2;
    if (!isForest(x, z)) continue;
    cells.push({ gx, gz, x, z, y: landHeight(x, z), state: GREEN, heat: 0, wetFor: 0 });
  }
  const byKey = new Map(cells.map((c) => [c.gx + "," + c.gz, c]));
  // Ignition: sortie 1 gets a diagonal line upwind of the houses;
  // RIVER LINE gets a front along the west bank, parallel to the water,
  // with the wind at its back; RUNWAY WATCH gets a broad front south of
  // the strip, marching north on the wind straight at the threshold.
  for (const c of cells) {
    const lit = mission.objective === "runway"
      ? Math.abs(c.z - mission.fireZ) < 46 && Math.abs(c.x - mission.fireX) < 155
      : mission.objective === "river"
      ? Math.abs(c.x - mission.fireX) < 55 && Math.abs(c.z - mission.fireZ) < 118 &&
        c.x < riverCenterX(c.z)
      : Math.abs((c.z - mission.fireZ) - (c.x - mission.fireX) * 0.55) < 62 &&
        Math.abs(c.x - mission.fireX) < 120;
    if (lit && rng() > 0.22) {
      c.state = BURNING; c.heat = 0.4 + rng() * 0.6;
    }
  }
  return { cells, byKey, spreadClock: 0, totalForest: cells.length };
}

export function fireCounts(fire) {
  let burning = 0, burnt = 0, saved = 0;
  for (const c of fire.cells) {
    if (c.state === BURNING) burning++;
    else if (c.state === BURNT) burnt++;
    else saved++;
  }
  return { burning, burnt, saved, savedPct: Math.round((saved / fire.totalForest) * 100) };
}

// Signed distance to the defended east-bank line: positive while the cell
// is still west of it, negative once fire is across the river.
export function riverGap(c) { return riverCenterX(c.z) + 30 - c.x; }

export function ringTarget(fire, mission) {
  const obj = objectivePoint(mission || { objective: "village" });
  let best = null, bestScore = Infinity;
  for (const c of fire.cells) if (c.state === BURNING) {
    // River: the cell closest to crossing (or already across) is the ring.
    const d = mission && mission.objective === "river"
      ? riverGap(c) : Math.hypot(c.x - obj.x, c.z - obj.z);
    if (d < bestScore) { bestScore = d; best = c; }
  }
  return best ? { x: best.x, z: best.z, y: best.y } : null;
}

export function threatSeconds(fire, mission) {
  const obj = objectivePoint(mission || { objective: "village" });
  if (mission && mission.objective === "river") {
    const cross = riverCrossing(fire);
    if (cross.burning > 0) return Math.max(0, (4 - cross.burning) * 8);
    let gap = Infinity;
    for (const c of fire.cells)
      if (c.state === BURNING) gap = Math.min(gap, riverGap(c));
    return isFinite(gap) ? Math.round(Math.max(0, gap) / obj.rate) : Infinity;
  }
  const ring = ringTarget(fire, mission);
  if (!ring) return Infinity;
  const d = Math.max(0, Math.hypot(ring.x - obj.x, ring.z - obj.z) - obj.buffer);
  return Math.round(d / obj.rate);
}

export function spreadFire(fire, mission, rng, dt) {
  fire.spreadClock += dt;
  for (const c of fire.cells) if (c.state === WET) { c.wetFor -= dt; if (c.wetFor <= 0) c.state = GREEN; }
  if (fire.spreadClock < mission.spreadEvery) return;
  fire.spreadClock = 0;
  const ignite = [];
  for (const c of fire.cells) {
    if (c.state !== BURNING) continue;
    c.heat += 0.34;
    if (c.heat > 2.6) c.state = BURNT;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1]]) {
      const n = fire.byKey.get((c.gx + dx) + "," + (c.gz + dz));
      if (!n || n.state === BURNING || n.state === BURNT) continue;
      const windPush = clamp(0.5 + (dx * WIND.dx + dz * WIND.dz) * 0.55, 0.08, 1);
      const p = (n.state === WET ? 0.05 : 0.34) * windPush;
      if (rng() < p) ignite.push(n);
    }
  }
  for (const n of ignite) { n.state = BURNING; n.heat = 0.25; }
  // RIVER LINE: the water stops the ground fire, not the wind. A
  // well-established fire (heat gate) on the west bank casts embers
  // across; a dry east-bank cell in range can catch. Wetting the far
  // bank first is real defence — wet cells never take an ember.
  // Calibrated by idle sims (12 seeds): median loss 78 s, min 39 s.
  if (mission.objective === "river") {
    for (const c of fire.cells) {
      if (c.state !== BURNING || c.heat < 1.85 || riverGap(c) > 98 || riverGap(c) < 0) continue;
      if (rng() >= 0.09) continue;
      let best = null, bestD = 170;
      for (const n of fire.cells) {
        if (n.state !== GREEN || riverGap(n) >= 0) continue;
        const d = Math.hypot(n.x - c.x, n.z - c.z);
        if (d < bestD) { bestD = d; best = n; }
      }
      if (best) { best.state = BURNING; best.heat = 0.25; }
    }
  }
}

// Sortie 2's loss condition: fire established on the east bank.
export function riverCrossing(fire) {
  let burning = 0, burnt = 0;
  for (const c of fire.cells) {
    if (riverGap(c) >= 0) continue;
    if (c.state === BURNING) burning++;
    else if (c.state === BURNT) burnt++;
  }
  return { burning, burnt };
}

export function villageBurning(fire) {
  let n = 0;
  for (const c of fire.cells)
    if (c.state === BURNING && Math.hypot(c.x - VILLAGE.x, c.z - VILLAGE.z) < 118) n++;
  return n;
}

// Sortie 3's loss condition: fire inside the strip's safety box. The box is
// wider than the dirt itself — a burning treeline on the threshold closes it.
export function runwayFire(fire) {
  let burning = 0, burnt = 0;
  for (const c of fire.cells) {
    if (Math.abs(c.z - RUNWAY.z) >= 62 || Math.abs(c.x - RUNWAY.x) >= RUNWAY.len / 2 + 18) continue;
    if (c.state === BURNING) burning++;
    else if (c.state === BURNT) burnt++;
  }
  return { burning, burnt };
}

// A retardant drop: extinguish inside the splash, soak a wider ring wet.
export function applyDrop(fire, x, z, tankPct) {
  const radius = 46 + tankPct * 0.55;
  let doused = 0;
  for (const c of fire.cells) {
    const d = Math.hypot(c.x - x, c.z - z);
    if (d < radius && c.state === BURNING) { c.state = WET; c.wetFor = 26; c.heat = 0; doused++; }
    else if (d < radius * 1.5 && c.state === GREEN) { c.state = WET; c.wetFor = 18; }
  }
  return doused;
}
export function cellAt(fire, x, z) {
  return fire.byKey.get(Math.floor(x / CELL) + "," + Math.floor(z / CELL)) || null;
}
