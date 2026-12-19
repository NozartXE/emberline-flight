// Deterministic staging for the four dossier screenshots (?shot=name&seed=7).
// Every staged state is reachable in play: scoop, drop, stakes, result.
import { BURNING, BURNT, WET, ringTarget } from "./fire.js";
import { newSortie } from "./flight.js";
function hashSpread(i) { return ((i * 37) % 23) - 11; }

function aimAt(s, tx, tz) {
  s.plane.heading = Math.atan2(tx - s.plane.x, tz - s.plane.z);
}

export function stagedShot(name, seed = 7) {
  const s = newSortie(0, seed);
  s.phase = "play";
  s.time = 42;
  if (name === "scoop") {
    // Low over the teal bay, tank filling, fire line and ring ahead-right.
    s.plane = { x: -268, z: 30, y: 12, heading: 0, pitch: 0.02, bank: -0.12, speed: 95, throttle: 0.66 };
    const ring = ringTarget(s.fire);
    if (ring) aimAt(s, ring.x - 60, ring.z + 130);
    s.tank = 70; s.fuel = 88; s.hull = 100; s.scooping = true;
    s.message = "SCOOP — TANK 70%";
  } else if (name === "drop") {
    // Banked over the line, retardant curtain curving into the ring.
    const ring = ringTarget(s.fire);
    s.plane = { x: ring.x - 150, z: ring.z - 150, y: 58, heading: 0, pitch: -0.06, bank: 0.42, speed: 88, throttle: 0.6 };
    aimAt(s, ring.x + 40, ring.z + 40);
    s.tank = 6; s.fuel = 74; s.hull = 92; s.drops = 3; s.bestAccuracy = 84;
    for (let i = 0; i < 110; i++) {
      const t = 0.32 + 0.68 * (i / 110);
      s.curtain.push({
        x: s.plane.x + (ring.x - s.plane.x) * t + Math.sin(t * 3.1) * 16 + (hashSpread(i)),
        z: s.plane.z + (ring.z - s.plane.z) * t,
        y: s.plane.y - 4 - t * t * (s.plane.y - ring.y - 6),
        vx: 0, vz: 0, vy: 0, tank: 82, landed: false,
      });
    }
    // Cells just doused beside the ring: wet green + white steam edge.
    for (const c of s.fire.cells)
      if (c.state === BURNING && Math.hypot(c.x - ring.x, c.z - ring.z) < 74 && c.x < ring.x) {
        c.state = WET; c.wetFor = 24;
      }
    s.banner = "DROP AWAY — WIND 12 KT →"; s.bannerFor = 2;
  } else if (name === "stakes") {
    // High panorama: two smoke columns, fire closing on the village.
    for (const c of s.fire.cells)
      if (c.state !== BURNING && Math.abs(c.z - 190) < 40 && c.x > 40 && c.x < 260) {
        c.state = BURNING; c.heat = 1;
      }
    s.plane = { x: -90, z: -330, y: 128, heading: 0, pitch: -0.04, bank: 0.16, speed: 104, throttle: 0.72 };
    aimAt(s, 300, 60);
    s.tank = 46; s.fuel = 63; s.hull = 84; s.drops = 4; s.bestAccuracy = 88;
    s.banner = "VILLAGE THREATENED — 2:40"; s.bannerFor = 3;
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
