// Chase-view renderer: sunset island, fire line, lit instrument strip, HUD.
import { KEYS_HELP, RUNWAY, VIEW_H, VIEW_W, VILLAGE, WIND } from "./config.js";
import { BURNING, BURNT, WET, cellAt, fireCounts, ringTarget } from "./fire.js";
import { headingDeg, threatClock } from "./flight.js";
import { HOUSES, PINES, groundTone, isWater, landHeight } from "./terrain.js";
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
}

function terrainColor(s, x, z, h) {
  if (h < 0.5) {
    const wave = Math.sin(x / 34 + z / 57) + groundTone(x, z);
    return wave > 1.25 ? "#23919b" : wave > 0.55 ? "#17707e" : wave > -0.2 ? "#125e6e" : "#0e4f61";
  }
  const cell = cellAt(s.fire, x, z);
  if (cell && cell.state === BURNING) return "#c33d12";
  if (cell && cell.state === BURNT) return "#241a16";
  if (cell && cell.state === WET) return "#1e4d3a";
  if (Math.hypot(x - VILLAGE.x, z - VILLAGE.z) < 115) return groundTone(x, z) > 0.5 ? "#7d8f4a" : "#6d8142";
  if (h < 3) return "#c9a35f";                       // sand rim
  const t = groundTone(x, z);
  if (h > 42) return t > 0.5 ? "#5d4a3a" : "#52402f"; // high rock
  const band = Math.floor(h / 9) % 3;
  if (band === 2) return t > 0.5 ? "#3a7a3c" : "#326e36";
  if (band === 1) return t > 0.5 ? "#2e6b34" : "#265c2e";
  return t > 0.5 ? "#24582c" : "#1d4c26";
}

function drawTerrain(ctx, s, project) {
  const step = 30, quads = [];
  for (let gx = -720; gx < 720; gx += step) for (let gz = -720; gz < 720; gz += step) {
    const cx = gx + step / 2, cz = gz + step / 2;
    const corners = [[gx, gz], [gx + step, gz], [gx + step, gz + step], [gx, gz + step]]
      .map(([x, z]) => project(x, Math.max(landHeight(x, z), 0), z));
    if (corners.some((c) => !c)) continue;
    const depth = corners.reduce((a, c) => a + c.depth, 0) / 4;
    if (depth > 1250) continue;
    quads.push({ corners, depth, color: terrainColor(s, cx, cz, landHeight(cx, cz)) });
  }
  quads.sort((a, b) => b.depth - a.depth);
  for (const q of quads) {
    ctx.fillStyle = q.color;
    ctx.beginPath();
    q.corners.forEach((c, i) => (i ? ctx.lineTo(c.x, c.y) : ctx.moveTo(c.x, c.y)));
    ctx.closePath(); ctx.fill();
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
    ctx.strokeStyle = "#f4e3bb"; ctx.lineWidth = 2; ctx.setLineDash([10, 8]);
    const a = project(RUNWAY.x - RUNWAY.len / 2 + 8, 11.6, RUNWAY.z);
    const b = project(RUNWAY.x + RUNWAY.len / 2 - 8, 11.6, RUNWAY.z);
    if (a && b) { ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
    ctx.setLineDash([]);
  }
  const houses = HOUSES.map((h) => ({ h, p: project(h.x, landHeight(h.x, h.z), h.z) }))
    .filter((o) => o.p && o.p.depth < 900).sort((a, b) => b.p.depth - a.p.depth);
  for (const { h, p } of houses) {
    const w = Math.max(3, h.w * p.scale), hh = w * 0.62;
    ctx.fillStyle = "#e8d9bd"; ctx.fillRect(p.x - w / 2, p.y - hh, w, hh);
    ctx.fillStyle = h.roof > 0.5 ? "#9c3d2e" : "#6e4a33";
    ctx.beginPath(); ctx.moveTo(p.x - w * 0.62, p.y - hh);
    ctx.lineTo(p.x, p.y - hh * 1.75); ctx.lineTo(p.x + w * 0.62, p.y - hh);
    ctx.closePath(); ctx.fill();
    if (h.lit && w > 7) { ctx.fillStyle = "#ffd977"; ctx.fillRect(p.x - w * 0.16, p.y - hh * 0.62, w * 0.3, hh * 0.34); }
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
      ctx.fillStyle = burnt ? "#17110e" : it.pine.tone > 0.5 ? "#173d22" : "#1d4a28";
      ctx.beginPath();
      ctx.moveTo(it.p.x, it.p.y - hgt);
      ctx.lineTo(it.p.x - hgt * 0.3, it.p.y);
      ctx.lineTo(it.p.x + hgt * 0.3, it.p.y);
      ctx.closePath(); ctx.fill();
    } else {
      const c = it.cell, p = it.p;
      const flick = 0.78 + hash2(c.gx * 31 + Math.floor(s.time * 7), c.gz * 17) * 0.5;
      const hgt = clamp(38 * flick * p.scale, 6, 118);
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
    }
  }
  // Smoke columns: layered pale sprites, readable against the dusk sky.
  const burning = s.fire.cells.filter((c) => c.state === BURNING);
  const stepN = Math.max(1, Math.floor(burning.length / 26));
  for (let i = 0; i < burning.length; i += stepN) {
    const c = burning[i];
    for (let k = 0; k < 4; k++) {
      const rise = ((s.time * 9 + k * 26 + hash2(c.gx, c.gz) * 30) % 104);
      const p = project(c.x + rise * WIND.dx * 0.55, c.y + 22 + rise, c.z + rise * WIND.dz * 0.55);
      if (!p || p.depth > 1100) continue;
      const r = clamp((13 + rise * 0.34) * p.scale, 3, 74);
      ctx.fillStyle = "rgba(226,218,216," + (0.34 - k * 0.055) + ")";
      ctx.beginPath(); ctx.ellipse(p.x, p.y, r, r * 0.62, 0, 0, Math.PI * 2); ctx.fill();
    }
  }
}

function drawRing(ctx, s, project) {
  const ring = ringTarget(s.fire);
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

function drawParticles(ctx, s, project) {
  ctx.fillStyle = "rgba(225,246,255,0.9)";
  for (const q of s.spray) {
    const p = project(q.x, q.y, q.z);
    if (p) { ctx.beginPath(); ctx.arc(p.x, p.y, clamp(2.6 * p.scale, 1, 7), 0, Math.PI * 2); ctx.fill(); }
  }
  // Retardant curtain: pink-red sheet curving down to the ring.
  for (const d of s.curtain) {
    const p = project(d.x, d.y, d.z);
    if (!p) continue;
    ctx.fillStyle = "rgba(244,90,125,0.78)";
    ctx.beginPath(); ctx.arc(p.x, p.y, clamp(5.2 * p.scale, 2, 14), 0, Math.PI * 2); ctx.fill();
  }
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
  for (const c of s.fire.cells) {
    if (c.state === BURNING) { ctx.fillStyle = "#ff6a1a"; ctx.fillRect(mx(c.x) - 2.5, mz(c.z) - 2.5, 5, 5); }
    else if (c.state === BURNT) { ctx.fillStyle = "#241a16"; ctx.fillRect(mx(c.x) - 2.5, mz(c.z) - 2.5, 5, 5); }
  }
  ctx.fillStyle = "#ffd977"; ctx.fillRect(mx(VILLAGE.x) - 3, mz(VILLAGE.z) - 3, 6, 6);
  const ring = ringTarget(s.fire);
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
  ctx.fillText("VILLAGE " + threatClock(s), 894, y + 50);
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
  ctx.fillStyle = "#eaf6ff"; ctx.font = "bold 23px monospace"; ctx.textAlign = "center";
  ctx.fillText("ALT " + Math.round(p.y * 10) + " FT · SPD " + Math.round(p.speed) +
               " KT · HDG " + String(headingDeg(p)).padStart(3, "0") + "°", 1054, 42);
  ctx.fillStyle = "#ffd23e"; ctx.font = "bold 15px monospace";
  ctx.fillText("WIND " + WIND.kt + " KT → VILLAGE", 1054, 62);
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
  ctx.fillText("Scoop the bay. Drop on the ring. Save the village.", VIEW_W / 2, 176);
  ctx.font = "bold 16px monospace";
  const lines = ["1  VILLAGE SHIELD — hold the line", "2  RIVER LINE — two fronts, one river",
                 "3  EMBER DUSK — fast fire, thin light"];
  lines.forEach((line, i) => {
    ctx.fillStyle = i === s.missionIndex ? "#ffd23e" : "#9fd8ff";
    ctx.fillText(line, VIEW_W / 2, 212 + i * 28);
  });
  ctx.fillStyle = "#ffffff"; ctx.font = "bold 19px monospace";
  ctx.fillText("ENTER — FLY", VIEW_W / 2, 318);
}

function resultOverlay(ctx, s) {
  const r = s.result;
  ctx.fillStyle = "rgba(10,8,14,0.58)"; ctx.fillRect(350, 84, 580, 196);
  ctx.strokeStyle = r.won ? "#57d977" : "#ff4d3d"; ctx.lineWidth = 3;
  ctx.strokeRect(350, 84, 580, 196);
  ctx.textAlign = "center";
  ctx.fillStyle = r.won ? "#b9ffc9" : "#ffc4bb"; ctx.font = "bold 42px Georgia, serif";
  ctx.fillText(r.title, VIEW_W / 2, 152);
  ctx.fillStyle = "#eaf6ff"; ctx.font = "bold 21px monospace";
  ctx.fillText(r.savedPct + "% forest saved · " + r.drops + " drops · best accuracy " + r.bestAccuracy + "%", VIEW_W / 2, 196);
  ctx.font = "16px monospace"; ctx.fillStyle = "#cfe8ff";
  ctx.fillText("Hull " + r.hull + "% · " + s.mission.name, VIEW_W / 2, 228);
  ctx.fillStyle = "#ffd23e"; ctx.font = "bold 20px monospace";
  ctx.fillText("ENTER — FLY AGAIN   ·   1/2/3 — SORTIE", VIEW_W / 2, 272);
}

export function render(ctx, s) {
  const project = projector(s);
  sky(ctx, s);
  drawTerrain(ctx, s, project);
  drawRunwayAndVillage(ctx, s, project);
  drawForestAndFire(ctx, s, project);
  drawRing(ctx, s, project);
  drawParticles(ctx, s, project);
  drawPlane(ctx, s);
  hud(ctx, s);
  instrumentStrip(ctx, s);
  if (s.phase === "menu") menuOverlay(ctx, s);
  if (s.phase === "end" && s.result) resultOverlay(ctx, s);
}
export { isWater };
