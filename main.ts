// EMBERLINE hand-in program: copies game/ and screenshots/ to the output
// directory and writes dossier.json with the kit's buildDossier. Fixed caps,
// sorted file order, no clock and no randomness: two runs are byte-identical.
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDossier } from "./vendor/makefun-game.ts";

const root = dirname(fileURLToPath(import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR || "/output";

const CAPS = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 48 * 1024 * 1024,
  game_path_max_bytes: 1000,
};

function listFiles(dir: string): string[] {
  const found: string[] = [];
  const walk = (d: string): void => {
    for (const name of readdirSync(d).sort()) {
      const full = join(d, name);
      if (statSync(full).isDirectory()) walk(full);
      else found.push(relative(dir, full));
    }
  };
  walk(dir);
  return found.sort();
}

function copyTree(from: string, to: string): void {
  for (const rel of listFiles(from)) {
    const dest = join(to, rel);
    mkdirSync(dirname(dest), { recursive: true });
    copyFileSync(join(from, rel), dest);
  }
}

for (const part of ["game", "screenshots"]) {
  const src = join(root, part);
  if (!existsSync(src)) throw new Error("missing " + part + "/ beside main.ts");
  const dest = join(out, part);
  rmSync(dest, { recursive: true, force: true });
  mkdirSync(dest, { recursive: true });
  copyTree(src, dest);
}

mkdirSync(out, { recursive: true });
const dossier = buildDossier(out, CAPS);
writeFileSync(join(out, "dossier.json"), dossier);
console.log("EMBERLINE: game/ + screenshots/ copied, dossier.json " + dossier.length + " bytes");
