// ============================================================
// PICTURES PAGE
// Pick a painting (or load your own), then:
//   - "Hear the whole picture"  plays it as music (Scan, Mood or Fingerprint)
//   - "Explore"                 plays only the colors under your finger, mouse or arrow keys
// The sound rules live in engine.js. This file only connects them to the page.
// ============================================================

// ---------- 1) The gallery ----------
// To add a painting: put the image file in the images folder and add a line here.
// "words" is the written description: it is shown on the page and read aloud on request.
const PAINTINGS = [
  {
    file: "images/starry-night.jpg",
    title: "The Starry Night",
    artist: "Vincent van Gogh",
    year: "1889",
    place: "Museum of Modern Art, New York",
    words: "A swirling night sky over a quiet village. Deep blues fill most of the picture, with bright yellow stars and a glowing crescent moon. A tall, dark cypress tree rises on the left like a flame.",
  },
  {
    file: "images/water-lilies.jpg",
    title: "Water Lilies",
    artist: "Claude Monet",
    year: "c. 1914-17",
    place: "",
    words: "A pond seen up close, with no horizon. Soft, loose brushstrokes of blue, green and violet make up the water, with water lilies floating on the surface.",
  },
  {
    file: "images/great-wave.jpg",
    title: "The Great Wave off Kanagawa",
    artist: "Katsushika Hokusai",
    year: "c. 1831",
    place: "Woodblock print, Japan",
    words: "A huge blue wave curls over three small fishing boats, its foam spreading like claws. Far away, a small snow-capped Mount Fuji sits under a pale sky. The colors are deep blue and cream.",
  },
  {
    file: "images/the-kiss.jpg",
    title: "The Kiss",
    artist: "Gustav Klimt",
    year: "1907-08",
    place: "Belvedere, Vienna",
    words: "Two lovers embrace on a patch of flowers. Their robes are covered in gold patterns, squares on his and circles and flowers on hers, against a shimmering gold background.",
  },
  {
    file: "images/pearl-earring.jpg",
    title: "Girl with a Pearl Earring",
    artist: "Johannes Vermeer",
    year: "c. 1665",
    place: "Mauritshuis, The Hague",
    words: "A young woman in a blue and yellow turban looks back over her shoulder at the viewer. A large pearl earring glints below her ear, against a plain, dark background.",
  },
];

const STYLE_HELP = {
  raw: "Scan plays the picture from left to right, exactly as it is.",
  mood: "Mood composes a calm piece from the picture's main colors, brightness and warmth.",
  fingerprint: "Fingerprint writes a new melody that follows the note pattern found in the picture.",
};
const STYLE_NAMES = { raw: "Scan", mood: "Mood", fingerprint: "Fingerprint" };

// ---------- 2) Page elements ----------
const stageBox      = document.querySelector(".stage-box");
const preview       = document.getElementById("preview");
const playhead      = document.getElementById("playhead");
const explorer      = document.getElementById("explorer");
const cursor        = document.getElementById("cursor");
const thumbsBox     = document.getElementById("thumbs");
const titleEl       = document.getElementById("title");
const bylineEl      = document.getElementById("byline");
const wholeBtn      = document.getElementById("whole-btn");
const wholeLabel    = document.getElementById("whole-label");
const exploreBtn    = document.getElementById("explore-btn");
const statusText    = document.getElementById("status");
const timeText      = document.getElementById("time");
const progressBar   = document.getElementById("progress");
const styleHelp     = document.getElementById("style-help");
const lengthInput   = document.getElementById("length");
const lengthOut     = document.getElementById("length-out");
const detailSelect  = document.getElementById("detail");
const variationRow  = document.getElementById("variation-row");
const variationBtn  = document.getElementById("variation-btn");
const variationOut  = document.getElementById("variation-out");
const wordsEl       = document.getElementById("words");
const speakBtn      = document.getElementById("speak-btn");
const chipsEl       = document.getElementById("chips");
const creditEl      = document.getElementById("credit");

const pctx = preview.getContext("2d");

// ---------- 3) State ----------
let audio = null;            // synths, created on the first button press
let analysis = null;         // numbers measured from the current picture
let features = null;         // summary used by the mood engine
let fingerprint = null;      // note statistics used by the fingerprint version
let variation = 0;           // changes the random choices in Mood and Fingerprint
let activePart = null;       // the scheduled notes that are playing now
let activeMode = null;       // "raw" | "mood" | "fingerprint" | null
let playLength = 0;
let playSteps = 0;
let playBands = 4;
let lastStep = -1;
let frameId = null;
let loadToken = 0;           // makes sure only the latest picture click wins
let currentIndex = -1;

const explore = { on: false, x: 0.5, y: 0.5, lastKey: null, lastAnnounce: 0 };

// ============================================================
// AUDIO
// ============================================================
async function ensureAudio() {
  if (audio) return true;
  if (typeof Tone === "undefined") {
    setStatus("Sound could not load. Check your internet connection and reload the page.");
    return false;
  }
  await Tone.start();   // allowed now, because the visitor just pressed a button

  audio = createAudio();   // see audio.js
  return true;
}

function setStatus(text) {
  statusText.textContent = text;
}

function currentStyle() {
  return document.querySelector('input[name="style"]:checked').value;
}

// ============================================================
// WHOLE PICTURE PLAYBACK
// ============================================================
async function toggleWhole() {
  if (!analysis) return;
  if (activeMode) {
    stopAll("Stopped.");
    return;
  }
  if (!(await ensureAudio())) return;
  startPlayback(currentStyle());
}

function startPlayback(mode) {
  stopPlayback();
  setExplore(false);

  playLength = Number(lengthInput.value);
  playBands = Number(detailSelect.value);
  playSteps = Math.max(1, Math.round(playLength / STEP_SECONDS));
  lastStep = -1;

  let events;
  if (mode === "raw") events = buildRawEvents(analysis, playLength, playBands);
  else if (mode === "mood") events = buildMoodEvents(features, playLength, variation);
  else events = buildFingerprintEvents(features, fingerprint, playLength, variation);

  // Tone.Part plays each event at its time and calls our function for it
  activePart = new Tone.Part((time, ev) => {
    audio[ev.voice].triggerAttackRelease(ev.note, ev.dur, time, ev.vel);
  }, events);
  activePart.start(0);
  Tone.Transport.start("+0.1");

  activeMode = mode;
  playhead.hidden = mode !== "raw";
  setStatus("Playing: " + STYLE_NAMES[mode]);
  updateButtons();
  tick();
}

function stopPlayback() {
  if (frameId) cancelAnimationFrame(frameId);
  frameId = null;
  if (activePart) {
    activePart.dispose();
    activePart = null;
  }
  if (typeof Tone !== "undefined") Tone.Transport.stop();
  if (audio) {
    audio.lead.releaseAll();
    audio.pad.releaseAll();
    audio.bass.triggerRelease();
  }
  activeMode = null;
  playhead.hidden = true;
  progressBar.value = 0;
  timeText.textContent = "";
  renderChips([]);
  updateButtons();
}

// Stops everything that makes sound: playback, Explore and speech
function stopAll(message) {
  const wasExploring = explore.on;
  stopPlayback();
  setExplore(false);
  stopSpeech();
  if (wasExploring) exploreBtn.focus();
  setStatus(message || "Stopped.");
}

// Runs on every screen frame while playing: moves the progress bar and the line
function tick() {
  const t = Tone.Transport.seconds;
  const fraction = Math.min(1, t / playLength);
  progressBar.value = fraction;
  playhead.style.left = fraction * 100 + "%";
  timeText.textContent = Math.min(Math.floor(t), playLength) + " / " + playLength + " s";

  // Raw scan: show which notes are sounding under the line
  if (activeMode === "raw") {
    const step = Math.min(playSteps - 1, Math.floor(t / STEP_SECONDS));
    if (step >= 0 && step !== lastStep) {
      lastStep = step;
      const column = scanColumn(analysis, step, playSteps, playBands);
      const items = [];
      column.forEach((sound, band) => {
        if (sound) items.push({ ...sound, note: NOTES[sound.degree] + octaveForBand(band, playBands) });
      });
      renderChips(items);
    }
  }

  if (t > playLength + TAIL_SECONDS) {
    stopPlayback();
    setStatus("Finished. Press the button to hear it again.");
    return;
  }
  frameId = requestAnimationFrame(tick);
}

function updateButtons() {
  const playing = activeMode !== null;
  wholeBtn.setAttribute("aria-pressed", playing ? "true" : "false");
  wholeLabel.textContent = playing ? "Stop" : "Hear the whole picture";
  exploreBtn.setAttribute("aria-pressed", explore.on ? "true" : "false");
}

// Little pills that show the colors and notes sounding right now (visual only)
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

// ============================================================
// EXPLORE (pointer, finger and arrow keys)
// ============================================================
async function toggleExplore() {
  if (!analysis) return;
  if (explore.on) {
    stopAll("Explore stopped.");
    return;
  }
  if (!(await ensureAudio())) return;
  stopPlayback();
  setExplore(true);
  explorer.focus();
  setStatus("Explore is on. Move over the picture, or use the arrow keys.");
  exploreAt(explore.x, explore.y, true, false);
}

function setExplore(on) {
  explore.on = on;
  explorer.hidden = !on;
  explore.lastKey = null;
  if (!on) {
    if (audio) audio.pick.releaseAll();
    renderChips([]);
  }
  updateButtons();
}

function clamp01(v) {
  return Math.min(1, Math.max(0, v));
}

// Play and describe the spot (x, y) of the picture. x and y are fractions from 0 to 1.
// force = play even if the note has not changed (used for arrow keys)
function exploreAt(x, y, force, announce = true) {
  explore.x = clamp01(x);
  explore.y = clamp01(y);
  cursor.style.left = explore.x * 100 + "%";
  cursor.style.top = explore.y * 100 + "%";

  const sound = soundAtPoint(analysis, explore.x, explore.y);
  const key = sound.silent ? "silent:" + sound.label : sound.note;
  const changed = key !== explore.lastKey;
  explore.lastKey = key;
  if (!changed && !force) return;

  let text;
  if (sound.silent) {
    text = "Silence (" + sound.label + ")";
    renderChips([]);
  } else {
    audio.pick.triggerAttackRelease(sound.note, 0.5, undefined, 0.25 + 0.5 * sound.velocity);
    text = colorName(sound.hue, sound.sat, sound.light) + " \u2192 " + sound.note + ", " + pitchWord(sound.octave);
    renderChips([sound]);
  }

  // Do not flood the screen reader: announce at most about four times a second
  const now = performance.now();
  if (announce && (force || now - explore.lastAnnounce > 250)) {
    explore.lastAnnounce = now;
    setStatus(text);
  }
}

function pointerToFraction(event) {
  const rect = explorer.getBoundingClientRect();
  return { x: (event.clientX - rect.left) / rect.width, y: (event.clientY - rect.top) / rect.height };
}

explorer.addEventListener("pointermove", (event) => {
  const p = pointerToFraction(event);
  exploreAt(p.x, p.y, false);
});

explorer.addEventListener("pointerdown", (event) => {
  const p = pointerToFraction(event);
  exploreAt(p.x, p.y, true);
});

explorer.addEventListener("keydown", (event) => {
  const step = event.shiftKey ? 0.12 : 0.04;
  let x = explore.x;
  let y = explore.y;
  if (event.key === "ArrowLeft") x -= step;
  else if (event.key === "ArrowRight") x += step;
  else if (event.key === "ArrowUp") y -= step;
  else if (event.key === "ArrowDown") y += step;
  else return;
  event.preventDefault();
  exploreAt(x, y, true);
});

// ============================================================
// LOADING PICTURES
// ============================================================
function setImage(drawable, srcW, srcH) {
  stopAll("");

  // Show the picture, scaled to fit the stage
  const maxW = Math.min(780, stageBox.clientWidth || 780);
  const maxH = 520;
  const shown = Math.min(maxW / srcW, maxH / srcH);
  const displayW = Math.round(srcW * shown);
  preview.style.width = displayW + "px";

  const backing = Math.min(1, (displayW * 2) / srcW);   // 2x for sharp screens, never bigger than the file
  preview.width = Math.max(1, Math.round(srcW * backing));
  preview.height = Math.max(1, Math.round(srcH * backing));
  pctx.fillStyle = "#ffffff";   // white first, so transparent PNGs look right
  pctx.fillRect(0, 0, preview.width, preview.height);
  pctx.drawImage(drawable, 0, 0, preview.width, preview.height);

  // Shrink a copy for analysis
  const aw = SCAN_WIDTH;
  const ah = Math.max(1, Math.round((srcH / srcW) * aw));
  const small = document.createElement("canvas");
  small.width = aw;
  small.height = ah;
  const sctx = small.getContext("2d", { willReadFrequently: true });
  sctx.drawImage(preview, 0, 0, aw, ah);

  try {
    analysis = analyse(sctx.getImageData(0, 0, aw, ah), aw, ah);
  } catch (error) {
    // Happens when the page is opened by double-clicking the file instead of through Live Server
    analysis = null;
    setStatus("The browser blocked reading this picture. Open the page with Live Server (or from the published site), not by double-clicking the file.");
    return false;
  }
  features = computeFeatures(analysis);
  fingerprint = buildFingerprint(analysis);
  explore.lastKey = null;
  return true;
}

function showPainting(index) {
  currentIndex = index;
  [...thumbsBox.querySelectorAll(".thumb")].forEach((btn, i) => {
    btn.setAttribute("aria-pressed", i === index ? "true" : "false");
  });

  const painting = PAINTINGS[index];
  const token = ++loadToken;
  setStatus("Loading " + painting.title + "...");

  const img = new Image();
  img.onload = () => {
    if (token !== loadToken) return;   // a newer click already replaced this one
    if (!setImage(img, img.naturalWidth, img.naturalHeight)) return;

    const byline = painting.artist + ", " + painting.year;
    titleEl.textContent = painting.title;
    bylineEl.textContent = byline;
    preview.setAttribute("aria-label", painting.title + " by " + painting.artist + ". Description below.");
    wordsEl.textContent = painting.words;
    creditEl.textContent = painting.title + ": " + painting.artist + ", " + painting.year +
      (painting.place ? ", " + painting.place : "") + ". Public domain. Image from Wikimedia Commons.";
    setStatus("Ready. Press a button to hear the picture.");
  };
  img.onerror = () => {
    if (token !== loadToken) return;
    setStatus("Could not load " + painting.file + ". Check that the file is in the same folder as this page.");
  };
  img.src = painting.file;
}

function buildGallery() {
  PAINTINGS.forEach((painting, index) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "thumb";
    btn.setAttribute("aria-pressed", "false");

    const img = document.createElement("img");
    img.src = painting.file;
    img.alt = "";            // the button's text already names the painting
    img.loading = "lazy";

    const label = document.createElement("span");
    label.textContent = painting.title;

    btn.append(img, label);
    btn.addEventListener("click", () => showPainting(index));
    thumbsBox.append(btn);
  });

  // "Load your own": a file picker styled like a thumbnail
  const own = document.createElement("label");
  own.className = "own";
  own.append(document.createTextNode("Load your own"));
  const input = document.createElement("input");
  input.type = "file";
  input.accept = "image/*";
  own.append(input);
  thumbsBox.append(own);

  input.addEventListener("change", () => {
    const file = input.files[0];
    if (!file) return;

    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      loadToken++;
      currentIndex = -1;
      thumbsBox.querySelectorAll(".thumb").forEach((btn) => btn.setAttribute("aria-pressed", "false"));
      if (setImage(img, img.naturalWidth, img.naturalHeight)) {
        titleEl.textContent = "Your picture";
        bylineEl.textContent = file.name;
        preview.setAttribute("aria-label", "Your own picture, " + file.name);
        wordsEl.textContent = describeFeatures(features);
        creditEl.textContent = "";
        setStatus("Ready. Press a button to hear your picture.");
      }
      URL.revokeObjectURL(url);
    };
    img.onerror = () => {
      setStatus("That file could not be loaded as a picture.");
      URL.revokeObjectURL(url);
    };
    img.src = url;
  });
}

// ============================================================
// READ THE DESCRIPTION ALOUD
// ============================================================
function stopSpeech() {
  if ("speechSynthesis" in window) window.speechSynthesis.cancel();
  speakBtn.setAttribute("aria-pressed", "false");
}

speakBtn.addEventListener("click", () => {
  if (!("speechSynthesis" in window)) return;
  if (speakBtn.getAttribute("aria-pressed") === "true") {
    stopSpeech();
    return;
  }
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(titleEl.textContent + ". " + wordsEl.textContent);
  utterance.lang = "en-US";
  utterance.onend = () => speakBtn.setAttribute("aria-pressed", "false");
  speakBtn.setAttribute("aria-pressed", "true");
  window.speechSynthesis.speak(utterance);
});

if (!("speechSynthesis" in window)) speakBtn.hidden = true;

// ============================================================
// SETTINGS AND KEYBOARD
// ============================================================
wholeBtn.addEventListener("click", toggleWhole);
exploreBtn.addEventListener("click", toggleExplore);

lengthInput.addEventListener("input", () => {
  lengthOut.textContent = lengthInput.value + " s";
});

variationBtn.addEventListener("click", () => {
  variation++;
  variationOut.textContent = "Variation " + variation;
});

function updateStyleUI() {
  const style = currentStyle();
  styleHelp.textContent = STYLE_HELP[style];
  variationRow.hidden = style === "raw";
  detailSelect.disabled = style !== "raw";   // detail only changes the scan
}
document.querySelectorAll('input[name="style"]').forEach((radio) => {
  radio.addEventListener("change", updateStyleUI);
});

// Shortcuts: H = hear the whole picture, E = explore, Esc = stop all sound
document.addEventListener("keydown", (event) => {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  // Do not steal letters while someone is typing or choosing from a list
  const tag = event.target.tagName;
  const pickers = ["radio", "checkbox", "range", "file", "button"];   // these inputs do not take typed text
  if (tag === "TEXTAREA" || tag === "SELECT") return;
  if (tag === "INPUT" && !pickers.includes(event.target.type)) return;

  const key = event.key.toLowerCase();
  if (key === "h") toggleWhole();
  else if (key === "e") toggleExplore();
  else if (event.key === "Escape") stopAll("Stopped.");
});

// ---------- Start ----------
buildGallery();
updateStyleUI();
showPainting(0);
