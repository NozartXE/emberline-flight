// Procedural island: teal bay west, a river, pine forest, village, dirt strip.
import { RUNWAY, VILLAGE } from "./config.js";
import { hash2, makeRng } from "./random.js";

export function riverCenterX(z) { return -40 + 90 * Math.sin(z / 210); }

export function landHeight(x, z) {
  const d = Math.hypot(x - 120, z) / 640;              // island falloff
  let h = 64 * Math.max(0, 1 - d * d) - 14;
  h += 16 * Math.sin(x / 150 + 1.7) * Math.cos(z / 180);
  h += 9 * Math.sin((x + z) / 90);
  const river = Math.abs(x - riverCenterX(z));
  if (river < 46) h = Math.min(h, -3 + river / 9);      // carve the river
  if (x < -210) h = Math.min(h, -6 + (x + 210) / 60);   // the bay
  const dv = Math.hypot(x - VILLAGE.x, z - VILLAGE.z);
  if (dv < 130) h = h * (dv / 130) + 13 * (1 - dv / 130); // flatten village bench
  if (Math.abs(z - RUNWAY.z) < 60 && Math.abs(x - RUNWAY.x) < 190) h = Math.min(h, 11);
  return h;
}
export const isWater = (x, z) => landHeight(x, z) < 0.5;
export function isForest(x, z) {
  if (isWater(x, z) || x < -120) return false;
  if (Math.hypot(x - VILLAGE.x, z - VILLAGE.z) < 105) return false;
  if (Math.abs(z - RUNWAY.z) < 42 && Math.abs(x - RUNWAY.x) < RUNWAY.len / 2 + 24) return false;
  return landHeight(x, z) > 3;
}
// Deterministic pine stand: fixed seed, never reshuffled between frames.
export const PINES = (() => {
  const rng = makeRng(20261219);
  const out = [];
  for (let i = 0; i < 2600 && out.length < 1500; i++) {
    const x = -140 + rng() * 800, z = -560 + rng() * 1120;
    if (isForest(x, z)) out.push({ x, z, s: 0.75 + rng() * 0.7, tone: rng() });
  }
  return out;
})();
export const HOUSES = (() => {
  const rng = makeRng(4242);
  const out = [];
  for (let i = 0; i < 26; i++) {
    const a = rng() * Math.PI * 2, r = 18 + rng() * 78;
    out.push({ x: VILLAGE.x + Math.cos(a) * r, z: VILLAGE.z + Math.sin(a) * r * 0.72,
               w: 13 + rng() * 9, roof: rng(), lit: rng() > 0.35 });
  }
  return out;
})();
export function groundTone(x, z) { return hash2(Math.round(x / 40), Math.round(z / 40)); }
