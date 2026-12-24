// ============================================================
// SONGS PAGE: a song becomes a picture
// 1) The file is decoded in the browser (it is never uploaded).
// 2) The song is cut into COLUMNS slices. Each slice is analysed with an FFT
//    to find its strongest pitches.
// 3) Every pitch is painted with the SAME rule the rest of the app uses, backwards:
//      pitch name  -> one of the 5 notes (C D E G A) -> color family
//      loudness    -> how vivid the color is
//      pitch height-> height on the picture
//      time        -> left to right
// ============================================================

const COLUMNS = 320;           // slices across the picture
const WINDOW = 8192;           // samples per analysis (power of 2)
const MIDI_LOW = 48;           // C3: lowest pitch we look for
const MIDI_HIGH = 96;          // C7
const MAX_PEAKS = 3;           // strongest notes painted per slice
const MAX_FILE_MB = 80;
const PLOT_LEFT = 104;          // left margin of the picture, holds the captions
const PLOT_RIGHT = 10;
const ART_W = 1200;
const ART_H = 600;

// Nearest of the five notes for each of the 12 pitch names (C, C#, D, ... B)
// 0 = C, 1 = D, 2 = E, 3 = G, 4 = A
const PITCH_TO_DEGREE = [0, 0, 1, 1, 2, 2, 3, 3, 3, 4, 4, 0];

// ---------- Page elements ----------
const art        = document.getElementById("art");
const playhead   = document.getElementById("playhead");
const playerBox  = document.getElementById("player-box");
const player     = document.getElementById("player");
const fileInput  = document.getElementById("file");
const saveBtn    = document.getElementById("save-btn");
const statusText = document.getElementById("status");
const timeText   = document.getElementById("time");
const progressBar = document.getElementById("progress");
const wordsEl    = document.getElementById("words");
const keyEl      = document.getElementById("key");

art.width = ART_W;
art.height = ART_H;
const ctx = art.getContext("2d");

let audioUrl = null;
let frameId = null;
let runToken = 0;              // makes sure only the latest file wins

function setStatus(text) { statusText.textContent = text; }

// ============================================================
// FFT (radix-2). Small and fast enough for a few hundred windows.
// ============================================================
const FFT = (() => {
  const n = WINDOW;
  const bits = Math.log2(n);
  const rev = new Uint32Array(n);
  for (let i = 0; i < n; i++) {
    let r = 0;
    for (let b = 0; b < bits; b++) if (i & (1 << b)) r |= 1 << (bits - 1 - b);
    rev[i] = r;
  }
  const cos = new Float64Array(n / 2);
  const sin = new Float64Array(n / 2);
  for (let i = 0; i < n / 2; i++) {
    cos[i] = Math.cos((2 * Math.PI * i) / n);
    sin[i] = -Math.sin((2 * Math.PI * i) / n);
  }
  const hann = new Float64Array(n);
  for (let i = 0; i < n; i++) hann[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1));

  // re and im hold the signal; after the call they hold the spectrum
  function run(re, im) {
    for (let i = 0; i < n; i++) {
      const j = rev[i];
      if (j > i) {
        let t = re[i]; re[i] = re[j]; re[j] = t;
        t = im[i]; im[i] = im[j]; im[j] = t;
      }
    }
    for (let size = 2; size <= n; size <<= 1) {
      const half = size >> 1;
      const step = n / size;
      for (let start = 0; start < n; start += size) {
        for (let k = 0, w = 0; k < half; k++, w += step) {
          const a = start + k;
          const b = a + half;
          const tr = re[b] * cos[w] - im[b] * sin[w];
          const ti = re[b] * sin[w] + im[b] * cos[w];
          re[b] = re[a] - tr; im[b] = im[a] - ti;
          re[a] += tr; im[a] += ti;
        }
      }
    }
  }
  return { run, hann };
})();

// ============================================================
// ANALYSIS
// ============================================================
// For each pitch (MIDI number) find which FFT bins belong to it
function buildPitchBins(sampleRate) {
  const bins = [];
  for (let m = MIDI_LOW; m <= MIDI_HIGH; m++) {
    const f = 440 * Math.pow(2, (m - 69) / 12);
    const lo = Math.ceil((f * Math.pow(2, -0.5 / 12) * WINDOW) / sampleRate);
    const hi = Math.floor((f * Math.pow(2, 0.5 / 12) * WINDOW) / sampleRate);
    const mid = Math.round((f * WINDOW) / sampleRate);
    bins.push(hi >= lo ? [lo, hi] : [mid, mid]);
  }
  return bins;
}

async function analyseSong(buffer, token) {
  const sr = buffer.sampleRate;
  const channels = [];
  for (let c = 0; c < buffer.numberOfChannels; c++) channels.push(buffer.getChannelData(c));
  const length = buffer.length;
  const pitchBins = buildPitchBins(sr);
  const re = new Float64Array(WINDOW);
  const im = new Float64Array(WINDOW);
  const rawColumns = [];

  for (let c = 0; c < COLUMNS; c++) {
    if (token !== runToken) return null;                    // a newer file replaced this one
    const center = Math.floor(((c + 0.5) / COLUMNS) * length);
    const start = center - WINDOW / 2;
    let sumSq = 0;
    for (let i = 0; i < WINDOW; i++) {
      const idx = start + i;
      let s = 0;
      if (idx >= 0 && idx < length) {
        for (let ch = 0; ch < channels.length; ch++) s += channels[ch][idx];
        s /= channels.length;
      }
      sumSq += s * s;
      re[i] = s * FFT.hann[i];
      im[i] = 0;
    }
    FFT.run(re, im);

    const energy = new Float64Array(pitchBins.length);
    for (let p = 0; p < pitchBins.length; p++) {
      let best = 0;
      for (let k = pitchBins[p][0]; k <= pitchBins[p][1]; k++) {
        const mag = Math.hypot(re[k], im[k]);
        if (mag > best) best = mag;
      }
      energy[p] = best;
    }
    rawColumns.push({ energy, rms: Math.sqrt(sumSq / WINDOW) });

    if (c % 8 === 7) {                                      // let the page breathe, show progress
      progressBar.value = (c + 1) / COLUMNS;
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }
  progressBar.value = 1;

  // Normalise against the loudest moments of the whole song
  let maxEnergy = 0;
  let maxRms = 0;
  for (const col of rawColumns) {
    maxRms = Math.max(maxRms, col.rms);
    for (let p = 0; p < col.energy.length; p++) maxEnergy = Math.max(maxEnergy, col.energy[p]);
  }
  if (maxEnergy === 0) return { columns: [], duration: buffer.duration, rhythm: null };

  const columns = rawColumns.map((col) => {
    const e = col.energy;
    let colMax = 0;
    for (let p = 0; p < e.length; p++) colMax = Math.max(colMax, e[p]);
    const notes = [];
    if (colMax >= 0.04 * maxEnergy) {                       // below this the slice counts as silence
      for (let p = 0; p < e.length; p++) {
        const below = p > 0 ? e[p - 1] : 0;
        const above = p < e.length - 1 ? e[p + 1] : 0;
        if (e[p] > below && e[p] >= above && e[p] >= 0.3 * colMax) {
          notes.push({ midi: MIDI_LOW + p, strength: e[p] / maxEnergy });
        }
      }
      notes.sort((a, b) => b.strength - a.strength);
      notes.length = Math.min(notes.length, MAX_PEAKS);
    }
    return { notes, loudness: maxRms ? col.rms / maxRms : 0 };
  });
  return { columns, duration: buffer.duration, rhythm: computeRhythm(buffer) };
}


// ============================================================
// RHYTHM: onsets (where new sounds start) and a tempo guess
// Works on the loudness envelope, so it does not need the pitch analysis.
// ============================================================
function computeRhythm(buffer) {
  const sr = buffer.sampleRate;
  const chans = [];
  for (let c = 0; c < buffer.numberOfChannels; c++) chans.push(buffer.getChannelData(c));
  const hop = 512;
  const win = 1024;
  const frames = Math.floor((buffer.length - win) / hop);
  if (frames < 100) return null;

  const env = new Float32Array(frames);
  for (let f = 0; f < frames; f++) {
    let sum = 0;
    const start = f * hop;
    for (let i = 0; i < win; i += 2) {
      let v = 0;
      for (let c = 0; c < chans.length; c++) v += chans[c][start + i];
      v /= chans.length;
      sum += v * v;
    }
    env[f] = Math.sqrt(sum / (win / 2));
  }

  // Flux = how much louder it got since the last frame (a new sound starting)
  const flux = new Float32Array(frames);
  let fluxMax = 0;
  let fluxSum = 0;
  for (let f = 1; f < frames; f++) {
    flux[f] = Math.max(0, env[f] - env[f - 1]);
    fluxSum += flux[f];
    if (flux[f] > fluxMax) fluxMax = flux[f];
  }
  if (fluxMax === 0) return null;
  const fluxMean = fluxSum / frames;
  let varSum = 0;
  for (let f = 1; f < frames; f++) varSum += (flux[f] - fluxMean) * (flux[f] - fluxMean);
  const threshold = fluxMean + 1.2 * Math.sqrt(varSum / frames);

  // Onsets: peaks of the flux above the threshold. Count them per picture column.
  const perColumn = new Float32Array(COLUMNS);
  const framesPerColumn = frames / COLUMNS;
  let onsetTotal = 0;
  for (let f = 1; f < frames - 1; f++) {
    if (flux[f] > threshold && flux[f] >= flux[f - 1] && flux[f] >= flux[f + 1]) {
      perColumn[Math.min(COLUMNS - 1, Math.floor(f / framesPerColumn))] += 1;
      onsetTotal++;
    }
  }
  let colMax = 0;
  for (let c = 0; c < COLUMNS; c++) colMax = Math.max(colMax, perColumn[c]);
  const activity = Array.from(perColumn, (v) => (colMax ? v / colMax : 0));

  // Tempo: which spacing between beats repeats the most (autocorrelation of the flux)
  const fps = sr / hop;
  const lagMin = Math.floor((60 / 180) * fps);
  const lagMax = Math.ceil((60 / 60) * fps);
  let best = 0;
  let bestLag = 0;
  let sumR = 0;
  let count = 0;
  for (let lag = lagMin; lag <= lagMax; lag++) {
    let r = 0;
    for (let f = 0; f + lag < frames; f++) r += flux[f] * flux[f + lag];
    r /= frames - lag;
    sumR += r;
    count++;
    if (r > best) { best = r; bestLag = lag; }
  }
  // If half that spacing is almost as strong, the real beat is the faster one
  const rAt = (lag) => {
    let r = 0;
    for (let f = 0; f + lag < frames; f++) r += flux[f] * flux[f + lag];
    return r / (frames - lag);
  };
  const half = Math.round(bestLag / 2);
  if (half >= lagMin && rAt(half) > 0.7 * best) bestLag = half;
  const meanR = sumR / Math.max(1, count);
  const steady = bestLag > 0 && best > meanR * 1.35;       // a clear peak = a steady beat
  const bpm = steady ? Math.round((60 * fps) / bestLag) : 0;
  return { activity, bpm, onsetsPerSecond: onsetTotal / buffer.duration };
}

// ============================================================
// PAINTING
// ============================================================
function degreeOf(midi) { return PITCH_TO_DEGREE[midi % 12]; }
function hueOf(degree) { return degree * 72 + 36; }          // middle of each note's color range

function paintPicture(result) {
  // Painted like a night canvas with brush strokes. Dark = silent in the engine,
  // so saving this picture and loading it on the Pictures page still plays the song.
  let seed = 7;
  const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

  ctx.fillStyle = "#1c1a22";
  ctx.fillRect(0, 0, ART_W, ART_H);
  ctx.fillStyle = "rgba(255, 255, 255, 0.025)";               // faint canvas grain
  for (let i = 0; i < 3500; i++) ctx.fillRect(rand() * ART_W, rand() * ART_H, 1 + rand() * 2, 1);

  const beatTop = 8, beatH = 44;
  const noteTop = 70, noteBot = 500;
  const loudMid = 552, loudAmp = 34;
  const colW = (ART_W - PLOT_LEFT - PLOT_RIGHT) / COLUMNS;
  const rows = MIDI_HIGH - MIDI_LOW + 1;
  const xOf = (c) => PLOT_LEFT + (c + 0.5) * colW;
  const yOf = (m) => noteBot - ((m - MIDI_LOW + 0.5) / rows) * (noteBot - noteTop);
  const power = (s) => Math.sqrt(Math.min(1, s * 1.4));

  // 1) Link notes of the same color in neighbouring slices into chains (one brush stroke each)
  result.columns.forEach((col, c) => col.notes.forEach((n) => { n.c = c; n.hasIn = false; n.next = null; }));
  const MAX_GAP = 4;                                          // columns a stroke may skip over
  for (let c = 0; c < result.columns.length - 1; c++) {
    for (const a of result.columns[c].notes) {
      let best = null;
      for (let g = 1; g <= MAX_GAP && c + g < result.columns.length && !best; g++) {
        for (const b of result.columns[c + g].notes) {
          if (b.hasIn || degreeOf(b.midi) !== degreeOf(a.midi)) continue;
          const d = Math.abs(b.midi - a.midi);
          if (d <= 7 && (!best || d < Math.abs(best.midi - a.midi))) best = b;
        }
      }
      if (best) { best.hasIn = true; a.next = best; }
    }
  }
  const chains = [];
  const dabs = [];
  result.columns.forEach((col) => col.notes.forEach((n) => {
    if (n.hasIn) return;
    const pts = [];
    let sum = 0;
    for (let k = n; k; k = k.next) { pts.push({ x: xOf(k.c), y: yOf(k.midi) }); sum += k.strength; }
    if (pts.length < 2) dabs.push({ x: pts[0].x, y: pts[0].y, s: n.strength, d: degreeOf(n.midi) });
    else chains.push({ pts, s: sum / pts.length, d: degreeOf(n.midi) });
  }));
  chains.sort((p, q) => p.s - q.s);                           // quiet strokes first, loud on top

  const path = (pts, dy) => {
    const p = pts.filter((_, i) => i % 2 === 0 || i === pts.length - 1);
    ctx.beginPath();
    ctx.moveTo(p[0].x, p[0].y + dy);
    for (let i = 1; i < p.length - 1; i++) {
      ctx.quadraticCurveTo(p[i].x, p[i].y + dy, (p[i].x + p[i + 1].x) / 2, (p[i].y + p[i + 1].y) / 2 + dy);
    }
    ctx.lineTo(p[p.length - 1].x, p[p.length - 1].y + dy);
    ctx.stroke();
  };
  const hsl = (d, sat, light, a) => "hsla(" + hueOf(d) + ", " + Math.round(sat * 100) + "%, " + Math.round(light) + "%, " + a + ")";

  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const brushStroke = (pts, d, s) => {
    const sat = 0.55 + 0.45 * power(s);
    const w = 5 + 24 * power(s);                              // thicker = louder
    ctx.strokeStyle = "rgba(8, 6, 12, 0.5)";                  // dark outline, like ink lines in a painting
    ctx.lineWidth = w + 4;
    path(pts, 0);
    const bristles = 3 + Math.floor(w / 6);
    for (let k = 0; k < bristles; k++) {
      const off = (k / (bristles - 1) - 0.5) * (w - 3);
      const cut0 = Math.floor(pts.length * rand() * 0.2);     // bristles start and stop at different places
      const cut1 = Math.floor(pts.length * rand() * 0.2);
      const part = pts.slice(cut0, Math.max(cut0 + 2, pts.length - cut1));
      ctx.strokeStyle = hsl(d, sat, 38 + rand() * 20, 0.92);
      ctx.lineWidth = (w / bristles) * 1.7;
      path(part, off);
    }
    ctx.strokeStyle = hsl(d, 0.75, 74, 0.75);                 // light streak on one side
    ctx.lineWidth = Math.max(1.5, w * 0.13);
    path(pts.slice(1, Math.max(3, pts.length - 1)), -w * 0.3);
  };
  const curl = (x, y, d, s) => {                              // a small spiral after a loud stroke
    ctx.strokeStyle = hsl(d, 0.7, 68, 0.85);
    ctx.lineWidth = 2.5 + 3 * power(s);
    ctx.beginPath();
    const turns = 1.6, r0 = 3, r1 = 9 + 14 * power(s), dir = rand() < 0.5 ? -1 : 1, a0 = rand() * 6.28;
    for (let i = 0; i <= 24; i++) {
      const t = i / 24, ang = a0 + dir * t * turns * 6.28, r = r0 + (r1 - r0) * t;
      const px = x + Math.cos(ang) * r, py = y - r1 * 0.6 + Math.sin(ang) * r;
      i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
    }
    ctx.stroke();
  };
  chains.forEach((g) => brushStroke(g.pts, g.d, g.s));
  chains.slice(-45).forEach((g) => { const e = g.pts[g.pts.length - 1]; if (g.s > 0.5) curl(e.x, e.y, g.d, g.s); });
  dabs.forEach((g) => {                                       // single notes: short curved, slanted strokes
    const len = colW * (4 + rand() * 6), lean = (rand() - 0.5) * 14, bend = (rand() - 0.5) * 8;
    const pts = [];
    for (let i = 0; i <= 6; i++) {
      const t = i / 6 - 0.5;
      pts.push({ x: g.x + t * len, y: g.y + t * lean + bend * (1 - 4 * t * t) });
    }
    brushStroke(pts, g.d, g.s * 0.85);
  });

  // 2) Rhythm: cream curls across the top. More and bigger curls = busier rhythm.
  if (result.rhythm) {
    ctx.strokeStyle = "rgba(245, 241, 232, 0.85)";
    ctx.lineWidth = 2.5;
    result.rhythm.activity.forEach((v, c) => {
      if (v < 0.08) return;
      const r = 4 + (beatH / 2 - 5) * v;
      const start = rand() * Math.PI;
      ctx.beginPath();
      ctx.arc(xOf(c), beatTop + beatH / 2, r, start, start + Math.PI * 1.3);
      ctx.stroke();
    });
  }

  // 3) Loudness: flowing strands that fan out when loud and pull together when quiet
  const loud = result.columns.map((col, c, all) => {
    let sum = 0;
    for (let k = -3; k <= 3; k++) sum += all[Math.min(all.length - 1, Math.max(0, c + k))].loudness;
    return sum / 7;
  });
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = "rgba(235, 231, 222, 0.6)";
  for (const m of [-1, -0.66, -0.33, 0, 0.33, 0.66, 1]) {
    ctx.beginPath();
    loud.forEach((v, c) => {
      const x = xOf(c), y = loudMid + m * Math.max(1.5, v * loudAmp);
      c === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    });
    ctx.stroke();
  }

  // 4) Captions in the left margin
  ctx.font = "600 14px Inter, system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#d9d4c8";
  ctx.fillText("Rhythm", 10, beatTop + beatH / 2);
  ctx.fillText("High notes", 10, noteTop + 8);
  ctx.fillText("\u2191", 10, noteTop + 30);
  ctx.fillText("\u2193", 10, noteBot - 32);
  ctx.fillText("Low notes", 10, noteBot - 8);
  ctx.fillText("Loudness", 10, loudMid);
  ctx.textBaseline = "alphabetic";
}

function showEmptyPicture(message) {
  ctx.fillStyle = "#fffdf8";
  ctx.fillRect(0, 0, ART_W, ART_H);
  ctx.fillStyle = "#5e5a66";
  ctx.font = "28px Inter, system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(message, ART_W / 2, ART_H / 2);
}

// ============================================================
// WORDS AND COLOR KEY
// ============================================================
function formatTime(seconds) {
  const total = Math.round(seconds);
  const m = Math.floor(total / 60);
  return m + ":" + String(total % 60).padStart(2, "0");
}

function describe(result) {
  const weights = [0, 0, 0, 0, 0];
  let total = 0;
  let midiSum = 0;
  let noteCount = 0;
  let activeColumns = 0;
  result.columns.forEach((col) => {
    if (col.notes.length) activeColumns++;
    col.notes.forEach((n) => {
      weights[degreeOf(n.midi)] += n.strength;
      total += n.strength;
      midiSum += n.midi * n.strength;
      noteCount++;
    });
  });
  if (total === 0 || activeColumns === 0) {
    return { text: "This song is too quiet or too noisy to find clear notes, so the picture is empty.", shares: weights };
  }

  const order = [0, 1, 2, 3, 4].sort((a, b) => weights[b] - weights[a]);
  const names = order.slice(0, 2).map((d) => NOTES[d]);
  const meanMidi = midiSum / total;
  const register = meanMidi < 60 ? "low" : meanMidi < 72 ? "middle" : "high";

  // Loudness over the three parts of the song
  const third = Math.floor(result.columns.length / 3);
  const avg = (cols) => cols.reduce((s, c) => s + c.loudness, 0) / Math.max(1, cols.length);
  const parts = [avg(result.columns.slice(0, third)), avg(result.columns.slice(third, 2 * third)), avg(result.columns.slice(-third))];
  const loudest = parts.indexOf(Math.max(...parts));
  const quietest = parts.indexOf(Math.min(...parts));
  const where = ["at the beginning", "in the middle", "at the end"];
  let dynamics;
  if (Math.max(...parts) < Math.min(...parts) * 1.3) dynamics = "Its loudness stays steady.";
  else if (parts[2] > parts[0] * 1.3 && loudest === 2) dynamics = "It starts softly and grows louder toward the end.";
  else if (parts[2] < parts[0] * 0.7 && loudest === 0) dynamics = "It starts loud and fades toward the end.";
  else dynamics = "It is loudest " + where[loudest] + " and quietest " + where[quietest] + ".";

  // Rhythm
  let rhythmText = "";
  const rh = result.rhythm;
  if (rh && rh.bpm) {
    const pace = rh.bpm < 80 ? "slow" : rh.bpm < 115 ? "moderate" : rh.bpm < 145 ? "lively" : "fast";
    rhythmText = " It has a steady beat at about " + rh.bpm + " beats per minute, a " + pace + " pace.";
  } else if (rh) {
    rhythmText = " It has no clear steady beat, so it flows freely.";
  }

  const layers = noteCount / activeColumns;
  const texture = layers < 1.6 ? "Mostly one note at a time." : "Several notes sound together, so it feels full.";
  const silent = 1 - activeColumns / result.columns.length;
  const quiet = silent > 0.2 ? " About " + Math.round(silent * 100) + " percent of it is quiet or silent." : "";

  const text = "A " + formatTime(result.duration) + " song, mostly " + names[0] + " and " + names[1] +
    " notes, in the " + register + " register. " + dynamics + rhythmText + " " + texture + quiet;
  return { text, shares: weights.map((w) => w / total) };
}

function renderKey(shares) {
  keyEl.replaceChildren();
  shares.forEach((share, d) => {
    if (share < 0.05) return;                                 // only colors that matter
    const li = document.createElement("li");
    const dot = document.createElement("span");
    dot.className = "dot";
    dot.style.background = "hsl(" + hueOf(d) + ", 80%, 50%)";
    li.append(dot, document.createTextNode(NOTES[d] + " = " + colorName(hueOf(d), 0.8, 0.5).toLowerCase() + ", " + Math.round(share * 100) + "%"));
    keyEl.append(li);
  });
}

// ============================================================
// LOADING A SONG
// ============================================================
async function loadSong(file) {
  const token = ++runToken;
  stopSweep();
  saveBtn.disabled = true;
  playerBox.hidden = true;
  playhead.hidden = true;
  progressBar.value = 0;
  keyEl.replaceChildren();

  if (file.size > MAX_FILE_MB * 1024 * 1024) {
    setStatus("That file is larger than " + MAX_FILE_MB + " MB. Try a shorter or smaller file.");
    return;
  }

  setStatus("Reading " + file.name + "...");
  showEmptyPicture("Listening to the song...");
  let buffer;
  try {
    const bytes = await file.arrayBuffer();
    const decoder = new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(1, 1, 44100);
    buffer = await decoder.decodeAudioData(bytes);
  } catch (error) {
    if (token !== runToken) return;
    setStatus("This browser could not read that file. Try an MP3, WAV or M4A file.");
    showEmptyPicture("Could not read the file");
    return;
  }

  setStatus("Analysing the notes...");
  const result = await analyseSong(buffer, token);
  if (!result || token !== runToken) return;

  paintPicture(result);
  const described = describe(result);
  wordsEl.textContent = described.text;
  renderKey(described.shares);
  art.setAttribute("aria-label", "Picture of " + file.name + ". " + described.text);

  if (audioUrl) URL.revokeObjectURL(audioUrl);
  audioUrl = URL.createObjectURL(file);
  player.src = audioUrl;
  playerBox.hidden = false;
  saveBtn.disabled = result.columns.every((c) => c.notes.length === 0);
  setStatus("Done. Press play to watch the song move across its picture.");
}

fileInput.addEventListener("change", () => {
  const file = fileInput.files[0];
  if (file) loadSong(file);
});

// The picture has a caption margin on the left, so the line moves inside the plot area only
function playheadPercent(fraction) {
  return ((PLOT_LEFT + fraction * (ART_W - PLOT_LEFT - PLOT_RIGHT)) / ART_W) * 100;
}

// ============================================================
// PLAYBACK SWEEP: the line follows the song
// ============================================================
function sweep() {
  const d = player.duration;
  if (d && isFinite(d)) {
    const fraction = Math.min(1, player.currentTime / d);
    playhead.style.left = playheadPercent(fraction) + "%";
    timeText.textContent = formatTime(player.currentTime) + " / " + formatTime(d);
  }
  frameId = requestAnimationFrame(sweep);
}
function stopSweep() {
  if (frameId) cancelAnimationFrame(frameId);
  frameId = null;
}
player.addEventListener("play", () => {
  playhead.hidden = false;
  stopSweep();
  sweep();
});
player.addEventListener("pause", stopSweep);
player.addEventListener("ended", () => { stopSweep(); setStatus("The song has ended."); });
player.addEventListener("seeked", () => {
  const d = player.duration;
  if (d && isFinite(d)) playhead.style.left = playheadPercent(player.currentTime / d) + "%";
});

// ============================================================
// SAVE
// ============================================================
saveBtn.addEventListener("click", () => {
  art.toBlob((blob) => {
    if (!blob) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "song-picture.png";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    setStatus("Saved. Load it on the Pictures page (Load your own) to hear it as music.");
  }, "image/png");
});

showEmptyPicture("Choose a song to see it");
progressBar.value = 0;
