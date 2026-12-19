// EMBERLINE tuning: one island, three sorties, three things worth saving.
// Sortie 1 defends the village. Sortie 2 is a river defence: the fire
// starts on the west bank and the wind carries embers across the water —
// if it takes hold on the east bank the whole island side is lost.
// Sortie 3 defends the dirt strip: losing it loses the day (no strip, no
// refuel, no way home) even if the village never burns.
export const VIEW_W = 1280;
export const VIEW_H = 480;
export const WORLD = 720;               // island plane half-extent, metres
export const CELL = 38;                 // forest fire-grid cell size
export const VILLAGE = { x: 348, z: -36 };
export const RUNWAY = { x: 150, z: -292, len: 260, wid: 34 };
export const WIND = { kt: 12, dx: 0.86, dz: 0.51 }; // blows toward the village
export const MISSIONS = [
  { id: 1, name: "VILLAGE SHIELD", objective: "village", fireX: 96, fireZ: 60,
    spreadEvery: 7.5, fuel: 100, blurb: "Hold the line before the village" },
  { id: 2, name: "RIVER LINE", objective: "river", fireX: -64, fireZ: 235,
    spreadEvery: 6.4, fuel: 86, blurb: "West-bank fire — it must not cross the river" },
  { id: 3, name: "RUNWAY WATCH", objective: "runway", fireX: 60, fireZ: -458,
    spreadEvery: 5.6, fuel: 74, blurb: "Fire marching on the strip — keep it open" },
];
// The point the ring defends and the threat clock counts down to.
// rate = observed front speed (m/s) from idle-sortie sims across seeds, so
// the threat clock the pilot reads matches how fast the fire really arrives.
export function objectivePoint(mission) {
  if (mission.objective === "runway")
    return { x: RUNWAY.x, z: RUNWAY.z, label: "RUNWAY", buffer: 62, rate: 0.95 };
  if (mission.objective === "river")
    // The defended line is the east bank itself (river centre + 30 m);
    // fire.js measures ring and threat against that line, not a point.
    return { x: 74, z: 235, label: "RIVER", buffer: 30, rate: 1.1 };
  return { x: VILLAGE.x, z: VILLAGE.z, label: "VILLAGE", buffer: 105, rate: 1.3 };
}
export const KEYS_HELP = "W/S pitch · A/D bank · SHIFT/CTRL throttle · SPACE drop · mouse steers · click drops";
