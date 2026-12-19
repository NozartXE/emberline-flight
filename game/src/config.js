// EMBERLINE tuning: one island, three sorties, one fire line to hold.
export const VIEW_W = 1280;
export const VIEW_H = 480;
export const WORLD = 720;               // island plane half-extent, metres
export const CELL = 38;                 // forest fire-grid cell size
export const VILLAGE = { x: 348, z: -36 };
export const RUNWAY = { x: 150, z: -292, len: 260, wid: 34 };
export const WIND = { kt: 12, dx: 0.86, dz: 0.51 }; // blows toward the village
export const MISSIONS = [
  { id: 1, name: "VILLAGE SHIELD", fireX: 96, fireZ: 60, spreadEvery: 2.6, fuel: 100, blurb: "Hold the line before the village" },
  { id: 2, name: "RIVER LINE", fireX: 30, fireZ: -150, spreadEvery: 2.1, fuel: 86, blurb: "Two fronts, one river to scoop" },
  { id: 3, name: "EMBER DUSK", fireX: 170, fireZ: 150, spreadEvery: 1.7, fuel: 74, blurb: "Fast fire, thin light, no slack" },
];
export const KEYS_HELP = "W/S pitch · A/D bank · SHIFT/CTRL throttle · SPACE drop · mouse steers · click drops";
