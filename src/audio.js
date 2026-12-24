// ============================================================
// AUDIO (shared by every page)
// Builds the four synths. Call it once, after Tone.start().
//   lead + pad + bass  -> whole-picture playback
//   pick               -> quick notes that answer your finger, mouse or pen
// ============================================================
function createAudio() {
  const reverb = new Tone.Reverb({ decay: 6, wet: 0.45 });
  const limiter = new Tone.Limiter(-3).toDestination();   // protects the speakers from loud peaks
  reverb.connect(limiter);

  const lead = new Tone.PolySynth(Tone.Synth, {
    oscillator: { type: "sine" },
    envelope: { attack: 0.08, decay: 0.3, sustain: 0.4, release: 1.5 },
  }).connect(reverb);
  lead.maxPolyphony = 48;
  lead.volume.value = -10;

  const pad = new Tone.PolySynth(Tone.Synth, {
    oscillator: { type: "triangle" },
    envelope: { attack: 1.5, decay: 0.5, sustain: 0.8, release: 3 },
  }).connect(reverb);
  pad.maxPolyphony = 12;
  pad.volume.value = -20;

  const bass = new Tone.Synth({
    oscillator: { type: "sine" },
    envelope: { attack: 2, decay: 0.5, sustain: 0.9, release: 4 },
  }).connect(reverb);
  bass.volume.value = -18;

  const pick = new Tone.PolySynth(Tone.Synth, {
    oscillator: { type: "sine" },
    envelope: { attack: 0.02, decay: 0.2, sustain: 0.3, release: 0.8 },
  }).connect(reverb);
  pick.maxPolyphony = 16;
  pick.volume.value = -8;

  return { lead, pad, bass, pick };
}
