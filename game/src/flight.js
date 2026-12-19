// Flight model + sortie state: scoop heavy, drop light, heat and fuel bite.
import { MISSIONS, RUNWAY, VILLAGE, WIND, objectivePoint } from "./config.js";
import { BURNT, applyDrop, buildFireGrid, fireCounts, ringTarget, riverCrossing, runwayFire, spreadFire, threatSeconds, villageBurning } from "./fire.js";
import { isWater, landHeight } from "./terrain.js";
import { clamp, makeRng } from "./random.js";

export function newSortie(missionIndex = 0, seed = 7) {
  const mission = MISSIONS[missionIndex];
  const rng = makeRng(seed * 1000 + mission.id);
  const fire = buildFireGrid(mission, rng);
  return {
    phase: "menu", mission, missionIndex, rng, fire, time: 0,
    plane: { x: -430, z: 240, y: 46, heading: 1.15, pitch: 0, bank: 0, speed: 92, throttle: 0.62 },
    tank: 0, fuel: mission.fuel, hull: 100, drops: 0, bestAccuracy: 0,
    scooping: false, spray: [], curtain: [], banner: "", bannerFor: 0, warned: false,
    result: null,
    message: mission.objective === "runway"
      ? "Scoop the bay — keep the strip open"
      : mission.objective === "river"
      ? "Scoop the river — hold the east bank"
      : "Scoop the bay, then drop on the orange ring",
  };
}

export function headingDeg(plane) {
  return Math.round(((plane.heading * 180) / Math.PI % 360 + 360) % 360);
}

function startDrop(s) {
  if (s.tank < 8 || s.phase !== "play") return;
  const p = s.plane;
  const fx = Math.sin(p.heading), fz = Math.cos(p.heading);
  const rx = fz, rz = -fx; // right vector: the load leaves as a wide grain sheet
  // 280 discrete grains, each with its own jitter, size and fall speed —
  // retardant reads as falling particles, never as one pink blob. The seeded
  // rng keeps staged shots and replays reproducible.
  for (let i = 0; i < 280; i++) {
    const t = i / 280;
    const lat = (s.rng() - 0.5) * (6 + t * 26);
    s.curtain.push({
      x: p.x - fx * t * 34 + rx * lat, z: p.z - fz * t * 34 + rz * lat,
      y: p.y - 3 - t * 7 + (s.rng() - 0.5) * 3,
      vx: fx * p.speed * 0.55 + WIND.dx * WIND.kt * 0.55 + rx * lat * 0.22,
      vz: fz * p.speed * 0.55 + WIND.dz * WIND.kt * 0.55 + rz * lat * 0.22,
      vy: -5 - t * 11 - s.rng() * 5,
      grain: 0.6 + s.rng() * 1.1, tone: s.rng(),
      tank: s.tank, landed: false,
    });
  }
  s.drops++;
  s.banner = "DROP AWAY"; s.bannerFor = 1.4;
  s.tank = 0;
}

export function stepSortie(s, input, dt) {
  if (s.phase !== "play") return;
  s.time += dt;
  const p = s.plane;
  const heavy = s.tank / 100;
  // Controls answer at every speed; a full tank turns and climbs slower.
  p.bank = clamp(p.bank + input.bank * dt * 2.4, -0.85, 0.85);
  if (!input.bank) p.bank *= Math.pow(0.25, dt);
  p.pitch = clamp(p.pitch + input.pitch * dt * (1.5 - heavy * 0.5), -0.42, 0.38);
  if (!input.pitch) p.pitch *= Math.pow(0.4, dt);
  p.throttle = clamp(p.throttle + input.throttle * dt * 0.55, 0.12, 1);
  p.heading += Math.sin(p.bank) * dt * (0.85 - heavy * 0.25) * clamp(p.speed / 80, 0.5, 1.25);
  const targetSpeed = 42 + p.throttle * 88 - heavy * 16 - p.pitch * 55;
  p.speed += clamp(targetSpeed - p.speed, -26 * dt, 18 * dt);
  if (s.fuel <= 0) { p.speed = Math.max(34, p.speed - 9 * dt); p.pitch = Math.min(p.pitch, -0.05); }
  const fx = Math.sin(p.heading), fz = Math.cos(p.heading);
  p.x = clamp(p.x + fx * p.speed * dt * 0.62, -680, 680);
  p.z = clamp(p.z + fz * p.speed * dt * 0.62, -680, 680);
  p.y += Math.sin(p.pitch) * p.speed * dt * 0.62;
  s.fuel = Math.max(0, s.fuel - dt * (0.32 + p.throttle * 0.5));

  const ground = landHeight(p.x, p.z);
  const overWater = isWater(p.x, p.z);
  s.scooping = overWater && p.y < 13 && p.speed > 52 && p.speed < 118 && s.tank < 100;
  if (s.scooping) {
    s.tank = clamp(s.tank + dt * 34, 0, 100);
    p.y += (8.5 - p.y) * dt * 2.2;                       // hull rides the surface
    p.speed -= 7 * dt;                                   // drag of the scoop
    for (let i = 0; i < 3; i++)
      s.spray.push({ x: p.x - fx * 8, z: p.z - fz * 8, y: 1.5,
        vx: -fx * 16 + (s.rng() - 0.5) * 9, vz: -fz * 16 + (s.rng() - 0.5) * 9,
        vy: 7 + s.rng() * 8, life: 0.85 });
    s.message = s.tank >= 99 ? "Tank full — climb to the ring" : "SCOOP — TANK " + Math.round(s.tank) + "%";
  }
  if (input.drop) startDrop(s);

  // Grains fall, drift with the wind, and land as one splash at their centroid.
  let landedNow = false;
  for (const d of s.curtain) {
    if (d.landed) continue;
    d.vy -= 26 * dt; d.x += d.vx * dt; d.z += d.vz * dt; d.y += d.vy * dt;
    if (d.y <= landHeight(d.x, d.z) + 1) { d.landed = true; landedNow = true; }
  }
  if (landedNow && s.curtain.length && !s.curtain.some((d) => !d.landed)) {
    const splash = {
      x: s.curtain.reduce((a, d) => a + d.x, 0) / s.curtain.length,
      z: s.curtain.reduce((a, d) => a + d.z, 0) / s.curtain.length,
      tank: s.curtain[0].tank,
    };
    const ring = ringTarget(s.fire, s.mission);
    const doused = applyDrop(s.fire, splash.x, splash.z, splash.tank);
    if (ring) {
      const dist = Math.hypot(splash.x - ring.x, splash.z - ring.z);
      const acc = Math.round(clamp(100 - dist * 0.55, 0, 100));
      s.bestAccuracy = Math.max(s.bestAccuracy, acc);
      s.banner = doused > 0 ? "ON THE LINE — " + doused + " CELLS DOUSED" : "MISSED THE LINE";
    }
    s.bannerFor = 2.2; s.curtain = [];
    s.message = "Back to the water — scoop again";
  }
  s.spray = s.spray.filter((q) => (q.life -= dt) > 0);
  for (const q of s.spray) { q.vy -= 22 * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; }

  // Heat damage low over the fire; refuel low over the dirt strip.
  const ring = ringTarget(s.fire, s.mission);
  if (ring && p.y < 42 && Math.hypot(p.x - ring.x, p.z - ring.z) < 95) {
    s.hull -= dt * 4.2; s.message = "HEAT — climb out of the column";
  }
  if (Math.abs(p.z - RUNWAY.z) < 30 && Math.abs(p.x - RUNWAY.x) < RUNWAY.len / 2 && p.y < 30 && s.fuel < 96) {
    s.fuel = clamp(s.fuel + dt * 26, 0, 100); s.message = "Refuelling pass over the strip";
  }

  spreadFire(s.fire, s.mission, s.rng, dt);
  if (s.bannerFor > 0) s.bannerFor -= dt;

  // One warning banner per sortie, timed by the same clock the strip shows.
  const obj = objectivePoint(s.mission);
  if (!s.warned && threatSeconds(s.fire, s.mission) <= 75) {
    s.warned = true;
    s.banner = obj.label + " THREATENED — " + threatClock(s);
    s.bannerFor = 3;
  }

  const counts = fireCounts(s.fire);
  if (s.mission.objective === "river") {
    // Sortie 2 is lost across the water: embers established on the east
    // bank mean the fire owns the island side, village or no village.
    const cross = riverCrossing(s.fire);
    if (cross.burning >= 4 || cross.burnt >= 3) return endSortie(s, false, "RIVER CROSSED");
  } else if (s.mission.objective === "runway") {
    // Sortie 3 is lost at the strip, not the village: fire in the safety
    // box closes the only refuel point and the way home.
    const strip = runwayFire(s.fire);
    if (strip.burning >= 4 || strip.burnt >= 3) return endSortie(s, false, "RUNWAY LOST");
  } else {
    const villageBurnt = s.fire.cells.filter((c) => c.state === BURNT &&
      Math.hypot(c.x - VILLAGE.x, c.z - VILLAGE.z) < 118).length;
    if (villageBurnt >= 3 || villageBurning(s.fire) >= 4) return endSortie(s, false, "VILLAGE LOST");
  }
  if (counts.burning === 0 && s.drops > 0 && counts.savedPct >= 55)
    return endSortie(s, true, s.mission.objective === "runway" ? "STRIP SAVED"
      : s.mission.objective === "river" ? "RIVER HELD" : "FIRE CONTAINED");
  if (counts.burning === 0 && s.time > 20) return endSortie(s, false, "FOREST LOST");
  if (s.hull <= 0) return endSortie(s, false, "AIRFRAME GONE");
  if (!overWater && p.y <= ground + 2.5 && p.speed > 46) return endSortie(s, false, "CRASHED ON THE RIDGE");
  if (overWater && p.y < 3.5 && p.speed > 122) return endSortie(s, false, "HULL TORN ON THE BAY");
  if (p.y < 4) p.y = 4;
  if (p.y > 240) p.y = 240;
}

function endSortie(s, won, title) {
  const counts = fireCounts(s.fire);
  s.phase = "end";
  s.result = { won, title, savedPct: counts.savedPct, drops: s.drops,
               bestAccuracy: s.bestAccuracy, hull: Math.max(0, Math.round(s.hull)) };
}

export function threatClock(s) {
  const sec = threatSeconds(s.fire, s.mission);
  if (!isFinite(sec)) return "--:--";
  return Math.floor(sec / 60) + ":" + String(sec % 60).padStart(2, "0");
}
export { VILLAGE };
