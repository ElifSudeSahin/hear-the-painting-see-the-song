// ============================================================
// ENGINE
// Turns a picture into numbers, and the numbers into notes.
// No buttons or page elements are used in this file, so every
// screen of the app can share it.
//
// Three ways to turn a picture into sound:
//   A) Raw scan          the picture played left to right
//   B) Mood engine       a piece composed from colors, brightness, warmth
//   C) Note fingerprint  a new melody that follows the scan's note pattern
// All three share the same color-to-note rule (see colorToSound).
// ============================================================

// ---------- Constants ----------
const NOTES = ["C", "D", "E", "G", "A"];   // major pentatonic: the notes always sound good together
const SCAN_WIDTH = 200;       // pictures are shrunk to this width before analysis
const STEP_SECONDS = 0.25;    // raw scan: one slice of the picture every 0.25 s
const TAIL_SECONDS = 4;       // let the last notes ring out before stopping

const COLOR_NAMES = ["Red", "Orange", "Yellow", "Lime", "Green", "Mint", "Cyan", "Sky blue", "Blue", "Violet", "Magenta", "Rose"];

// ============================================================
// COLOR -> SOUND (the one rule every version shares)
// ============================================================
function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  let h = 0;
  let s = 0;
  if (d !== 0) {
    s = d / (1 - Math.abs(2 * l - 1));
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h, s, l };
}

// Returns { degree, velocity } or null when the color should be silent.
//   hue        -> which of the 5 notes
//   saturation -> how loud (vivid = clear, pale = soft)
//   white, grey and almost-black -> silence, so empty paper never becomes noise
function colorToSound(h, s, l) {
  if (l > 0.92) return null;     // white paper
  if (l < 0.06) return null;     // almost black
  if (s < 0.08) return null;     // grey: no hue to turn into a note
  const degree = Math.floor(h / 72) % 5;
  let velocity = 0.2 + 0.8 * s;
  if (l < 0.2) velocity *= 0.6;  // very dark colors are quieter
  return { degree, velocity: Math.min(1, velocity) };
}

// A plain-English name for a color, so every sound can also be read as words
function colorName(h, s, l) {
  if (l > 0.92) return "white";
  if (l < 0.06) return "black";
  if (s < 0.08) return "grey";
  const name = COLOR_NAMES[Math.round(h / 30) % 12];
  if (l < 0.25) return "Dark " + name.toLowerCase();
  if (l > 0.75) return "Pale " + name.toLowerCase();
  return name;
}

// Top of the picture = high notes, bottom = low notes
function octaveForBand(band, bands) {
  const y = (band + 0.5) / bands;
  return y < 1 / 3 ? 5 : y < 2 / 3 ? 4 : 3;
}

function pitchWord(octave) {
  return octave >= 5 ? "high" : octave === 4 ? "middle" : "low";
}

// ============================================================
// PICTURE ANALYSIS
// ============================================================
function analyse(imageData, w, h) {
  const n = w * h;
  const hue = new Float32Array(n);
  const sat = new Float32Array(n);
  const light = new Float32Array(n);
  const degree = new Int8Array(n);
  const velocity = new Float32Array(n);
  const px = imageData.data;

  for (let i = 0; i < n; i++) {
    const { h: hh, s, l } = rgbToHsl(px[i * 4], px[i * 4 + 1], px[i * 4 + 2]);
    hue[i] = hh;
    sat[i] = s;
    light[i] = l;
    const sound = colorToSound(hh, s, l);
    degree[i] = sound ? sound.degree : -1;
    velocity[i] = sound ? sound.velocity : 0;
  }
  return { width: w, height: h, hue, sat, light, degree, velocity };
}

// The dominant sound inside a rectangle of the picture, or null if it is mostly silent.
// Also returns the average color of that sound (hue, sat, light), so we can name it.
function regionSound(a, x0, x1, y0, y1) {
  const weights = [0, 0, 0, 0, 0];
  const sinSum = [0, 0, 0, 0, 0];
  const cosSum = [0, 0, 0, 0, 0];
  const satSum = [0, 0, 0, 0, 0];
  const lightSum = [0, 0, 0, 0, 0];
  let total = 0;
  let count = 0;
  let sumVelocity = 0;

  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const i = y * a.width + x;
      count++;
      const d = a.degree[i];
      if (d >= 0) {
        const v = a.velocity[i];
        weights[d] += v;
        sumVelocity += v;
        total++;
        const rad = (a.hue[i] * Math.PI) / 180;
        sinSum[d] += Math.sin(rad) * v;
        cosSum[d] += Math.cos(rad) * v;
        satSum[d] += a.sat[i] * v;
        lightSum[d] += a.light[i] * v;
      }
    }
  }
  if (count === 0 || total / count < 0.15) return null;   // mostly paper: stay silent

  let best = 0;
  for (let d = 1; d < 5; d++) if (weights[d] > weights[best]) best = d;

  const coverage = total / count;
  let hue = (Math.atan2(sinSum[best], cosSum[best]) * 180) / Math.PI;
  if (hue < 0) hue += 360;
  return {
    degree: best,
    velocity: (sumVelocity / total) * Math.min(1, 0.5 + coverage),
    hue,
    sat: satSum[best] / weights[best],
    light: lightSum[best] / weights[best],
  };
}

// Scan the picture left to right. Returns steps x bands of sounds (or null).
function scanBands(a, steps, bands) {
  const { width: w, height: h } = a;
  const grid = [];
  for (let i = 0; i < steps; i++) {
    grid.push(scanColumn(a, i, steps, bands));
  }
  return grid;
}

// One slice of the scan: i-th of `steps`, split into `bands` rows
function scanColumn(a, i, steps, bands) {
  const { width: w, height: h } = a;
  const x0 = Math.min(w - 1, Math.floor((i * w) / steps));
  const x1 = Math.min(w, Math.max(x0 + 1, Math.floor(((i + 1) * w) / steps)));
  const row = [];
  for (let b = 0; b < bands; b++) {
    const y0 = Math.min(h - 1, Math.floor((b * h) / bands));
    const y1 = Math.min(h, Math.max(y0 + 1, Math.floor(((b + 1) * h) / bands)));
    row.push(regionSound(a, x0, x1, y0, y1));
  }
  return row;
}

// The sound at one spot of the picture (used by Explore). x and y are fractions from 0 to 1.
function soundAtPoint(a, xFrac, yFrac) {
  const cx = Math.min(a.width - 1, Math.max(0, Math.round(xFrac * (a.width - 1))));
  const cy = Math.min(a.height - 1, Math.max(0, Math.round(yFrac * (a.height - 1))));
  const r = 3;   // look at a small neighbourhood so one noisy pixel does not decide
  const x0 = Math.max(0, cx - r);
  const x1 = Math.min(a.width, cx + r + 1);
  const y0 = Math.max(0, cy - r);
  const y1 = Math.min(a.height, cy + r + 1);
  const sound = regionSound(a, x0, x1, y0, y1);
  const octave = yFrac < 1 / 3 ? 5 : yFrac < 2 / 3 ? 4 : 3;
  if (sound) return { ...sound, octave, note: NOTES[sound.degree] + octave };

  // Silent spot: say why (white, grey or black) using the center pixel
  const i = cy * a.width + cx;
  return { silent: true, octave, label: colorName(a.hue[i], a.sat[i], a.light[i]) };
}

// Numbers that describe the whole picture (used by the mood engine)
function computeFeatures(a) {
  const { width: w, height: h, hue, sat, light, degree, velocity } = a;
  const n = w * h;
  let sumL = 0, sumS = 0, warm = 0, cool = 0, colored = 0, edge = 0, edgeCount = 0;
  const hueBins = new Array(12).fill(0);
  const degreeWeights = [0, 0, 0, 0, 0];
  let totalWeight = 0;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      sumL += light[i];
      sumS += sat[i];
      if (sat[i] > 0.15 && light[i] > 0.08 && light[i] < 0.92) {
        colored++;
        hueBins[Math.floor(hue[i] / 30) % 12]++;
        if (hue[i] < 60 || hue[i] >= 320) warm++;
        else if (hue[i] >= 160 && hue[i] <= 280) cool++;
      }
      if (degree[i] >= 0) {
        degreeWeights[degree[i]] += velocity[i];
        totalWeight += velocity[i];
      }
      if (x < w - 1) { edge += Math.abs(light[i] - light[i + 1]); edgeCount++; }
      if (y < h - 1) { edge += Math.abs(light[i] - light[i + w]); edgeCount++; }
    }
  }

  const occupied = hueBins.filter((c) => colored > 0 && c / colored >= 0.04).length;
  return {
    brightness: sumL / n,
    saturation: sumS / n,
    warmth: warm + cool > 0 ? warm / (warm + cool) : 0.5,
    variety: occupied / 12,
    busyness: Math.min(1, edge / Math.max(1, edgeCount) / 0.06),
    degreeWeights: totalWeight > 0 ? degreeWeights.map((v) => v / totalWeight) : [0, 0, 0, 0, 0],
  };
}

function isBrightMood(f) {
  return 0.6 * f.brightness + 0.4 * f.warmth > 0.5;
}

function dominantDegrees(f) {
  return f.degreeWeights
    .map((weight, degree) => ({ weight, degree }))
    .sort((p, q) => q.weight - p.weight)
    .filter((r) => r.weight > 0.08)
    .slice(0, 3)
    .map((r) => r.degree);
}

// A short description made from the numbers. Used when we have no written description
// (for example, for a picture the visitor loads).
function describeFeatures(f) {
  const light = f.brightness > 0.6 ? "light" : f.brightness < 0.35 ? "dark" : "medium-toned";
  const warm = f.warmth > 0.6 ? "warm" : f.warmth < 0.4 ? "cool" : "balanced";
  const variety = f.variety > 0.55 ? "many different colors" : f.variety < 0.25 ? "only a few colors" : "a handful of colors";
  const busy = f.busyness > 0.6 ? "a lot of detail" : f.busyness < 0.25 ? "smooth, calm areas" : "some detail";
  let text = "A " + light + " picture with " + warm + " colors, " + variety + " and " + busy + ".";
  const dominant = dominantDegrees(f).map((d) => NOTES[d]);
  if (dominant.length) text += " Its main notes are " + dominant.join(", ") + ".";
  return text;
}

// The note pattern of the scan: how often each note appears and which note follows which
function buildFingerprint(a) {
  // Read the picture in a zigzag: left to right, and inside each slice from top to bottom.
  // That way a picture that changes mostly up and down (a sunset) still gives a pattern.
  const bands = 8;
  const grid = scanBands(a, 100, bands);
  const seq = [];

  for (const row of grid) {
    row.forEach((sound, b) => {
      if (!sound) return;
      const note = NOTES[sound.degree] + octaveForBand(b, bands);
      if (seq[seq.length - 1] !== note) seq.push(note);   // skip repeats so the melody can move
    });
  }

  const counts = new Map();
  const transitions = new Map();
  seq.forEach((note, i) => {
    counts.set(note, (counts.get(note) || 0) + 1);
    if (i < seq.length - 1) {
      const row = transitions.get(note) || new Map();
      row.set(seq[i + 1], (row.get(seq[i + 1]) || 0) + 1);
      transitions.set(note, row);
    }
  });
  const order = [...counts].map(([note, count]) => ({ note, count })).sort((p, q) => q.count - p.count);
  return { seq, counts, transitions, order };
}

// ============================================================
// RANDOM HELPERS (seeded, so the same picture gives the same piece)
// ============================================================
function mulberry32(seed) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seedFrom(f, variation) {
  return (
    Math.floor(f.brightness * 1000) * 7919 +
    Math.floor(f.saturation * 1000) * 104729 +
    Math.floor(f.busyness * 1000) * 1299709 +
    variation * 15485863
  );
}

function pickWeighted(weights, rng) {
  let sum = 0;
  for (const w of weights) sum += w;
  if (sum <= 0) return Math.floor(rng() * weights.length);
  let r = rng() * sum;
  for (let i = 0; i < weights.length; i++) {
    r -= weights[i];
    if (r <= 0) return i;
  }
  return weights.length - 1;
}

function pickFromMap(map, rng) {
  const keys = [...map.keys()];
  return keys[pickWeighted(keys.map((k) => map.get(k)), rng)];
}

// Calm pictures get slow melodies, busy pictures get faster ones
function noteInterval(f) {
  return 2.4 - 1.6 * f.busyness;
}

// ============================================================
// THE THREE VERSIONS: each one returns a list of notes to play
// { time (s), note, dur (s), vel (0-1), voice: "lead" | "pad" | "bass" }
// ============================================================

// A) Raw scan: the picture played left to right.
// Notes that stay the same across slices are held as one long note.
function buildRawEvents(a, length, bands) {
  const steps = Math.max(1, Math.round(length / STEP_SECONDS));
  const grid = scanBands(a, steps, bands);
  const events = [];

  for (let b = 0; b < bands; b++) {
    let open = null;   // a note that is being held

    const close = (endStep) => {
      if (!open) return;
      events.push({
        time: open.start * STEP_SECONDS,
        note: open.note,
        dur: Math.max(0.35, (endStep - open.start) * STEP_SECONDS + 0.3),
        vel: open.vel,
        voice: "lead",
      });
      open = null;
    };

    for (let i = 0; i < steps; i++) {
      const sound = grid[i][b];
      if (!sound) { close(i); continue; }

      const note = NOTES[sound.degree] + octaveForBand(b, bands);
      const vel = 0.15 + 0.45 * sound.velocity;

      if (open && open.note === note) {
        open.vel = Math.max(open.vel, vel);   // same note: keep holding it
      } else {
        close(i);
        open = { note, start: i, vel };
      }
    }
    close(steps);
  }
  return events;
}

// B) Mood engine: a calm piece composed from the whole picture
function buildMoodEvents(f, length, variation) {
  const rng = mulberry32(seedFrom(f, variation));
  const bright = isBrightMood(f);
  const rootDegree = bright ? 0 : 4;          // C (major feel) or A (minor feel)
  const loud = Math.min(1, f.saturation * 1.5);

  let dominant = dominantDegrees(f);
  if (dominant.length === 0) dominant = [rootDegree, (rootDegree + 2) % 5];

  const events = [];

  // Low drone on the root note
  for (let t = 0; t < length; t += 16) {
    events.push({ time: t, note: NOTES[rootDegree] + "2", dur: 15.5, vel: 0.5, voice: "bass" });
  }

  // Soft chords built from the dominant colors
  let chordNumber = 0;
  for (let t = 0; t < length; t += 8, chordNumber++) {
    const chord = new Set(dominant);
    if (rng() < 0.5) chord.add((dominant[0] + 1 + (chordNumber % 4)) % 5);
    for (const d of chord) {
      events.push({ time: t, note: NOTES[d] + "3", dur: 10, vel: 0.25 + 0.3 * loud, voice: "pad" });
    }
  }

  // Slow melody: a random walk over two octaves, drawn toward the dominant colors
  const interval = noteInterval(f);
  const restChance = 0.35 - 0.27 * f.busyness;
  const baseOctave = f.brightness > 0.6 ? 4 : 3;
  let p = rootDegree;                          // position on the 10-note scale

  for (let t = 1; t < length - 3; t += interval) {
    if (rng() < restChance) continue;
    const weights = [];
    for (let q = 0; q < 10; q++) {
      const pull = 0.15 + 2 * f.degreeWeights[q % 5];
      weights.push(q === p ? 0 : pull * Math.exp(-0.55 * Math.abs(q - p)));
    }
    p = pickWeighted(weights, rng);
    events.push({
      time: t,
      note: NOTES[p % 5] + (baseOctave + Math.floor(p / 5)),
      dur: interval * 1.7,
      vel: 0.28 + 0.25 * loud + (rng() - 0.5) * 0.08,
      voice: "lead",
    });
  }

  // Finish on the root note
  events.push({ time: Math.max(0, length - 3), note: NOTES[rootDegree] + baseOctave, dur: 5, vel: 0.35, voice: "lead" });
  return events;
}

// C) Note fingerprint: a new melody that follows the note pattern of the scan
function buildFingerprintEvents(f, fp, length, variation) {
  const rng = mulberry32(seedFrom(f, variation) + 12345);
  const events = [];

  if (fp.order.length === 0) {   // a silent picture: just a quiet drone
    events.push({ time: 0, note: "C2", dur: Math.min(15.5, length), vel: 0.4, voice: "bass" });
    return events;
  }

  const topNote = fp.order[0].note;
  const pitchClass = topNote.replace(/\d/, "");

  for (let t = 0; t < length; t += 16) {
    events.push({ time: t, note: pitchClass + "2", dur: 15.5, vel: 0.5, voice: "bass" });
  }

  const interval = noteInterval(f);
  let state = topNote;

  for (let t = 1; t < length - 3; t += interval) {
    if (rng() < 0.15) continue;   // a short rest now and then
    events.push({ time: t, note: state, dur: interval * 1.7, vel: 0.35 + (rng() - 0.5) * 0.08, voice: "lead" });

    // Choose the next note from what followed this note in the picture
    const next = fp.transitions.get(state);
    state = next && rng() > 0.1 ? pickFromMap(next, rng) : pickFromMap(fp.counts, rng);
  }

  events.push({ time: Math.max(0, length - 3), note: topNote, dur: 5, vel: 0.35, voice: "lead" });
  return events;
}
