// Keyboard + mouse: WASD/arrows fly, SHIFT/CTRL throttle, SPACE/click drops.
export function makeInput(canvas) {
  const keys = new Set();
  const mouse = { x: 0.5, y: 0.5, active: false, clicked: false };
  addEventListener("keydown", (e) => {
    if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) e.preventDefault();
    keys.add(e.code);
  });
  addEventListener("keyup", (e) => keys.delete(e.code));
  canvas.addEventListener("mousemove", (e) => {
    const r = canvas.getBoundingClientRect();
    mouse.x = (e.clientX - r.left) / r.width;
    mouse.y = (e.clientY - r.top) / r.height;
    mouse.active = true;
  });
  canvas.addEventListener("mousedown", () => { mouse.clicked = true; });
  return {
    keys, mouse,
    read() {
      let bank = 0, pitch = 0, throttle = 0;
      if (keys.has("KeyA") || keys.has("ArrowLeft")) bank -= 1;
      if (keys.has("KeyD") || keys.has("ArrowRight")) bank += 1;
      if (keys.has("KeyW") || keys.has("ArrowUp")) pitch += 1;
      if (keys.has("KeyS") || keys.has("ArrowDown")) pitch -= 1;
      if (keys.has("ShiftLeft") || keys.has("ShiftRight") || keys.has("Equal")) throttle += 1;
      if (keys.has("ControlLeft") || keys.has("ControlRight") || keys.has("Minus")) throttle -= 1;
      if (mouse.active && !bank && !pitch) {
        bank = Math.max(-1, Math.min(1, (mouse.x - 0.5) * 2.4));
        pitch = Math.max(-1, Math.min(1, (0.46 - mouse.y) * 2.2));
        if (Math.abs(bank) < 0.08) bank = 0;
        if (Math.abs(pitch) < 0.08) pitch = 0;
      }
      const drop = keys.has("Space") || mouse.clicked;
      mouse.clicked = false;
      if (keys.has("Space")) keys.delete("Space");
      return { bank, pitch, throttle, drop };
    },
  };
}
