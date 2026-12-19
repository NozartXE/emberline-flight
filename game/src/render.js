// Chase-view renderer: sunset island, fire line, lit instrument strip, HUD.
import { KEYS_HELP, RUNWAY, VIEW_H, VIEW_W, VILLAGE, WIND, objectivePoint } from "./config.js";
import { BURNING, BURNT, WET, cellAt, fireCounts, ringTarget } from "./fire.js";
import { headingDeg, threatClock } from "./flight.js";
import { HOUSES, PINES, groundTone, isWater, landHeight, riverCenterX } from "./terrain.js";
import { clamp, hash2 } from "./random.js";

const FOCAL = 640, HORIZON = 158;

function projector(s) {
  const p = s.plane;
  const fx = Math.sin(p.heading), fz = Math.cos(p.heading);
  const cam = { x: p.x - fx * 58, z: p.z - fz * 58, y: p.y + 17 };
  const rx = fz, rz = -fx; // right vector
  return function project(x, y, z) {
    const dx = x - cam.x, dz = z - cam.z;
    const depth = dx * fx + dz * fz;
    if (depth < 8) return null;
    const right = dx * rx + dz * rz;
    return {
      x: VIEW_W / 2 + (right / depth) * FOCAL,
      y: HORIZON - ((y - cam.y) / depth) * FOCAL + p.pitch * 90,
      depth, scale: FOCAL / depth,
    };
  };
}

function sky(ctx, s) {
  const g = ctx.createLinearGradient(0, 0, 0, HORIZON + 70);
  g.addColorStop(0, "#2b1b4d"); g.addColorStop(0.45, "#8e2f4f");
  g.addColorStop(0.78, "#e86a33"); g.addColorStop(1, "#f7b733");
  ctx.fillStyle = g; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  // Low sun ahead-left, with a halo the smoke reads against.
  const sunX = 350 - Math.sin(s.plane.heading) * 120;
  const halo = ctx.createRadialGradient(sunX, 132, 4, sunX, 132, 150);
  halo.addColorStop(0, "rgba(255,214,120,0.95)"); halo.addColorStop(0.25, "rgba(255,150,70,0.55)");
  halo.addColorStop(1, "rgba(255,120,60,0)");
  ctx.fillStyle = halo; ctx.fillRect(sunX - 160, -20, 320, 300);
  ctx.fillStyle = "#ffe3a1";
  ctx.beginPath(); ctx.arc(sunX, 132, 26, 0, Math.PI * 2); ctx.fill();
  // Distant ridge silhouettes.
  ctx.fillStyle = "rgba(52,26,58,0.85)";
  ctx.beginPath(); ctx.moveTo(0, HORIZON + 6);
  for (let x = 0; x <= VIEW_W; x += 64)
    ctx.lineTo(x, HORIZON - 12 - hash2(x, 7) * 44);
  ctx.lineTo(VIEW_W, HORIZON + 6); ctx.closePath(); ctx.fill();
  // Sea to the horizon below the ridge line: far terrain quads are culled,
  // and what shows through must be water catching the sunset, not sky.
  const sea = ctx.createLinearGradient(0, HORIZON, 0, VIEW_H);
  sea.addColorStop(0, "#9a5f4a"); sea.addColorStop(0.3, "#3d5a60");
  sea.addColorStop(1, "#0e4f61");
  ctx.fillStyle = sea; ctx.fillRect(0, HORIZON + 4, VIEW_W, VIEW_H - HORIZON - 4);
}

// Terrain is shaded, not slabbed: every quad's colour is its biome base
// mixed by a deterministic grain, lit by slope against the low sun, then
// hazed toward the sunset with distance. All noise is seeded hash — the
// same frame renders byte-identical every time, with zero network.
const SUN = { x: -0.62, y: 0.58, z: -0.34 }; // low in the west, ahead-left

function mix(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function terrainBase(s, x, z, h) {
  const t = groundTone(x, z);
  if (h < 0.5) {
    const depthT = clamp(-h / 16, 0, 1);
    const wave = 0.5 + 0.5 * Math.sin(x / 30 + z / 52 + t * 4);
    return { kind: "water", rgb: mix(mix([38, 148, 152], [14, 79, 97], depthT),
                                     [64, 178, 178], wave * 0.22) };
  }
  const cell = cellAt(s.fire, x, z);
  // Scorched ground is patchy, not a slab: a coarse hash breaks burnt and
  // burning quads into charcoal, umber and ash fields at two scales.
  const patch = hash2(Math.round(x / 57), Math.round(z / 57));
  if (cell && cell.state === BURNING)
    return { kind: "burning", rgb: mix(mix([74, 26, 14], [140, 48, 16], patch), [178, 72, 22], t * 0.45) };
  if (cell && cell.state === BURNT)
    return { kind: "burnt", rgb: mix(mix([12, 9, 8], [44, 32, 22], patch), [72, 60, 48], t * t * 0.45) };
  if (cell && cell.state === WET) return { kind: "wet", rgb: mix([26, 74, 54], [38, 94, 64], t) };
  if (Math.hypot(x - VILLAGE.x, z - VILLAGE.z) < 118) {
    // Patchwork fields around the houses, one tone per field block.
    const field = hash2(Math.round(x / 78), Math.round(z / 78));
    const tones = [[108, 124, 64], [94, 112, 57], [126, 119, 68], [82, 102, 50]];
    return { kind: "field", rgb: mix(tones[Math.floor(field * 4) % 4], [88, 104, 52], t * 0.35) };
  }
  if (h < 3) return { kind: "sand", rgb: mix([201, 163, 95], [176, 138, 76], t) };
  if (h > 42) return { kind: "rock", rgb: mix([93, 74, 58], [118, 94, 70], t) };
  // Green slopes get canopy patches (deep stand / sunlit crowns / dry
  // grass clearings) plus faint contour shading, so a big hillside reads
  // as textured ground instead of one flat green ramp.
  const canopy = hash2(Math.round(x / 83), Math.round(z / 83));
  const band = clamp(h / 46, 0, 1);
  let rgb = mix(mix([23, 58, 31], [44, 102, 50], canopy), [58, 114, 58], band * 0.45);
  if (canopy > 0.84) rgb = mix(rgb, [104, 120, 60], 0.55); // dry clearing
  const contour = 0.965 + 0.05 * Math.sin(h * 0.85 + canopy * 4);
  return { kind: "forest", rgb: rgb.map((v) => v * contour * (0.94 + t * 0.12)) };
}

function drawTerrain(ctx, s, project) {
  const step = 24, N = 60, quads = [];
  // One height grid per frame: corners, centres and slopes all read it.
  const heights = [];
  for (let i = 0; i <= N; i++) {
    heights.push([]);
    for (let j = 0; j <= N; j++)
      heights[i].push(landHeight(-720 + i * step, -720 + j * step));
  }
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const gx = -720 + i * step, gz = -720 + j * step;
    const cx = gx + step / 2, cz = gz + step / 2;
    const hs = [heights[i][j], heights[i + 1][j], heights[i + 1][j + 1], heights[i][j + 1]];
    const corners = [[gx, gz], [gx + step, gz], [gx + step, gz + step], [gx, gz + step]]
      .map(([x, z], k) => project(x, Math.max(hs[k], 0), z));
    if (corners.some((c) => !c)) continue;
    const depth = corners.reduce((a, c) => a + c.depth, 0) / 4;
    if (depth > 1700) continue;
    const h = (hs[0] + hs[1] + hs[2] + hs[3]) / 4;
    const base = terrainBase(s, cx, cz, h);
    // Slope lighting: normal from the height grid against the sun.
    const slopeX = ((heights[Math.min(N, i + 1)][j] - heights[Math.max(0, i - 1)][j]) / (2 * step));
    const slopeZ = ((heights[i][Math.min(N, j + 1)] - heights[i][Math.max(0, j - 1)]) / (2 * step));
    const inv = 1 / Math.hypot(slopeX, 1, slopeZ);
    const diffuse = clamp((-slopeX * SUN.x + SUN.y - slopeZ * SUN.z) * inv, 0, 1);
    const grain = 0.93 + hash2(i * 3 + 1, j * 3 + 7) * 0.14;
    let shade = base.kind === "water" ? 0.94 + diffuse * 0.14 : 0.58 + diffuse * 0.48;
    let rgb = base.rgb.map((v) => v * shade * grain);
    // Aerial perspective: far ground melts into the sunset haze.
    rgb = mix(rgb, [214, 128, 88], clamp((depth - 420) / 2600, 0, 0.4));
    quads.push({ corners, depth, kind: base.kind, h, i, j,
                 color: "rgb(" + rgb.map((v) => Math.round(clamp(v, 0, 255))).join(",") + ")" });
  }
  quads.sort((a, b) => b.depth - a.depth);
  for (const q of quads) {
    ctx.fillStyle = q.color;
    ctx.beginPath();
    q.corners.forEach((c, k) => (k ? ctx.lineTo(c.x, c.y) : ctx.moveTo(c.x, c.y)));
    ctx.closePath(); ctx.fill();
    if (q.depth > 720) continue;
    // Deterministic surface grain inside the quad: sparkle on water, foam
    // at the shoreline, canopy flecks in forest, ash on burnt ground,
    // crop rows in the village fields. Speckles sit at hashed positions.
    const scale = FOCAL / q.depth;
    const at = (u, v) => ({
      x: q.corners[0].x + (q.corners[1].x - q.corners[0].x) * u +
         (q.corners[3].x - q.corners[0].x) * v,
      y: q.corners[0].y + (q.corners[1].y - q.corners[0].y) * u +
         (q.corners[3].y - q.corners[0].y) * v,
    });
    if (q.kind === "field") {
      ctx.strokeStyle = "rgba(58,74,34,0.45)"; ctx.lineWidth = clamp(scale * 0.8, 0.6, 2);
      for (const v of [0.3, 0.62]) {
        const a = at(0.06, v), b = at(0.94, v);
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      }
      continue;
    }
    const flecks = q.kind === "water" ? 4
      : (q.kind === "burnt" || q.kind === "burning") ? (q.depth < 520 ? 10 : 5)
      : q.depth < 430 ? 7 : 3;
    for (let k = 0; k < flecks; k++) {
      const p = at(hash2(q.i * 7 + k, q.j * 5), hash2(q.i * 3, q.j * 11 + k));
      const r = clamp(1.5 * scale, 0.7, 3.4);
      const grain = hash2(q.i * 13 + k, q.j * 17);
      if (q.kind === "water") {
        const foam = q.h > -2.6;
        ctx.fillStyle = foam ? "rgba(240,252,248,0.6)" : "rgba(168,232,226,0.32)";
        ctx.fillRect(p.x - r * 2.2, p.y - r * 0.4, r * 4.4, Math.max(1, r * 0.8));
      } else if (q.kind === "burnt") {
        // Charcoal shards, ash drifts, scorched umber, rare live ember:
        // foreground burnt ground with grain, never an orange slab.
        if (grain < 0.42) {          // charcoal shard, angled
          ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(grain * 6.3);
          ctx.fillStyle = "rgba(8,6,5,0.8)";
          ctx.fillRect(-r * 2.3, -r * 0.55, r * 4.6, r * 1.1); ctx.restore();
        } else if (grain < 0.72) {   // ash drift
          ctx.fillStyle = "rgba(156,144,132,0.48)";
          ctx.beginPath(); ctx.ellipse(p.x, p.y, r * 2.8, r * 0.95, grain * 3, 0, Math.PI * 2); ctx.fill();
        } else if (grain < 0.92) {   // scorched umber patch
          ctx.fillStyle = "rgba(96,58,32,0.55)";
          ctx.beginPath(); ctx.ellipse(p.x, p.y, r * 2.4, r * 1.15, 0, 0, Math.PI * 2); ctx.fill();
        } else {                     // live ember
          ctx.fillStyle = "rgba(255,110,40,0.8)";
          ctx.beginPath(); ctx.arc(p.x, p.y, r * 0.55, 0, Math.PI * 2); ctx.fill();
        }
      } else if (q.kind === "burning") {
        if (grain < 0.45) {          // charred ground between flames
          ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(grain * 6.3);
          ctx.fillStyle = "rgba(20,10,7,0.7)";
          ctx.fillRect(-r * 1.6, -r * 0.4, r * 3.2, r * 0.8); ctx.restore();
        } else if (grain < 0.8) {
          ctx.fillStyle = "rgba(255,150,48,0.6)";
          ctx.beginPath(); ctx.arc(p.x, p.y, r * 0.9, 0, Math.PI * 2); ctx.fill();
        } else {
          ctx.fillStyle = "rgba(255,214,110,0.75)";
          ctx.beginPath(); ctx.arc(p.x, p.y, r * 0.55, 0, Math.PI * 2); ctx.fill();
        }
      } else if (q.kind === "sand" || q.kind === "rock") {
        ctx.fillStyle = "rgba(90,66,40,0.45)";
        ctx.beginPath(); ctx.arc(p.x, p.y, r * 0.8, 0, Math.PI * 2); ctx.fill();
      } else {
        // Canopy cluster: dark crown with a sunlit cap offset west.
        // Size and alpha vary per grain and some flecks skip, so the
        // slope reads as broken canopy, not polka-dot wallpaper.
        if (grain < 0.22) continue;
        const cr = r * (0.75 + grain * 1.25);
        ctx.fillStyle = "rgba(14,40,22," + (0.34 + grain * 0.3) + ")";
        ctx.beginPath(); ctx.arc(p.x, p.y, cr * 1.35, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = grain > 0.8 ? "rgba(150,170,90,0.5)" : "rgba(112,168,92,0.45)";
        ctx.beginPath(); ctx.arc(p.x - cr * 0.55, p.y - cr * 0.4, cr * 0.8, 0, Math.PI * 2); ctx.fill();
      }
    }
  }
}

function drawRunwayAndVillage(ctx, s, project) {
  const rw = [[RUNWAY.x - RUNWAY.len / 2, RUNWAY.z - RUNWAY.wid / 2],
              [RUNWAY.x + RUNWAY.len / 2, RUNWAY.z - RUNWAY.wid / 2],
              [RUNWAY.x + RUNWAY.len / 2, RUNWAY.z + RUNWAY.wid / 2],
              [RUNWAY.x - RUNWAY.len / 2, RUNWAY.z + RUNWAY.wid / 2]]
    .map(([x, z]) => project(x, 11.4, z));
  if (rw.every(Boolean)) {
    ctx.fillStyle = "#8a6b45"; ctx.beginPath();
    rw.forEach((c, i) => (i ? ctx.lineTo(c.x, c.y) : ctx.moveTo(c.x, c.y)));
    ctx.closePath(); ctx.fill();
    // Wheel tracks, threshold bars and amber edge lights: a strip that
    // reads as flown-from, and worth defending on sortie 3.
    ctx.strokeStyle = "rgba(70,50,30,0.55)"; ctx.lineWidth = 2;
    for (const off of [-7, 7]) {
      const a = project(RUNWAY.x - RUNWAY.len / 2 + 6, 11.5, RUNWAY.z + off);
      const b = project(RUNWAY.x + RUNWAY.len / 2 - 6, 11.5, RUNWAY.z + off);
      if (a && b) { ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
    }
    ctx.strokeStyle = "#f4e3bb"; ctx.lineWidth = 2; ctx.setLineDash([10, 8]);
    const a = project(RUNWAY.x - RUNWAY.len / 2 + 8, 11.6, RUNWAY.z);
    const b = project(RUNWAY.x + RUNWAY.len / 2 - 8, 11.6, RUNWAY.z);
    if (a && b) { ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
    ctx.setLineDash([]);
    for (const end of [-1, 1]) for (let k = -2; k <= 2; k++) {
      const t = project(RUNWAY.x + end * (RUNWAY.len / 2 - 10), 11.6, RUNWAY.z + k * 6);
      const u = project(RUNWAY.x + end * (RUNWAY.len / 2 - 24), 11.6, RUNWAY.z + k * 6);
      if (t && u) { ctx.strokeStyle = "#f4e3bb"; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(t.x, t.y); ctx.lineTo(u.x, u.y); ctx.stroke(); }
    }
    for (let k = 0; k <= 8; k++) for (const side of [-1, 1]) {
      const e = project(RUNWAY.x - RUNWAY.len / 2 + k * (RUNWAY.len / 8), 11.8,
                        RUNWAY.z + side * (RUNWAY.wid / 2 + 2));
      if (e) { ctx.fillStyle = "#ffb02e";
        ctx.beginPath(); ctx.arc(e.x, e.y, clamp(1.6 * e.scale, 1, 3.4), 0, Math.PI * 2); ctx.fill(); }
    }
  }
  const houses = HOUSES.map((h) => ({ h, p: project(h.x, landHeight(h.x, h.z), h.z) }))
    .filter((o) => o.p && o.p.depth < 900).sort((a, b) => b.p.depth - a.p.depth);
  const walls = ["#e8d9bd", "#dfc49a", "#e3b7a0", "#d8cfb4"];
  for (const { h, p } of houses) {
    const w = Math.max(3, h.w * p.scale), hh = w * 0.62;
    // Ground shadow, shaded side wall, lit front: houses, not white slabs.
    ctx.fillStyle = "rgba(30,26,20,0.3)";
    ctx.beginPath(); ctx.ellipse(p.x + w * 0.22, p.y + 1, w * 0.62, Math.max(1.4, hh * 0.16), 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#a68d68";
    ctx.beginPath();
    ctx.moveTo(p.x + w / 2, p.y - hh); ctx.lineTo(p.x + w * 0.72, p.y - hh * 0.82);
    ctx.lineTo(p.x + w * 0.72, p.y - hh * 0.18); ctx.lineTo(p.x + w / 2, p.y);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = walls[Math.floor(h.roof * 4) % 4];
    ctx.fillRect(p.x - w / 2, p.y - hh, w, hh);
    ctx.fillStyle = h.roof > 0.5 ? "#9c3d2e" : "#6e4a33";
    ctx.beginPath(); ctx.moveTo(p.x - w * 0.62, p.y - hh);
    ctx.lineTo(p.x, p.y - hh * 1.75); ctx.lineTo(p.x + w * 0.62, p.y - hh);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = "rgba(255,214,150,0.65)"; // sunlit roof slope
    ctx.beginPath(); ctx.moveTo(p.x - w * 0.62, p.y - hh);
    ctx.lineTo(p.x, p.y - hh * 1.75); ctx.lineTo(p.x - w * 0.08, p.y - hh);
    ctx.closePath(); ctx.fill();
    if (w > 7) {
      ctx.fillStyle = "#4a3428"; // door
      ctx.fillRect(p.x - w * 0.07, p.y - hh * 0.52, w * 0.14, hh * 0.52);
      if (h.lit) { ctx.fillStyle = "#ffd977";
        ctx.fillRect(p.x - w * 0.38, p.y - hh * 0.66, w * 0.2, hh * 0.3);
        ctx.fillRect(p.x + w * 0.2, p.y - hh * 0.66, w * 0.2, hh * 0.3); }
    }
  }
}

function drawForestAndFire(ctx, s, project) {
  const items = [];
  for (const pine of PINES) {
    const p = project(pine.x, landHeight(pine.x, pine.z), pine.z);
    if (p && p.depth > 24 && p.depth < 780) items.push({ kind: "pine", pine, p });
  }
  for (const c of s.fire.cells) if (c.state === BURNING) {
    const p = project(c.x, c.y, c.z);
    if (p && p.depth < 1100) items.push({ kind: "fire", cell: c, p });
  }
  items.sort((a, b) => b.p.depth - a.p.depth);
  for (const it of items) {
    if (it.kind === "pine") {
      const cell = cellAt(s.fire, it.pine.x, it.pine.z);
      const burnt = cell && cell.state === BURNT;
      const hgt = clamp(15 * it.pine.s * it.p.scale, 2, 64);
      // Long sunset shadow, trunk, then two canopy tiers: sunlit west face,
      // shaded east face, so the stand has volume instead of flat triangles.
      ctx.fillStyle = "rgba(24,20,16,0.28)";
      ctx.beginPath();
      ctx.ellipse(it.p.x + hgt * 0.34, it.p.y + 1, hgt * 0.42, Math.max(1, hgt * 0.07), 0, 0, Math.PI * 2);
      ctx.fill();
      if (hgt > 9) { ctx.fillStyle = burnt ? "#100c0a" : "#4a3428";
        ctx.fillRect(it.p.x - 1, it.p.y - hgt * 0.16, 2.4, hgt * 0.16); }
      for (const [base, top, wid] of [[0.1, 0.62, 0.34], [0.44, 1, 0.25]]) {
        const yb = it.p.y - hgt * base, yt = it.p.y - hgt * top;
        ctx.fillStyle = burnt ? "#17110e" : it.pine.tone > 0.5 ? "#14351e" : "#173d22";
        ctx.beginPath();
        ctx.moveTo(it.p.x, yt); ctx.lineTo(it.p.x + hgt * wid, yb); ctx.lineTo(it.p.x, yb);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = burnt ? "#241a16" : it.pine.tone > 0.5 ? "#27683a" : "#2e7a42";
        ctx.beginPath();
        ctx.moveTo(it.p.x, yt); ctx.lineTo(it.p.x, yb); ctx.lineTo(it.p.x - hgt * wid, yb);
        ctx.closePath(); ctx.fill();
      }
    } else {
      const c = it.cell, p = it.p;
      const flick = 0.78 + hash2(c.gx * 31 + Math.floor(s.time * 7), c.gz * 17) * 0.5;
      const hgt = clamp(34 * flick * p.scale, 6, 92);
      const wid = clamp(30 * p.scale, 5, 76);
      ctx.fillStyle = "rgba(255,84,20,0.88)";
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - hgt);
      ctx.quadraticCurveTo(p.x + wid * 0.5, p.y - hgt * 0.35, p.x + wid * 0.42, p.y);
      ctx.lineTo(p.x - wid * 0.42, p.y);
      ctx.quadraticCurveTo(p.x - wid * 0.5, p.y - hgt * 0.35, p.x, p.y - hgt);
      ctx.fill();
      ctx.fillStyle = "rgba(255,196,64,0.95)";
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - hgt * 0.62);
      ctx.lineTo(p.x + wid * 0.2, p.y);
      ctx.lineTo(p.x - wid * 0.2, p.y);
      ctx.closePath(); ctx.fill();
      // Ember sparks lifting off the flame, seeded per cell and tick.
      ctx.fillStyle = "rgba(255,170,60,0.9)";
      for (let k = 0; k < 3; k++) {
        const ex = p.x + (hash2(c.gx * 13 + k, c.gz * 7 + Math.floor(s.time * 3)) - 0.5) * wid;
        const ey = p.y - hgt * (0.7 + hash2(c.gx + k, c.gz * 19) * 0.55);
        ctx.beginPath(); ctx.arc(ex, ey, clamp(1.3 * p.scale, 0.7, 2.6), 0, Math.PI * 2); ctx.fill();
      }
    }
  }
  // Smoke columns: soft radial-gradient puffs, layered and leaning with
  // the wind, alpha falling as they rise — a haze over the fire line,
  // never a pale wall covering the middle of the sky.
  const burning = s.fire.cells.filter((c) => c.state === BURNING);
  const stepN = Math.max(1, Math.floor(burning.length / 24));
  for (let i = 0; i < burning.length; i += stepN) {
    const c = burning[i];
    for (let k = 0; k < 5; k++) {
      const rise = ((s.time * 8 + k * 19 + hash2(c.gx, c.gz) * 26) % 92);
      const p = project(c.x + rise * WIND.dx * 0.85, c.y + 20 + rise, c.z + rise * WIND.dz * 0.85);
      if (!p || p.depth > 1100) continue;
      const r = clamp((8 + rise * 0.2) * p.scale, 3, 38);
      const alpha = 0.17 * (1 - rise / 92) * (1 - k * 0.1);
      if (alpha <= 0.01) continue;
      const g = ctx.createRadialGradient(p.x, p.y, r * 0.08, p.x, p.y, r);
      g.addColorStop(0, "rgba(230,220,214," + alpha + ")");
      g.addColorStop(0.6, "rgba(214,198,192," + alpha * 0.55 + ")");
      g.addColorStop(1, "rgba(206,190,186,0)");
      ctx.save(); ctx.translate(p.x, p.y); ctx.scale(1, 0.6); ctx.translate(-p.x, -p.y);
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
  }
}

function drawRing(ctx, s, project) {
  const ring = ringTarget(s.fire, s.mission);
  if (!ring) return;
  ctx.lineWidth = 5;
  for (const [radius, style, width] of [[58, "rgba(255,122,26,0.95)", 6], [44, "rgba(255,214,90,0.95)", 3]]) {
    ctx.strokeStyle = style; ctx.lineWidth = width;
    ctx.beginPath();
    let started = false;
    for (let i = 0; i <= 36; i++) {
      const a = (i / 36) * Math.PI * 2;
      const x = ring.x + Math.cos(a) * radius, z = ring.z + Math.sin(a) * radius;
      const p = project(x, landHeight(x, z) + 3, z);
      if (!p) { started = false; continue; }
      if (!started) { ctx.moveTo(p.x, p.y); started = true; } else ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();
  }
  const top = project(ring.x, ring.y + 92, ring.z);
  const base = project(ring.x, ring.y + 2, ring.z);
  if (top && base) {
    const g = ctx.createLinearGradient(base.x, base.y, top.x, top.y);
    g.addColorStop(0, "rgba(255,150,40,0.5)"); g.addColorStop(1, "rgba(255,150,40,0)");
    ctx.strokeStyle = g; ctx.lineWidth = 7;
    ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(top.x, top.y); ctx.stroke();
  }
}

// Sortie 2's defended line, drawn on the ground: an amber dashed line
// along the east bank. Fire west of it is the job; fire past it is lost.
function drawRiverLine(ctx, s, project) {
  if (s.mission.objective !== "river") return;
  ctx.strokeStyle = "rgba(255,176,46,0.9)"; ctx.lineWidth = 4;
  ctx.setLineDash([16, 11]);
  ctx.beginPath();
  let started = false;
  for (let z = -460; z <= 560; z += 34) {
    const x = riverCenterX(z) + 30;
    const p = project(x, Math.max(landHeight(x, z), 0) + 2.5, z);
    if (!p) { started = false; continue; }
    if (!started) { ctx.moveTo(p.x, p.y); started = true; } else ctx.lineTo(p.x, p.y);
  }
  ctx.stroke(); ctx.setLineDash([]);
}

function drawParticles(ctx, s, project) {
  ctx.fillStyle = "rgba(225,246,255,0.9)";
  for (const q of s.spray) {
    const p = project(q.x, q.y, q.z);
    if (p) { ctx.beginPath(); ctx.arc(p.x, p.y, clamp(2.6 * p.scale, 1, 7), 0, Math.PI * 2); ctx.fill(); }
  }
  // Retardant: hundreds of discrete grains with fall streaks, widening as
  // they drop; landed grains flatten into the pink stain line on the ground.
  // Small, separate, varied — never one translucent blob.
  for (const d of s.curtain) {
    const p = project(d.x, d.y, d.z);
    if (!p) continue;
    const tone = d.tone ?? 0.5;
    const rgb = tone < 0.4 ? "214,58,82" : tone < 0.78 ? "240,98,146" : "255,194,209";
    const r = clamp((d.grain ?? 1) * 1.9 * p.scale, 0.8, 4.2);
    if (d.landed) {
      ctx.fillStyle = "rgba(" + rgb + ",0.55)";
      ctx.beginPath(); ctx.ellipse(p.x, p.y, r * 2.4, r * 0.9, 0, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.strokeStyle = "rgba(" + rgb + ",0.45)";
      ctx.lineWidth = Math.max(0.7, r * 0.8);
      ctx.beginPath(); ctx.moveTo(p.x, p.y - clamp(7 * p.scale, 2, 11)); ctx.lineTo(p.x, p.y); ctx.stroke();
      ctx.fillStyle = "rgba(" + rgb + ",0.92)";
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill();
    }
  }
}

// The aircraft's shadow on water or ground, thrown east by the low sun and
// softening with altitude — the cheapest honest altitude cue there is.
function drawPlaneShadow(ctx, s, project) {
  const p = s.plane;
  const groundY = Math.max(landHeight(p.x, p.z), 0);
  const alt = Math.max(0, p.y - groundY);
  const at = project(p.x + alt * 0.55, groundY + 0.6, p.z + alt * 0.2);
  if (!at) return;
  const fade = clamp(0.4 - alt * 0.0016, 0.1, 0.4);
  const rx = clamp(52 * at.scale, 14, 150), ry = rx * 0.2;
  ctx.fillStyle = "rgba(18,16,24," + fade + ")";
  ctx.beginPath(); ctx.ellipse(at.x, at.y, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(at.x, at.y, rx * 0.24, ry * 2.1, 0, 0, Math.PI * 2); ctx.fill();
}

// The seaplane, rear three-quarter, big in frame: high wing, twin floats,
// radial cowl, spray rails. Drawn vector art, banked with the flight model.
function drawPlane(ctx, s) {
  const p = s.plane;
  const cx = VIEW_W / 2, cy = 292 - p.pitch * 46;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-p.bank * 0.82);
  const W = 356; // wingspan on screen, >18% of frame width
  // shadow of effort: prop blur disc
  ctx.fillStyle = "rgba(20,14,18,0.28)";
  ctx.beginPath(); ctx.ellipse(0, -6, 34, 58, 0, 0, Math.PI * 2); ctx.fill();
  // tailplane + fin
  ctx.fillStyle = "#b33a2b";
  ctx.beginPath(); ctx.moveTo(-72, 34); ctx.lineTo(72, 34); ctx.lineTo(52, 48); ctx.lineTo(-52, 48); ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#d84c33";
  ctx.beginPath(); ctx.moveTo(-7, 40); ctx.lineTo(0, -34); ctx.lineTo(15, 40); ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#f4e3bb"; ctx.fillRect(-2, -22, 7, 20);
  // main wing with dihedral and tip floats
  const wingGrad = ctx.createLinearGradient(-W / 2, 0, W / 2, 0);
  wingGrad.addColorStop(0, "#8e2f26"); wingGrad.addColorStop(0.5, "#e0583a"); wingGrad.addColorStop(1, "#8e2f26");
  ctx.fillStyle = wingGrad;
  ctx.beginPath();
  ctx.moveTo(-W / 2, -34); ctx.lineTo(-30, -14); ctx.lineTo(30, -14); ctx.lineTo(W / 2, -34);
  ctx.lineTo(W / 2 - 8, -12); ctx.lineTo(26, 4); ctx.lineTo(-26, 4); ctx.lineTo(-W / 2 + 8, -12);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#f7b733";
  ctx.fillRect(-W / 2 + 4, -33, 52, 7); ctx.fillRect(W / 2 - 56, -33, 52, 7);
  // struts + twin floats
  ctx.strokeStyle = "#3a2a26"; ctx.lineWidth = 5;
  for (const sx of [-86, 86]) {
    ctx.beginPath(); ctx.moveTo(sx * 0.45, 6); ctx.lineTo(sx, 52); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(sx * 0.2, 22); ctx.lineTo(sx, 52); ctx.stroke();
    ctx.fillStyle = "#274b5c";
    ctx.beginPath(); ctx.ellipse(sx, 62, 52, 13, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#3d7d96";
    ctx.beginPath(); ctx.ellipse(sx, 57, 46, 8, 0, 0, Math.PI * 2); ctx.fill();
  }
  // fuselage, canopy, cowl
  const body = ctx.createLinearGradient(0, -30, 0, 56);
  body.addColorStop(0, "#f2e7d3"); body.addColorStop(0.55, "#d9c8a8"); body.addColorStop(1, "#a68d68");
  ctx.fillStyle = body;
  ctx.beginPath(); ctx.ellipse(0, 16, 34, 52, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#c33d2a"; ctx.fillRect(-34, 24, 68, 13);
  ctx.fillStyle = "#173d4d";
  ctx.beginPath(); ctx.ellipse(0, -12, 21, 24, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "rgba(160,225,255,0.75)";
  ctx.beginPath(); ctx.ellipse(-6, -20, 8, 13, -0.4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#7c2a20";
  ctx.beginPath(); ctx.ellipse(0, -34, 17, 12, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  if (s.scooping) { // hull spray fans either side
    ctx.fillStyle = "rgba(230,248,255,0.85)";
    for (const dir of [-1, 1]) for (let i = 0; i < 26; i++) {
      const t = hash2(i, dir * 3 + Math.floor(s.time * 9));
      const x = cx + dir * (70 + t * 150), y = cy + 66 + t * 26 - hash2(i, 9) * 22;
      ctx.beginPath(); ctx.arc(x, y, 2 + t * 5, 0, Math.PI * 2); ctx.fill();
    }
  }
}

function gauge(ctx, x, y, label, pct, color) {
  ctx.fillStyle = "#0d141c"; ctx.fillRect(x, y, 128, 34);
  ctx.strokeStyle = "#39506a"; ctx.lineWidth = 1; ctx.strokeRect(x, y, 128, 34);
  ctx.fillStyle = "#9fd8ff"; ctx.font = "bold 11px monospace"; ctx.textAlign = "left";
  ctx.fillText(label, x + 7, y + 14);
  ctx.fillStyle = "#1b2a3a"; ctx.fillRect(x + 7, y + 19, 114, 9);
  ctx.fillStyle = color; ctx.fillRect(x + 7, y + 19, 114 * clamp(pct, 0, 1), 9);
  ctx.fillStyle = "#eaf6ff"; ctx.font = "bold 12px monospace"; ctx.textAlign = "right";
  ctx.fillText(Math.round(pct * 100) + "%", x + 121, y + 14);
}

function dial(ctx, x, y, r, label, value, frac) {
  ctx.fillStyle = "#0d141c"; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "#5b7d9e"; ctx.lineWidth = 2; ctx.stroke();
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
    ctx.strokeStyle = "#cfe8ff"; ctx.lineWidth = i % 5 === 0 ? 2.4 : 1.2;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * (r - 7), y + Math.sin(a) * (r - 7));
    ctx.lineTo(x + Math.cos(a) * (r - 2), y + Math.sin(a) * (r - 2));
    ctx.stroke();
  }
  const a = Math.PI * 0.75 + clamp(frac, 0, 1) * Math.PI * 1.5;
  ctx.strokeStyle = "#ffb02e"; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * (r - 9), y + Math.sin(a) * (r - 9)); ctx.stroke();
  ctx.fillStyle = "#eaf6ff"; ctx.font = "bold 11px monospace"; ctx.textAlign = "center";
  ctx.fillText(label, x, y + r - 5);
  ctx.font = "bold 13px monospace"; ctx.fillText(value, x, y + 15);
}

function minimap(ctx, s, x, y, w, h) {
  ctx.fillStyle = "#0d1a24"; ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = "#39506a"; ctx.strokeRect(x, y, w, h);
  const mx = (wx) => x + ((wx + 720) / 1440) * w;
  const mz = (wz) => y + h - ((wz + 720) / 1440) * h;
  ctx.fillStyle = "#146a78"; ctx.fillRect(x, y, w, h);                 // bay all round
  ctx.fillStyle = "#2e6b34"; ctx.beginPath();
  ctx.ellipse(x + w * 0.58, y + h / 2, w * 0.4, h * 0.44, 0, 0, Math.PI * 2); ctx.fill();
  // The river, and on sortie 2 the amber east-bank line that must hold.
  ctx.strokeStyle = "#3fd4c8"; ctx.lineWidth = 2.4; ctx.beginPath();
  for (let z = -560; z <= 560; z += 56) {
    const px = mx(riverCenterX(z)), py = mz(z);
    if (z === -560) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.stroke();
  if (s.mission.objective === "river") {
    ctx.strokeStyle = "#ffb02e"; ctx.lineWidth = 1.8; ctx.setLineDash([4, 3]);
    ctx.beginPath();
    for (let z = -460; z <= 560; z += 56) {
      const px = mx(riverCenterX(z) + 30), py = mz(z);
      if (z === -460) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.stroke(); ctx.setLineDash([]);
  }
  for (const c of s.fire.cells) {
    if (c.state === BURNING) { ctx.fillStyle = "#ff6a1a"; ctx.fillRect(mx(c.x) - 2.5, mz(c.z) - 2.5, 5, 5); }
    else if (c.state === BURNT) { ctx.fillStyle = "#241a16"; ctx.fillRect(mx(c.x) - 2.5, mz(c.z) - 2.5, 5, 5); }
  }
  ctx.fillStyle = "#ffd977"; ctx.fillRect(mx(VILLAGE.x) - 3, mz(VILLAGE.z) - 3, 6, 6);
  ctx.fillStyle = "#c9a35f"; // the strip, sortie 3's objective
  ctx.fillRect(mx(RUNWAY.x - RUNWAY.len / 2), mz(RUNWAY.z) - 2, (RUNWAY.len / 1440) * w, 4);
  const ring = ringTarget(s.fire, s.mission);
  if (ring) { ctx.strokeStyle = "#ff7a1a"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(mx(ring.x), mz(ring.z), 6, 0, Math.PI * 2); ctx.stroke(); }
  ctx.fillStyle = "#ffffff";
  ctx.save(); ctx.translate(mx(s.plane.x), mz(s.plane.z)); ctx.rotate(s.plane.heading);
  ctx.beginPath(); ctx.moveTo(0, -6); ctx.lineTo(4, 5); ctx.lineTo(-4, 5); ctx.closePath(); ctx.fill();
  ctx.restore();
}

function instrumentStrip(ctx, s) {
  const y = VIEW_H - 64;
  ctx.fillStyle = "rgba(8,13,20,0.94)"; ctx.fillRect(0, y, VIEW_W, 64);
  ctx.fillStyle = "#ffb02e"; ctx.fillRect(0, y, VIEW_W, 2);
  gauge(ctx, 14, y + 14, "WATER TANK", s.tank / 100, "#2ea8ff");
  gauge(ctx, 152, y + 14, "FUEL", s.fuel / 100, "#ffd23e");
  gauge(ctx, 290, y + 14, "HULL", s.hull / 100, s.hull < 35 ? "#ff4d3d" : "#57d977");
  dial(ctx, 462, y + 32, 29, "ALT FT", String(Math.round(s.plane.y * 10)), s.plane.y / 240);
  dial(ctx, 528, y + 32, 29, "SPD KT", String(Math.round(s.plane.speed)), s.plane.speed / 140);
  // Compass tape
  const cx = 672;
  ctx.fillStyle = "#0d141c"; ctx.fillRect(cx - 92, y + 12, 184, 40);
  ctx.strokeStyle = "#39506a"; ctx.strokeRect(cx - 92, y + 12, 184, 40);
  const hdg = headingDeg(s.plane);
  ctx.font = "bold 15px monospace"; ctx.textAlign = "center";
  for (let d = -60; d <= 60; d += 15) {
    const v = ((hdg + d) % 360 + 360) % 360;
    const label = v === 0 ? "N" : v === 90 ? "E" : v === 180 ? "S" : v === 270 ? "W" : String(Math.round(v / 10)).padStart(2, "0");
    ctx.fillStyle = d === 0 ? "#ffb02e" : "#9fd8ff";
    ctx.fillText(label, cx + d * 1.45, y + 38);
  }
  ctx.fillStyle = "#ffb02e";
  ctx.beginPath(); ctx.moveTo(cx - 6, y + 12); ctx.lineTo(cx + 6, y + 12); ctx.lineTo(cx, y + 21); ctx.closePath(); ctx.fill();
  const counts = fireCounts(s.fire);
  ctx.textAlign = "left"; ctx.fillStyle = "#9fd8ff"; ctx.font = "bold 12px monospace";
  ctx.fillText("FOREST SAVED", 778, y + 26);
  ctx.fillStyle = "#eaf6ff"; ctx.font = "bold 24px monospace";
  ctx.fillText(counts.savedPct + "%", 778, y + 52);
  ctx.fillStyle = "#ff9a5c"; ctx.font = "bold 12px monospace";
  ctx.fillText("BURNING " + counts.burning + " · DROPS " + s.drops, 894, y + 26);
  ctx.fillStyle = "#eaf6ff"; ctx.font = "bold 15px monospace";
  ctx.fillText(objectivePoint(s.mission).label + " " + threatClock(s), 894, y + 50);
  minimap(ctx, s, 1066, y + 7, 200, 50);
}

function hud(ctx, s) {
  ctx.textAlign = "left";
  ctx.fillStyle = "rgba(8,10,18,0.55)"; ctx.fillRect(14, 12, 252, 56);
  ctx.fillStyle = "#ffd9a0"; ctx.font = "bold 27px Georgia, serif";
  ctx.fillText("EMBERLINE", 26, 42);
  ctx.fillStyle = "#cfe8ff"; ctx.font = "bold 13px monospace";
  ctx.fillText(s.mission.name + " · SORTIE " + s.mission.id + "/3", 26, 61);
  const p = s.plane;
  ctx.fillStyle = "rgba(8,10,18,0.62)"; ctx.fillRect(842, 12, 424, 56);
  ctx.fillStyle = "#eaf6ff";
  ctx.font = "bold " + (p.y >= 100 ? 20 : 23) + "px monospace"; // 4-digit ALT must not clip HDG
  ctx.textAlign = "center";
  ctx.fillText("ALT " + Math.round(p.y * 10) + " FT · SPD " + Math.round(p.speed) +
               " KT · HDG " + String(headingDeg(p)).padStart(3, "0") + "°", 1054, 42);
  ctx.fillStyle = "#ffd23e"; ctx.font = "bold 15px monospace";
  ctx.fillText("WIND " + WIND.kt + " KT → " + objectivePoint(s.mission).label, 1054, 62);
  if (s.bannerFor > 0 && s.banner) {
    ctx.fillStyle = "rgba(60,16,8,0.72)"; ctx.fillRect(340, 78, 600, 42);
    ctx.strokeStyle = "#ff7a1a"; ctx.lineWidth = 2; ctx.strokeRect(340, 78, 600, 42);
    ctx.fillStyle = "#ffe3a1"; ctx.font = "bold 27px monospace";
    ctx.fillText(s.banner, VIEW_W / 2, 108);
  } else if (s.phase === "play") {
    ctx.fillStyle = "rgba(8,10,18,0.5)"; ctx.fillRect(390, 80, 500, 32);
    ctx.fillStyle = "#eaf6ff"; ctx.font = "bold 17px monospace";
    ctx.fillText(s.scooping ? "SCOOP — TANK " + Math.round(s.tank) + "%" : s.message, VIEW_W / 2, 102);
  }
  ctx.fillStyle = "rgba(8,10,18,0.45)"; ctx.fillRect(14, VIEW_H - 92, 560, 22);
  ctx.fillStyle = "#cfe8ff"; ctx.font = "13px monospace"; ctx.textAlign = "left";
  ctx.fillText(KEYS_HELP, 22, VIEW_H - 77);
}

function menuOverlay(ctx, s) {
  ctx.fillStyle = "rgba(10,6,14,0.58)"; ctx.fillRect(300, 86, 680, 252);
  ctx.strokeStyle = "#ffb02e"; ctx.lineWidth = 2; ctx.strokeRect(300, 86, 680, 252);
  ctx.textAlign = "center";
  ctx.fillStyle = "#ffe3a1"; ctx.font = "bold 52px Georgia, serif";
  ctx.fillText("EMBERLINE", VIEW_W / 2, 146);
  ctx.fillStyle = "#eaf6ff"; ctx.font = "17px monospace";
  ctx.fillText("Scoop the bay. Drop on the ring. Hold the line.", VIEW_W / 2, 176);
  ctx.font = "bold 16px monospace";
  const lines = ["1  VILLAGE SHIELD — hold the line before the houses",
                 "2  RIVER LINE — fire must not cross the river",
                 "3  RUNWAY WATCH — keep the dirt strip open"];
  lines.forEach((line, i) => {
    ctx.fillStyle = i === s.missionIndex ? "#ffd23e" : "#9fd8ff";
    ctx.fillText(line, VIEW_W / 2, 212 + i * 28);
  });
  ctx.fillStyle = "#ffffff"; ctx.font = "bold 19px monospace";
  ctx.fillText("ENTER — FLY", VIEW_W / 2, 318);
}

function resultOverlay(ctx, s) {
  // Compact panel high in the frame: the aircraft stays fully visible
  // below it — the result never covers the machine that earned it.
  const r = s.result;
  ctx.fillStyle = "rgba(10,8,14,0.72)"; ctx.fillRect(360, 56, 560, 148);
  ctx.strokeStyle = r.won ? "#57d977" : "#ff4d3d"; ctx.lineWidth = 3;
  ctx.strokeRect(360, 56, 560, 148);
  ctx.textAlign = "center";
  ctx.fillStyle = r.won ? "#b9ffc9" : "#ffc4bb"; ctx.font = "bold 38px Georgia, serif";
  ctx.fillText(r.title, VIEW_W / 2, 108);
  ctx.fillStyle = "#eaf6ff"; ctx.font = "bold 19px monospace";
  ctx.fillText(r.savedPct + "% saved · " + r.drops + " drops · accuracy " + r.bestAccuracy + "%", VIEW_W / 2, 140);
  ctx.font = "15px monospace"; ctx.fillStyle = "#cfe8ff";
  ctx.fillText("Hull " + r.hull + "% · " + s.mission.name, VIEW_W / 2, 164);
  ctx.fillStyle = "#ffd23e"; ctx.font = "bold 18px monospace";
  ctx.fillText("ENTER — FLY AGAIN   ·   1/2/3 — SORTIE", VIEW_W / 2, 192);
}

export function render(ctx, s) {
  const project = projector(s);
  sky(ctx, s);
  drawTerrain(ctx, s, project);
  drawRunwayAndVillage(ctx, s, project);
  drawForestAndFire(ctx, s, project);
  drawRiverLine(ctx, s, project);
  drawRing(ctx, s, project);
  drawParticles(ctx, s, project);
  drawPlaneShadow(ctx, s, project);
  drawPlane(ctx, s);
  hud(ctx, s);
  instrumentStrip(ctx, s);
  if (s.phase === "menu") menuOverlay(ctx, s);
  if (s.phase === "end" && s.result) resultOverlay(ctx, s);
}
export { isWater };
