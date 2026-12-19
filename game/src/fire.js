// Fire as a forest grid: green -> burning -> burnt, wet cells resist spread.
// The drop ring always sits on the burning cell nearest the village.
import { CELL, VILLAGE, WIND } from "./config.js";
import { isForest, landHeight } from "./terrain.js";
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
  // Ignition: a diagonal line of fire upwind of the village.
  for (const c of cells) {
    const along = (c.z - mission.fireZ) - (c.x - mission.fireX) * 0.55;
    if (Math.abs(along) < 62 && Math.abs(c.x - mission.fireX) < 120 && rng() > 0.22) {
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

export function ringTarget(fire) {
  let best = null, bestScore = Infinity;
  for (const c of fire.cells) if (c.state === BURNING) {
    const d = Math.hypot(c.x - VILLAGE.x, c.z - VILLAGE.z);
    if (d < bestScore) { bestScore = d; best = c; }
  }
  return best ? { x: best.x, z: best.z, y: best.y } : null;
}

export function villageThreatSeconds(fire) {
  const ring = ringTarget(fire);
  if (!ring) return Infinity;
  const d = Math.max(0, Math.hypot(ring.x - VILLAGE.x, ring.z - VILLAGE.z) - 105);
  return Math.round(d / 1.55); // front advances ~1.55 m/s toward the houses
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
}

export function villageBurning(fire) {
  let n = 0;
  for (const c of fire.cells)
    if (c.state === BURNING && Math.hypot(c.x - VILLAGE.x, c.z - VILLAGE.z) < 118) n++;
  return n;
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
