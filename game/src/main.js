// EMBERLINE boot: fixed-step sortie loop, menu, staged shots, sound hooks.
import { makeAudio } from "./audio.js";
import { newSortie, stepSortie } from "./flight.js";
import { makeInput } from "./input.js";
import { render } from "./render.js";
import { SHOT_NAMES, stagedShot } from "./shots.js";

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const params = new URLSearchParams(location.search);
const seed = Number(params.get("seed") || 7);
const shot = params.get("shot");

if (shot && SHOT_NAMES.includes(shot)) {
  render(ctx, stagedShot(shot, seed)); // one deterministic frame, no loop
} else {
  const input = makeInput(canvas);
  const audio = makeAudio();
  let state = newSortie(0, seed);
  let last = performance.now(), acc = 0, wasCurtain = false;

  addEventListener("keydown", (e) => {
    audio.unlock();
    if (e.code === "Digit1" || e.code === "Digit2" || e.code === "Digit3") {
      state = newSortie(Number(e.code.slice(-1)) - 1, seed);
      if (state.phase === "menu") state.phase = "play";
    }
    if (e.code === "Enter" && state.phase !== "play") {
      const idx = state.missionIndex;
      state = newSortie(idx, seed);
      state.phase = "play";
    }
    if (e.code === "KeyR") { const idx = state.missionIndex; state = newSortie(idx, seed); state.phase = "play"; }
    if (e.code === "KeyM") audio.toggleMute();
  });
  canvas.addEventListener("mousedown", () => {
    audio.unlock();
    if (state.phase !== "play") state.phase = "play";
  });

  function frame(now) {
    acc += Math.min(0.1, (now - last) / 1000);
    last = now;
    while (acc >= 1 / 60) {
      const before = state.curtain.length;
      stepSortie(state, input.read(), 1 / 60);
      if (before === 0 && state.curtain.length > 0) audio.drop();
      if (wasCurtain && state.curtain.length === 0) audio.splash();
      wasCurtain = state.curtain.length > 0;
      acc -= 1 / 60;
    }
    audio.update(state.plane.throttle, state.scooping);
    render(ctx, state);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
