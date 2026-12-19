// Deterministic staging for the four dossier screenshots (?shot=name&seed=7).
// Every staged state is reachable in play: scoop, drop, stakes, result.
// Drop stages sortie 2 (RIVER LINE) and stakes sortie 3 (RUNWAY WATCH),
// so all three different objectives are visible in the dossier, not just
// named in the outline.
import { BURNING, BURNT, WET, ringTarget } from "./fire.js";
import { newSortie, threatClock } from "./flight.js";
import { hash2 } from "./random.js";

function aimAt(s, tx, tz) {
  s.plane.heading = Math.atan2(tx - s.plane.x, tz - s.plane.z);
}

export function stagedShot(name, seed = 7) {
  const s = newSortie(name === "stakes" ? 2 : name === "drop" ? 1 : 0, seed);
  s.phase = "play";
  s.time = 42;
  if (name === "scoop") {
    // Low over the teal bay, tank filling, fire line and ring ahead-right.
    s.plane = { x: -268, z: 30, y: 12, heading: 0, pitch: 0.02, bank: -0.12, speed: 95, throttle: 0.66 };
    const ring = ringTarget(s.fire, s.mission);
    if (ring) aimAt(s, ring.x - 60, ring.z + 130);
    s.tank = 70; s.fuel = 88; s.hull = 100; s.scooping = true;
    s.message = "SCOOP — TANK 70%";
  } else if (name === "drop") {
    // Sortie 2, banked over the west-bank front: retardant falling into
    // the ring on the cell nearest the river, the amber east-bank line
    // and green far bank beyond it. Burnt ground behind the front.
    const ring = ringTarget(s.fire, s.mission);
    for (const c of s.fire.cells)
      if (c.state === BURNING && c.z < ring.z - 62) c.state = BURNT;
    // South-west of the front looking north-east: burning west bank and
    // ring ahead-left, amber east-bank line crossing the foreground,
    // green east bank beyond.
    s.plane = { x: ring.x - 152, z: ring.z - 218, y: 82, heading: 0, pitch: -0.06, bank: 0.42, speed: 88, throttle: 0.6 };
    aimAt(s, ring.x + 178, ring.z + 62);
    s.tank = 6; s.fuel = 74; s.hull = 92; s.drops = 3; s.bestAccuracy = 84;
    // 340 discrete grains along the fall arc, spreading as they drop; the
    // lowest grains already stain the ground inside the ring.
    for (let i = 0; i < 340; i++) {
      const t = 0.16 + 0.84 * (i / 340);
      const spread = 4 + t * t * 34;
      const jx = (hash2(i, 11) - 0.5) * 2 * spread;
      const jz = (hash2(i, 23) - 0.5) * 2 * spread;
      s.curtain.push({
        x: s.plane.x + (ring.x - s.plane.x) * t + Math.sin(t * 3.1) * 12 + jx,
        z: s.plane.z + (ring.z - s.plane.z) * t + jz,
        y: Math.max(ring.y + 1.5, s.plane.y - 4 - t * t * (s.plane.y - ring.y - 4)
             + (hash2(i, 37) - 0.5) * 5),
        vx: 0, vz: 0, vy: -18 - t * 14,
        grain: 0.6 + hash2(i, 41) * 1.1, tone: hash2(i, 53),
        tank: 82, landed: t > 0.93,
      });
    }
    // Cells just doused beside the ring: wet green + white steam edge.
    for (const c of s.fire.cells)
      if (c.state === BURNING && Math.hypot(c.x - ring.x, c.z - ring.z) < 74 && c.x < ring.x) {
        c.state = WET; c.wetFor = 24;
      }
    s.banner = "RIVER LINE — HOLD THE EAST BANK"; s.bannerFor = 2;
    s.message = "Drop on the ring — embers cross on the wind";
  } else if (name === "stakes") {
    // Sortie 3, high panorama: fire marching north-east on the dirt strip,
    // ring on the cell nearest the runway, village safe far behind it.
    for (const c of s.fire.cells)
      if (c.state !== BURNING && c.z > -472 && c.z < -398 && c.x > -40 && c.x < 235) {
        c.state = BURNING; c.heat = 1;
      }
    s.plane = { x: -215, z: -140, y: 105, heading: 0, pitch: -0.04, bank: 0.16, speed: 104, throttle: 0.72 };
    aimAt(s, 60, -470);
    s.tank = 46; s.fuel = 63; s.hull = 84; s.drops = 4; s.bestAccuracy = 88;
    s.warned = true;
    // Banner clock is the strip clock: one source, never two numbers.
    s.banner = "RUNWAY THREATENED — " + threatClock(s); s.bannerFor = 3;
    s.message = "Keep the strip open";
  } else if (name === "result") {
    // Calm glide over the bay: burnt black against saved green behind.
    for (const c of s.fire.cells) {
      if (c.state === BURNING) { c.state = BURNT; }
      else if (c.x < 150 && c.z > -60 && c.z < 220) c.state = BURNT;
    }
    s.plane = { x: -300, z: -150, y: 34, heading: 0, pitch: 0.03, bank: -0.18, speed: 76, throttle: 0.48 };
    aimAt(s, 260, 190);
    s.tank = 0; s.fuel = 41; s.hull = 78; s.drops = 6;
    s.phase = "end";
    s.result = { won: true, title: "FIRE CONTAINED", savedPct: 84, drops: 6, bestAccuracy: 92, hull: 78 };
  }
  return s;
}
export const SHOT_NAMES = ["scoop", "drop", "stakes", "result"];
