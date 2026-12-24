// ============================================================
// DRAW PAGE
// Draw with a mouse, finger or the keyboard. The color you pick decides the note:
//   hue -> one of 5 notes, saturation -> loudness, height on the canvas -> octave.
//   "Listen while drawing" plays the note under your pen as you draw.
//   "Hear the whole picture" plays the finished drawing as a left-to-right scan.
// The sound rules live in engine.js, the synths in audio.js.
// ============================================================

const CANVAS_W = 780;
const CANVAS_H = 520;
const WHOLE_LENGTH = 20;        // seconds for "Hear the whole picture"
const WHOLE_BANDS = 4;          // rows (voices) in the scan
const SATURATION = 0.75;        // swatches are vivid; the Shade slider changes lightness
const NOTE_GAP_MS = 160;        // while drawing, a new note at most this often
const UNDO_LIMIT = 10;

// ---------- Page elements ----------
const paper      = document.getElementById("paper");
const stage      = document.getElementById("stage");
const playhead   = document.getElementById("playhead");
const cursorEl   = document.getElementById("cursor");
const swatchBox  = document.getElementById("swatches");
const undoBtn    = document.getElementById("undo-btn");
const clearBtn   = document.getElementById("clear-btn");
const listenBtn  = document.getElementById("listen-btn");
const wholeBtn   = document.getElementById("whole-btn");
const wholeLabel = document.getElementById("whole-label");
const statusText = document.getElementById("status");
const timeText   = document.getElementById("time");
const progressBar = document.getElementById("progress");
const shadeInput = document.getElementById("shade");
const shadeOut   = document.getElementById("shade-out");
const brushInput = document.getElementById("brush");
const brushOut   = document.getElementById("brush-out");
const soundsEl   = document.getElementById("sounds");
const chipsEl    = document.getElementById("chips");

paper.width = CANVAS_W;
paper.height = CANVAS_H;
const ctx = paper.getContext("2d", { willReadFrequently: true });
ctx.lineCap = "round";
ctx.lineJoin = "round";

// ---------- State ----------
let audio = null;
let hueIndex = 9;               // Violet
let listenOn = true;
let undoStack = [];

const pen = { down: false, x: 0, y: 0, lastNoteAt: 0, lastNote: null };   // x, y in canvas pixels
const kb = { x: 0.5, y: 0.5, active: false };                              // fractions 0..1

// whole-picture playback
let analysis = null;
let activePart = null;
let playing = false;
let playSteps = 0;
let lastStep = -1;
let frameId = null;

clearCanvas(false);

// ============================================================
// AUDIO
// ============================================================
async function ensureAudio() {
  if (audio) return true;
  if (typeof Tone === "undefined") {
    setStatus("Sound could not load. Check your internet connection and reload the page.");
    return false;
  }
  await Tone.start();   // allowed because it runs inside a click, touch or key press
  audio = createAudio();
  return true;
}

function setStatus(text) {
  statusText.textContent = text;
}

// ============================================================
// COLOR
// ============================================================
function currentColor() {
  const shade = Number(shadeInput.value);          // 0 = light, 100 = dark
  const l = 0.8 - 0.0055 * shade;
  const h = hueIndex * 30;
  return { h, s: SATURATION, l };
}

function cssColor(c) {
  return "hsl(" + c.h + ", " + Math.round(c.s * 100) + "%, " + Math.round(c.l * 100) + "%)";
}

function shadeWord() {
  const v = Number(shadeInput.value);
  return v < 34 ? "light" : v < 67 ? "medium" : "dark";
}

// The note under the pen at a height yFrac (0 = top, 1 = bottom)
function noteFor(yFrac) {
  const c = currentColor();
  const sound = colorToSound(c.h, c.s, c.l);
  const octave = yFrac < 1 / 3 ? 5 : yFrac < 2 / 3 ? 4 : 3;
  if (!sound) return null;
  return { ...sound, hue: c.h, sat: c.s, light: c.l, octave, note: NOTES[sound.degree] + octave };
}

function updateColorInfo() {
  const c = currentColor();
  const sound = colorToSound(c.h, c.s, c.l);
  const name = colorName(c.h, c.s, c.l);
  const note = sound ? NOTES[sound.degree] : "none";
  const loudness = c.l > 0.75 ? "Pale, so it sounds soft." : "Clear and steady.";
  soundsEl.textContent = name + " \u2192 " + note + ". " + loudness + " White is silent.";
  shadeOut.textContent = shadeWord();
}

function buildSwatches() {
  COLOR_NAMES.forEach((name, i) => {
    const label = document.createElement("label");
    label.className = "swatch";

    const input = document.createElement("input");
    input.type = "radio";
    input.name = "color";
    input.value = String(i);
    input.checked = i === hueIndex;
    input.setAttribute("aria-label", name);

    const dot = document.createElement("span");
    dot.className = "dot-big";
    dot.style.background = "hsl(" + i * 30 + ", " + Math.round(SATURATION * 100) + "%, 55%)";
    dot.setAttribute("aria-hidden", "true");

    input.addEventListener("change", () => {
      hueIndex = i;
      updateColorInfo();
      setStatus(name + " selected.");
    });
    label.append(input, dot);
    swatchBox.append(label);
  });
}

// Swatch dots follow the Shade slider so what you see is what you draw
function refreshSwatchDots() {
  const l = Math.round(currentColor().l * 100);
  swatchBox.querySelectorAll(".dot-big").forEach((dot, i) => {
    dot.style.background = "hsl(" + i * 30 + ", " + Math.round(SATURATION * 100) + "%, " + l + "%)";
  });
}

// ============================================================
// DRAWING
// ============================================================
function pushUndo() {
  undoStack.push(ctx.getImageData(0, 0, CANVAS_W, CANVAS_H));
  if (undoStack.length > UNDO_LIMIT) undoStack.shift();
  undoBtn.disabled = false;
}

function clearCanvas(keepUndo) {
  if (keepUndo) pushUndo();
  ctx.fillStyle = "#fffdf8";
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
}

function strokeStyle() {
  const size = Number(brushInput.value);
  ctx.strokeStyle = cssColor(currentColor());
  ctx.fillStyle = cssColor(currentColor());
  ctx.lineWidth = size;
  return size;
}

function dotAt(x, y) {
  const size = strokeStyle();
  ctx.beginPath();
  ctx.arc(x, y, size / 2, 0, Math.PI * 2);
  ctx.fill();
}

function lineTo(x, y) {
  strokeStyle();
  ctx.beginPath();
  ctx.moveTo(pen.x, pen.y);
  ctx.lineTo(x, y);
  ctx.stroke();
  pen.x = x;
  pen.y = y;
}

// Play the note under the pen (if "Listen while drawing" is on)
function soundAt(y, force) {
  if (!listenOn || !audio) return null;
  const n = noteFor(y / CANVAS_H);
  if (!n) { renderChips([]); return null; }
  const now = performance.now();
  if (force || now - pen.lastNoteAt > NOTE_GAP_MS) {
    audio.pick.triggerAttackRelease(n.note, 0.35, undefined, 0.25 + 0.5 * n.velocity);
    pen.lastNoteAt = now;
  }
  pen.lastNote = n.note;
  renderChips([n]);
  return n;
}

function pointerPos(event) {
  const rect = paper.getBoundingClientRect();
  return {
    x: ((event.clientX - rect.left) / rect.width) * CANVAS_W,
    y: ((event.clientY - rect.top) / rect.height) * CANVAS_H,
  };
}

paper.addEventListener("pointerdown", async (event) => {
  if (event.button !== undefined && event.button > 0) return;
  stopWhole();
  paper.setPointerCapture(event.pointerId);
  if (listenOn) await ensureAudio();
  const p = pointerPos(event);
  pushUndo();
  pen.down = true;
  pen.x = p.x;
  pen.y = p.y;
  dotAt(p.x, p.y);
  soundAt(p.y, true);
});

paper.addEventListener("pointermove", (event) => {
  if (!pen.down) return;
  const p = pointerPos(event);
  lineTo(p.x, p.y);
  soundAt(p.y, false);
});

function endStroke() {
  if (!pen.down) return;
  pen.down = false;
  if (audio) audio.pick.releaseAll();
  renderChips([]);
}
function endPointerStroke() {
  if (!pen.down) return;
  endStroke();
  setStatus(listenOn ? "Listening while you draw." : "Drawing. Listening is off.");
}
paper.addEventListener("pointerup", endPointerStroke);
paper.addEventListener("pointercancel", endPointerStroke);

// ---------- Keyboard drawing ----------
// Arrow keys move a ring over the canvas. Space puts the pen down or up.
// With the pen down, every move draws a line, just like dragging a mouse.
function kbPixel() {
  return { x: kb.x * CANVAS_W, y: kb.y * CANVAS_H };
}

function placeCursor() {
  cursorEl.style.left = kb.x * 100 + "%";
  cursorEl.style.top = kb.y * 100 + "%";
  cursorEl.classList.toggle("down", pen.down && kb.active);
}

let kbDown = false;   // true while the keyboard pen is down

async function kbSetPen(down) {
  if (down === kbDown) return;
  if (down) {
    stopWhole();
    if (listenOn) await ensureAudio();
    const p = kbPixel();
    pushUndo();
    kbDown = true;
    pen.down = true;
    pen.x = p.x;
    pen.y = p.y;
    dotAt(p.x, p.y);
    const n = soundAt(p.y, true);
    setStatus("Pen down. " + (n ? colorName(n.hue, n.sat, n.light) + " \u2192 " + n.note + ", " + pitchWord(n.octave) : "Silent color."));
  } else {
    kbDown = false;
    endStroke();
    setStatus("Pen up.");
  }
  placeCursor();
}

paper.addEventListener("keydown", (event) => {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const step = event.shiftKey ? 0.1 : 0.03;
  let dx = 0;
  let dy = 0;
  if (event.key === "ArrowLeft") dx = -step;
  else if (event.key === "ArrowRight") dx = step;
  else if (event.key === "ArrowUp") dy = -step;
  else if (event.key === "ArrowDown") dy = step;
  else if (event.key === " " || event.key === "Enter") {
    event.preventDefault();
    kbSetPen(!kbDown);
    return;
  } else return;

  event.preventDefault();
  kb.x = Math.min(1, Math.max(0, kb.x + dx));
  kb.y = Math.min(1, Math.max(0, kb.y + dy));
  const p = kbPixel();
  if (kbDown) {
    lineTo(p.x, p.y);
    const n = soundAt(p.y, true);
    setStatus(n ? colorName(n.hue, n.sat, n.light) + " \u2192 " + n.note + ", " + pitchWord(n.octave) : "Silent color.");
  } else {
    const yFrac = kb.y;
    setStatus("Pen up. " + (yFrac < 1 / 3 ? "High" : yFrac < 2 / 3 ? "Middle" : "Low") + " on the canvas.");
  }
  placeCursor();
});

paper.addEventListener("focus", () => {
  kb.active = true;
  cursorEl.hidden = false;
  placeCursor();
});
paper.addEventListener("blur", () => {
  kb.active = false;
  cursorEl.hidden = true;
  if (kbDown) { kbDown = false; endStroke(); }
});

// ============================================================
// UNDO AND CLEAR
// ============================================================
undoBtn.addEventListener("click", () => {
  const snapshot = undoStack.pop();
  if (!snapshot) return;
  stopWhole();
  ctx.putImageData(snapshot, 0, 0);
  undoBtn.disabled = undoStack.length === 0;
  setStatus("Undone.");
});

clearBtn.addEventListener("click", () => {
  stopWhole();
  clearCanvas(true);
  setStatus("Canvas cleared. Undo brings it back.");
});

// ============================================================
// WHOLE PICTURE (scan, left to right)
// ============================================================
function measureCanvas() {
  const aw = SCAN_WIDTH;
  const ah = Math.max(1, Math.round((CANVAS_H / CANVAS_W) * aw));
  const small = document.createElement("canvas");
  small.width = aw;
  small.height = ah;
  const sctx = small.getContext("2d", { willReadFrequently: true });
  sctx.drawImage(paper, 0, 0, aw, ah);
  return analyse(sctx.getImageData(0, 0, aw, ah), aw, ah);
}

async function toggleWhole() {
  if (playing) { stopAll("Stopped."); return; }
  analysis = measureCanvas();
  if (!analysis.degree.some((d) => d >= 0)) {
    setStatus("The canvas is empty or only white and grey, so there is nothing to hear yet. Draw something first.");
    return;
  }
  if (!(await ensureAudio())) return;
  startWhole();
}

function startWhole() {
  stopWhole();
  playSteps = Math.max(1, Math.round(WHOLE_LENGTH / STEP_SECONDS));
  lastStep = -1;
  const events = buildRawEvents(analysis, WHOLE_LENGTH, WHOLE_BANDS);
  activePart = new Tone.Part((time, ev) => {
    audio[ev.voice].triggerAttackRelease(ev.note, ev.dur, time, ev.vel);
  }, events);
  activePart.start(0);
  Tone.Transport.start("+0.1");

  playing = true;
  playhead.hidden = false;
  setStatus("Playing the whole picture.");
  updateButtons();
  tick();
}

function stopWhole() {
  if (frameId) cancelAnimationFrame(frameId);
  frameId = null;
  if (activePart) { activePart.dispose(); activePart = null; }
  if (typeof Tone !== "undefined") Tone.Transport.stop();
  if (audio) {
    audio.lead.releaseAll();
    audio.pad.releaseAll();
    audio.bass.triggerRelease();
  }
  playing = false;
  playhead.hidden = true;
  progressBar.value = 0;
  timeText.textContent = "";
  renderChips([]);
  updateButtons();
}

function stopAll(message) {
  endStroke();
  stopWhole();
  setStatus(message || "Stopped.");
}

function tick() {
  const t = Tone.Transport.seconds;
  const fraction = Math.min(1, t / WHOLE_LENGTH);
  progressBar.value = fraction;
  playhead.style.left = fraction * 100 + "%";
  timeText.textContent = Math.min(Math.floor(t), WHOLE_LENGTH) + " / " + WHOLE_LENGTH + " s";

  const step = Math.min(playSteps - 1, Math.floor(t / STEP_SECONDS));
  if (step >= 0 && step !== lastStep) {
    lastStep = step;
    const items = [];
    scanColumn(analysis, step, playSteps, WHOLE_BANDS).forEach((sound, band) => {
      if (sound) items.push({ ...sound, note: NOTES[sound.degree] + octaveForBand(band, WHOLE_BANDS) });
    });
    renderChips(items);
  }

  if (t > WHOLE_LENGTH + TAIL_SECONDS) {
    stopWhole();
    setStatus("Finished. Press the button to hear it again.");
    return;
  }
  frameId = requestAnimationFrame(tick);
}

// ============================================================
// BUTTONS, SLIDERS AND SHORTCUTS
// ============================================================
function updateButtons() {
  wholeBtn.setAttribute("aria-pressed", playing ? "true" : "false");
  wholeLabel.textContent = playing ? "Stop" : "Hear the whole picture";
  listenBtn.setAttribute("aria-pressed", listenOn ? "true" : "false");
  listenBtn.textContent = "Listen while drawing: " + (listenOn ? "on" : "off");
}

function renderChips(items) {
  chipsEl.replaceChildren();
  const seen = new Set();
  for (const item of items) {
    if (seen.has(item.note) || seen.size >= 4) continue;
    seen.add(item.note);
    const chip = document.createElement("span");
    chip.className = "chip";
    const dot = document.createElement("span");
    dot.className = "dot";
    dot.style.background = "hsl(" + Math.round(item.hue) + ", " + Math.round(item.sat * 100) + "%, " + Math.round(item.light * 100) + "%)";
    chip.append(dot, document.createTextNode(colorName(item.hue, item.sat, item.light) + " \u2192 " + item.note));
    chipsEl.append(chip);
  }
}

listenBtn.addEventListener("click", async () => {
  listenOn = !listenOn;
  if (listenOn) await ensureAudio();
  else if (audio) audio.pick.releaseAll();
  updateButtons();
  setStatus(listenOn ? "Listening while you draw." : "Listening is off. You can still hear the whole picture.");
});

wholeBtn.addEventListener("click", toggleWhole);

shadeInput.addEventListener("input", () => {
  updateColorInfo();
  refreshSwatchDots();
});
brushInput.addEventListener("input", () => {
  brushOut.textContent = brushInput.value;
});

// Shortcuts: H = hear the whole picture, Esc = stop all sound.
// Space and arrows belong to the canvas, so nothing else uses them.
document.addEventListener("keydown", (event) => {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const tag = event.target.tagName;
  const pickers = ["radio", "checkbox", "range", "file", "button"];
  if (tag === "TEXTAREA" || tag === "SELECT") return;
  if (tag === "INPUT" && !pickers.includes(event.target.type)) return;

  if (event.key.toLowerCase() === "h") toggleWhole();
  else if (event.key === "Escape") stopAll("Stopped.");
});

// ---------- Start ----------
buildSwatches();
refreshSwatchDots();
updateColorInfo();
updateButtons();
undoBtn.disabled = true;
