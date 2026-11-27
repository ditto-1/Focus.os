/**
 * Tactile Web Audio retro sound effects synthesizer.
 * Simulates vintage handheld console chiptune and mechanical clicks.
 */

let audioCtx: AudioContext | null = null;
let ambientRainSource: AudioBufferSourceNode | null = null;
let ambientRainGain: GainNode | null = null;
let ambientRainBedGain: GainNode | null = null;
let ambientRainFilterLow: BiquadFilterNode | null = null;
let ambientRainFilterHigh: BiquadFilterNode | null = null;
let ambientRainLfoOsc: OscillatorNode | null = null;
let ambientRainLfoFilterGain: GainNode | null = null;
let ambientRainLfoVolGain: GainNode | null = null;
let ambientRainDropletTimer: ReturnType<typeof setTimeout> | null = null;
let ambientRainCleanupTimer: ReturnType<typeof setTimeout> | null = null;
let isAmbientRainActive = false;
let cachedRainBuffer: AudioBuffer | null = null;
let cachedPatterBuffer: AudioBuffer | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const AudioContextClass =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (AudioContextClass) {
      audioCtx = new AudioContextClass();
    }
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function playMechanicalClick(soundEnabled: boolean = true) {
  if (!soundEnabled) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(220, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(80, ctx.currentTime + 0.03);

    gain.gain.setValueAtTime(0.18, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.03);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start();
    osc.stop(ctx.currentTime + 0.03);
  } catch {
    // Ignore audio context autoplay restrictions
  }
}

export function playChiptuneBeep(freq = 523.25, soundEnabled: boolean = true) {
  if (!soundEnabled) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'square';
    osc.frequency.setValueAtTime(freq, ctx.currentTime);

    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.07);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start();
    osc.stop(ctx.currentTime + 0.07);
  } catch {
    // Ignore
  }
}

export function playGentleBreathTone(soundEnabled: boolean = true) {
  if (!soundEnabled) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(432, ctx.currentTime);

    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(0.035, ctx.currentTime + 0.1);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 1.2);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start();
    osc.stop(ctx.currentTime + 1.2);
  } catch {
    // Ignore
  }
}

export function playQuestComplete(soundEnabled: boolean = true) {
  if (!soundEnabled) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const notes = [523.25, 659.25, 783.99, 1046.50]; // C5, E5, G5, C6
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'square';
      osc.frequency.setValueAtTime(freq, ctx.currentTime + idx * 0.07);

      gain.gain.setValueAtTime(0.09, ctx.currentTime + idx * 0.07);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + idx * 0.07 + 0.12);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(ctx.currentTime + idx * 0.07);
      osc.stop(ctx.currentTime + idx * 0.07 + 0.12);
    });
  } catch {
    // Ignore
  }
}

export function playVictoryFanfare(soundEnabled: boolean = true) {
  if (!soundEnabled) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const melody = [
      { f: 587.33, d: 0.1 }, // D5
      { f: 659.25, d: 0.1 }, // E5
      { f: 783.99, d: 0.12 }, // G5
      { f: 880.00, d: 0.12 }, // A5
      { f: 1046.50, d: 0.28 }, // C6
    ];
    let time = ctx.currentTime;
    melody.forEach(note => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'square';
      osc.frequency.setValueAtTime(note.f, time);

      gain.gain.setValueAtTime(0.12, time);
      gain.gain.exponentialRampToValueAtTime(0.001, time + note.d);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(time);
      osc.stop(time + note.d);
      time += note.d * 0.85;
    });
  } catch {
    // Ignore
  }
}

export function playPenaltyTone(soundEnabled: boolean = true) {
  if (!soundEnabled) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const notes = [
      { f: 392.0, d: 0.11 }, // G4
      { f: 329.63, d: 0.11 }, // E4
      { f: 246.94, d: 0.2 }, // B3
    ];
    let time = ctx.currentTime;
    notes.forEach((note) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(note.f, time);

      gain.gain.setValueAtTime(0.11, time);
      gain.gain.exponentialRampToValueAtTime(0.001, time + note.d);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(time);
      osc.stop(time + note.d);
      time += note.d * 0.9;
    });
  } catch {
    // Ignore
  }
}

function createRainAudioBuffer(ctx: AudioContext): AudioBuffer {
  if (cachedRainBuffer && cachedRainBuffer.sampleRate === ctx.sampleRate) {
    return cachedRainBuffer;
  }
  const sampleRate = ctx.sampleRate;
  const duration = 14.0; // Long 14-second stereo loop prevents audible repetition
  const length = Math.floor(sampleRate * duration);
  const buffer = ctx.createBuffer(2, length, sampleRate);

  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel);
    // Paul Kellet's Pink Noise Filter + Brown Noise warmth + gentle air smoothing
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    let brown = 0;
    let smooth = 0;

    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      const pink = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
      b6 = white * 0.115926;

      brown = (brown + 0.02 * white) / 1.02;

      // Soft, cushioned rain-on-foliage balance (warm brown body + velvety pink mist)
      const rawMix = pink * 0.095 + brown * 0.52;
      smooth = smooth * 0.32 + rawMix * 0.68;
      data[i] = Math.max(-0.95, Math.min(0.95, smooth));
    }

    // Equal-power crossfade over 0.8s so the loop seam is completely imperceptible
    const fade = Math.floor(sampleRate * 0.8);
    for (let i = 0; i < fade; i++) {
      const ratio = i / fade;
      const fadeIn = Math.sin(ratio * Math.PI * 0.5);
      const fadeOut = Math.cos(ratio * Math.PI * 0.5);
      data[i] = data[i] * fadeIn + data[length - fade + i] * fadeOut;
    }
  }

  cachedRainBuffer = buffer;
  return buffer;
}

function createPatterNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (cachedPatterBuffer && cachedPatterBuffer.sampleRate === ctx.sampleRate) {
    return cachedPatterBuffer;
  }
  const sampleRate = ctx.sampleRate;
  const length = Math.floor(sampleRate * 0.4); // 400ms source pool for randomized slices
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < length; i++) {
    const white = Math.random() * 2 - 1;
    // Slightly softened noise so droplets feel gentle like rain on leaves/glass
    last = last * 0.25 + white * 0.75;
    data[i] = last;
  }
  cachedPatterBuffer = buffer;
  return buffer;
}

function scheduleOrganicRaindrop(ctx: AudioContext, destination: AudioNode) {
  if (!isAmbientRainActive) return;
  try {
    const now = ctx.currentTime;
    const noiseBuffer = createPatterNoiseBuffer(ctx);
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;

    // Soft filtered noise burst ("pitter-patter") instead of harsh sine bloops
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(650 + Math.random() * 1450, now);
    bp.Q.setValueAtTime(1.4 + Math.random() * 1.8, now);

    const dropDuration = 0.018 + Math.random() * 0.032;
    const dropVol = 0.025 + Math.random() * 0.045;

    const dropGain = ctx.createGain();
    dropGain.gain.setValueAtTime(0.0001, now);
    dropGain.gain.linearRampToValueAtTime(dropVol, now + 0.004);
    dropGain.gain.exponentialRampToValueAtTime(0.0001, now + dropDuration);

    // Gentle left/right stereo placement for cozy room atmosphere
    if (typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.setValueAtTime(Math.random() * 1.4 - 0.7, now);
      src.connect(bp);
      bp.connect(dropGain);
      dropGain.connect(panner);
      panner.connect(destination);
    } else {
      src.connect(bp);
      bp.connect(dropGain);
      dropGain.connect(destination);
    }

    const maxOffset = Math.max(0.01, noiseBuffer.duration - dropDuration - 0.02);
    const offset = Math.random() * maxOffset;
    src.start(now, offset, dropDuration + 0.01);
  } catch {
    // Ignore transient audio error
  }
}

function scheduleNextRaindropLoop(ctx: AudioContext, destination: AudioNode) {
  if (!isAmbientRainActive) return;
  if (ambientRainDropletTimer) {
    clearTimeout(ambientRainDropletTimer);
    ambientRainDropletTimer = null;
  }
  // Organic irregular cadence (85ms - 310ms) rather than robotic metronome ticks
  const nextDelay = 85 + Math.random() * 225;
  ambientRainDropletTimer = setTimeout(() => {
    if (!isAmbientRainActive || !ambientRainGain) return;
    scheduleOrganicRaindrop(ctx, destination);
    // Occasional soft double-patter for natural rain texture
    if (Math.random() < 0.25) {
      setTimeout(() => {
        if (isAmbientRainActive && ambientRainGain) {
          scheduleOrganicRaindrop(ctx, destination);
        }
      }, 35 + Math.random() * 55);
    }
    scheduleNextRaindropLoop(ctx, destination);
  }, nextDelay);
}

function cleanupAmbientRainNodes() {
  if (ambientRainSource) {
    try {
      ambientRainSource.stop();
      ambientRainSource.disconnect();
    } catch {}
    ambientRainSource = null;
  }
  if (ambientRainLfoOsc) {
    try {
      ambientRainLfoOsc.stop();
      ambientRainLfoOsc.disconnect();
    } catch {}
    ambientRainLfoOsc = null;
  }
  if (ambientRainLfoFilterGain) {
    try { ambientRainLfoFilterGain.disconnect(); } catch {}
    ambientRainLfoFilterGain = null;
  }
  if (ambientRainLfoVolGain) {
    try { ambientRainLfoVolGain.disconnect(); } catch {}
    ambientRainLfoVolGain = null;
  }
  if (ambientRainFilterHigh) {
    try { ambientRainFilterHigh.disconnect(); } catch {}
    ambientRainFilterHigh = null;
  }
  if (ambientRainFilterLow) {
    try { ambientRainFilterLow.disconnect(); } catch {}
    ambientRainFilterLow = null;
  }
  if (ambientRainBedGain) {
    try { ambientRainBedGain.disconnect(); } catch {}
    ambientRainBedGain = null;
  }
  if (ambientRainGain) {
    try { ambientRainGain.disconnect(); } catch {}
    ambientRainGain = null;
  }
}

export function setAmbientWhiteNoise(enable: boolean) {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    if (ambientRainCleanupTimer) {
      clearTimeout(ambientRainCleanupTimer);
      ambientRainCleanupTimer = null;
    }

    if (!enable) {
      isAmbientRainActive = false;
      if (ambientRainDropletTimer) {
        clearTimeout(ambientRainDropletTimer);
        ambientRainDropletTimer = null;
      }

      if (ambientRainGain) {
        // Smoothly fade out over 0.4s
        try {
          ambientRainGain.gain.cancelScheduledValues(ctx.currentTime);
          ambientRainGain.gain.setValueAtTime(Math.max(0.0001, ambientRainGain.gain.value), ctx.currentTime);
          ambientRainGain.gain.linearRampToValueAtTime(0.0001, ctx.currentTime + 0.4);
        } catch {
          // Ignore
        }

        ambientRainCleanupTimer = setTimeout(() => {
          if (!isAmbientRainActive) {
            cleanupAmbientRainNodes();
          }
        }, 430);
      }
      return;
    }

    // User wants rain ENABLED
    isAmbientRainActive = true;

    // Ensure audio context is running
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const targetMasterGain = 0.22;

    // If source & gain are already active (e.g., toggled back on during fade-out), ramp back up and resume patter
    if (ambientRainSource && ambientRainGain) {
      try {
        ambientRainGain.gain.cancelScheduledValues(ctx.currentTime);
        ambientRainGain.gain.setValueAtTime(Math.max(0.0001, ambientRainGain.gain.value), ctx.currentTime);
        ambientRainGain.gain.linearRampToValueAtTime(targetMasterGain, ctx.currentTime + 0.45);
      } catch {}
      scheduleNextRaindropLoop(ctx, ambientRainGain);
      return;
    }

    // Create warm rain nodes
    const buffer = createRainAudioBuffer(ctx);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;

    const highpass = ctx.createBiquadFilter();
    highpass.type = 'highpass';
    highpass.frequency.setValueAtTime(110, ctx.currentTime);
    highpass.Q.setValueAtTime(0.5, ctx.currentTime);

    const lowpass = ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.setValueAtTime(1650, ctx.currentTime);
    lowpass.Q.setValueAtTime(0.45, ctx.currentTime);

    // Dedicated bed gain so slow LFO swells gently without affecting master fade envelope
    const bedGain = ctx.createGain();
    bedGain.gain.setValueAtTime(0.92, ctx.currentTime);

    // Master rain gain (handles smooth fade in/out + droplet mix)
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(targetMasterGain, ctx.currentTime + 0.65);

    // Very slow natural wind-carried rain swell (~12.5s cycle)
    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(0.08, ctx.currentTime);

    const lfoFilterGain = ctx.createGain();
    lfoFilterGain.gain.setValueAtTime(260, ctx.currentTime);

    const lfoVolGain = ctx.createGain();
    lfoVolGain.gain.setValueAtTime(0.08, ctx.currentTime);

    lfo.connect(lfoFilterGain);
    lfoFilterGain.connect(lowpass.frequency);
    lfo.connect(lfoVolGain);
    lfoVolGain.connect(bedGain.gain);

    source.connect(highpass);
    highpass.connect(lowpass);
    lowpass.connect(bedGain);
    bedGain.connect(gain);
    gain.connect(ctx.destination);

    source.start();
    lfo.start();

    ambientRainSource = source;
    ambientRainGain = gain;
    ambientRainBedGain = bedGain;
    ambientRainFilterLow = lowpass;
    ambientRainFilterHigh = highpass;
    ambientRainLfoOsc = lfo;
    ambientRainLfoFilterGain = lfoFilterGain;
    ambientRainLfoVolGain = lfoVolGain;

    // Start organic raindrop patter generator
    scheduleNextRaindropLoop(ctx, gain);
  } catch (err) {
    console.error('Ambient rain audio error:', err);
  }
}

// Built-in Retro Lo-Fi synth player
let musicInterval: NodeJS.Timeout | null = null;
let isLofiPlaying = false;

export function toggleRetroLofi(enable: boolean, volume = 0.08) {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    if (!enable) {
      isLofiPlaying = false;
      if (musicInterval) {
        clearInterval(musicInterval);
        musicInterval = null;
      }
      return;
    }

    if (isLofiPlaying) return;
    isLofiPlaying = true;

    // Cozy jazz/lo-fi chords: Cmaj7, Am7, Dm7, G7 in gentle 8-bit soft pulse
    const chords = [
      [261.63, 329.63, 392.00, 493.88], // Cmaj7
      [220.00, 261.63, 329.63, 392.00], // Am7
      [293.66, 349.23, 440.00, 523.25], // Dm7
      [196.00, 246.94, 293.66, 349.23], // G7
    ];

    let chordIdx = 0;
    const playChord = () => {
      if (!isLofiPlaying) return;
      const currentChord = chords[chordIdx % chords.length];
      chordIdx++;

      currentChord.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const filter = ctx.createBiquadFilter();

        osc.type = i === 0 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(freq, ctx.currentTime);

        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(600, ctx.currentTime);

        const startTime = ctx.currentTime + i * 0.04;
        gain.gain.setValueAtTime(0.001, startTime);
        gain.gain.linearRampToValueAtTime(volume / (i === 0 ? 1 : 1.8), startTime + 0.1);
        gain.gain.exponentialRampToValueAtTime(0.0001, startTime + 1.8);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);

        osc.start(startTime);
        osc.stop(startTime + 1.9);
      });
    };

    playChord();
    musicInterval = setInterval(playChord, 2000);
  } catch {
    // Ignore
  }
}

