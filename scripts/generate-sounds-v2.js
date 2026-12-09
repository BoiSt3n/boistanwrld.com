const fs = require('fs');
const path = require('path');
const lamejs = require('lamejs');

const audioDir = path.join(__dirname, '..', 'Frontend', 'audio');

if (!fs.existsSync(audioDir)) {
  fs.mkdirSync(audioDir, { recursive: true });
}

// -----------------------------------------------------------------------------
// DSP Helpers
// -----------------------------------------------------------------------------

function applyLPF(samples, cutoffHz, sampleRate = 44100) {
  const rc = 1.0 / (cutoffHz * 2 * Math.PI);
  const dt = 1.0 / sampleRate;
  const alpha = dt / (rc + dt);
  const output = new Float32Array(samples.length);
  let prev = 0;
  for (let i = 0; i < samples.length; i++) {
    output[i] = prev + alpha * (samples[i] - prev);
    prev = output[i];
  }
  return output;
}

function applyHPF(samples, cutoffHz, sampleRate = 44100) {
  const rc = 1.0 / (cutoffHz * 2 * Math.PI);
  const dt = 1.0 / sampleRate;
  const alpha = rc / (rc + dt);
  const output = new Float32Array(samples.length);
  let prevInput = 0;
  let prevOutput = 0;
  for (let i = 0; i < samples.length; i++) {
    output[i] = alpha * (prevOutput + samples[i] - prevInput);
    prevInput = samples[i];
    prevOutput = output[i];
  }
  return output;
}

function applyDelay(samples, delayTimeMs, feedback, mix, sampleRate = 44100) {
  const delaySamples = Math.floor(delayTimeMs * sampleRate / 1000);
  const output = new Float32Array(samples.length);
  const delayBuffer = new Float32Array(delaySamples);
  let delayIndex = 0;
  
  for (let i = 0; i < samples.length; i++) {
    const delaySample = delayBuffer[delayIndex];
    output[i] = samples[i] * (1 - mix) + delaySample * mix;
    delayBuffer[delayIndex] = samples[i] + delaySample * feedback;
    delayIndex = (delayIndex + 1) % delaySamples;
  }
  return output;
}

function generateNoise(length) {
  const noise = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    noise[i] = Math.random() * 2 - 1;
  }
  return noise;
}

// -----------------------------------------------------------------------------
// Texture Generators
// -----------------------------------------------------------------------------

function generateVinylCrackle(length, density = 0.0005, sampleRate = 44100) {
  const output = new Float32Array(length);
  // Warm low rumble
  for (let i = 0; i < length; i++) {
    output[i] = Math.sin(2 * Math.PI * 50 * i / sampleRate) * 0.02;
  }
  // Crackle pops
  for (let i = 0; i < length; i++) {
    if (Math.random() < density) {
      const popHeight = (Math.random() * 2 - 1) * 0.4;
      const popDecay = Math.random() * 0.006 + 0.002;
      const popSamples = Math.floor(popDecay * sampleRate);
      for (let j = 0; j < popSamples && (i + j) < length; j++) {
        output[i + j] += popHeight * Math.exp(-j / (popSamples * 0.15));
      }
    }
  }
  // Hiss
  let hiss = generateNoise(length);
  hiss = applyHPF(hiss, 2000, sampleRate);
  for (let i = 0; i < length; i++) {
    output[i] += hiss[i] * 0.03;
  }
  return output;
}

function generateLoopCrossfade(rawSamples, rawLength, crossfadeSamples) {
  const looped = new Float32Array(rawLength);
  for (let i = 0; i < rawLength; i++) {
    looped[i] = rawSamples[i];
  }
  for (let i = 0; i < crossfadeSamples; i++) {
    const alpha = i / crossfadeSamples;
    const endIdx = rawLength + i;
    looped[i] = rawSamples[endIdx] * (1 - alpha) + rawSamples[i] * alpha;
  }
  return looped;
}

// -----------------------------------------------------------------------------
// Encoding & File Writing
// -----------------------------------------------------------------------------

function float32ToInt16(samples) {
  const int16 = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1.0, Math.min(1.0, samples[i]));
    int16[i] = s < 0 ? s * 0x8000 : s * 0x7FFF;
  }
  return int16;
}

function writeMp3(filename, samples, sampleRate = 44100, kbps = 128) {
  const int16Samples = float32ToInt16(samples);
  const mp3encoder = new lamejs.Mp3Encoder(1, sampleRate, kbps);
  const mp3Data = [];
  
  const chunkSize = 1152;
  for (let i = 0; i < int16Samples.length; i += chunkSize) {
    const chunk = int16Samples.subarray(i, i + chunkSize);
    const mp3buf = mp3encoder.encodeBuffer(chunk);
    if (mp3buf.length > 0) {
      mp3Data.push(Buffer.from(mp3buf));
    }
  }
  
  const mp3buf = mp3encoder.flush();
  if (mp3buf.length > 0) {
    mp3Data.push(Buffer.from(mp3buf));
  }
  
  const finalBuffer = Buffer.concat(mp3Data);
  const filePath = path.join(audioDir, filename);
  fs.writeFileSync(filePath, finalBuffer);
  console.log(`Generated: ${filename} (${(finalBuffer.length / 1024).toFixed(1)} KB)`);
}

// -----------------------------------------------------------------------------
// Audio Synthesis Engine
// -----------------------------------------------------------------------------

// 1. ambient-foundation-loop.mp3
function makeAmbientFoundationLoop(sampleRate = 44100) {
  const duration = 30.0; // 30 seconds
  const rawLength = Math.floor(duration * sampleRate);
  const xfadeTime = 0.50; // 500ms
  const xfadeSamples = Math.floor(xfadeTime * sampleRate);
  const totalLength = rawLength + xfadeSamples;
  
  const samples = new Float32Array(totalLength);
  const vinyl = generateVinylCrackle(totalLength, 0.0003, sampleRate);
  
  // Warm pad foundation (C3, G3, C4)
  const freqs = [130.81, 196.00, 261.63];
  for (let i = 0; i < totalLength; i++) {
    let s = 0;
    freqs.forEach(freq => {
      s += Math.sin(2 * Math.PI * freq * i / sampleRate);
      s += Math.sin(2 * Math.PI * (freq * 1.002) * i / sampleRate) * 0.4;
    });
    samples[i] = s / (freqs.length * 1.4);
  }
  
  const warmPad = applyLPF(samples, 350, sampleRate);
  
  const mixed = new Float32Array(totalLength);
  for (let i = 0; i < totalLength; i++) {
    mixed[i] = warmPad[i] * 0.8 + vinyl[i] * 0.2;
  }
  
  const output = generateLoopCrossfade(mixed, rawLength, xfadeSamples);
  for (let i = 0; i < output.length; i++) {
    output[i] *= 0.08; // Perceived level -22dB
  }
  return output;
}

// 2. melodic-undertone-loop.mp3
function makeMelodicUndertoneLoop(sampleRate = 44100) {
  const duration = 45.0; // 45 seconds
  const rawLength = Math.floor(duration * sampleRate);
  const xfadeTime = 1.0; // 1s
  const xfadeSamples = Math.floor(xfadeTime * sampleRate);
  const totalLength = rawLength + xfadeSamples;
  
  const samples = new Float32Array(totalLength);
  
  // Slowly playing chords: Cmaj9 -> Am9 -> Fmaj9 -> G11
  // We'll simulate this by sweeping harmonics over long periods
  const chordTimeline = [
    { start: 0, end: 11, chord: [130.81, 164.81, 196.00, 246.94, 293.66] }, // Cmaj9 (C3, E3, G3, B3, D4)
    { start: 11, end: 22, chord: [110.00, 130.81, 164.81, 196.00, 220.00] }, // Am9 (A2, C3, E3, G3, A3)
    { start: 22, end: 33, chord: [87.31, 130.81, 174.61, 218.27, 261.63] },  // Fmaj9 (F2, C3, F3, A3, C4)
    { start: 33, end: 45, chord: [98.00, 146.83, 196.00, 261.63, 293.66] }   // G11 (G2, D3, G3, C4, D4)
  ];
  
  for (let i = 0; i < totalLength; i++) {
    const t = i / sampleRate;
    // Find current chord
    let activeChord = chordTimeline[3].chord;
    for (let c = 0; c < chordTimeline.length; c++) {
      if (t >= chordTimeline[c].start && t < chordTimeline[c].end) {
        activeChord = chordTimeline[c].chord;
        break;
      }
    }
    
    let s = 0;
    activeChord.forEach((freq, idx) => {
      // Add very slow envelope to each chord voice to feel organic/ambient
      const voiceMod = Math.sin(t * Math.PI * 0.15 + idx) * 0.5 + 0.5;
      s += Math.sin(2 * Math.PI * freq * i / sampleRate) * voiceMod;
    });
    samples[i] = s / activeChord.length;
  }
  
  const warmMelody = applyLPF(samples, 500, sampleRate);
  const delayed = applyDelay(warmMelody, 80, 0.4, 0.3, sampleRate);
  
  const output = generateLoopCrossfade(delayed, rawLength, xfadeSamples);
  for (let i = 0; i < output.length; i++) {
    output[i] *= 0.05; // Perceived level -26dB
  }
  return output;
}

// 3. silence-breath-texture.mp3
function makeSilenceBreathTexture(sampleRate = 44100) {
  const duration = 20.0;
  const rawLength = Math.floor(duration * sampleRate);
  const xfadeSamples = Math.floor(0.5 * sampleRate);
  const totalLength = rawLength + xfadeSamples;
  
  const noise = generateNoise(totalLength);
  const hpNoise = applyHPF(noise, 1800, sampleRate);
  
  const output = new Float32Array(totalLength);
  for (let i = 0; i < totalLength; i++) {
    const t = i / sampleRate;
    // Slow breathing envelope: 4-second breath cycle
    const breath = Math.sin(t * Math.PI * 0.5) * 0.4 + 0.6;
    output[i] = hpNoise[i] * breath;
  }
  
  const looped = generateLoopCrossfade(output, rawLength, xfadeSamples);
  for (let i = 0; i < looped.length; i++) {
    looped[i] *= 0.03; // Perceived level -30dB
  }
  return looped;
}

// 4. letters-ambience-loop.mp3
function makeLettersAmbienceLoop(sampleRate = 44100) {
  const duration = 30.0;
  const rawLength = Math.floor(duration * sampleRate);
  const xfadeSamples = Math.floor(0.5 * sampleRate);
  const totalLength = rawLength + xfadeSamples;
  
  const noise = generateNoise(totalLength);
  let hpNoise = applyHPF(noise, 2200, sampleRate);
  
  // Simulate pen writing clicks/scratches
  const output = new Float32Array(totalLength);
  for (let i = 0; i < totalLength; i++) {
    output[i] = hpNoise[i] * 0.05;
    // Add random writing bursts
    if (Math.random() < 0.0003) {
      const scratchLen = Math.floor((Math.random() * 0.08 + 0.02) * sampleRate);
      for (let j = 0; j < scratchLen && (i + j) < totalLength; j++) {
        const amp = Math.sin((j / scratchLen) * Math.PI);
        output[i + j] += hpNoise[i + j] * amp * 0.4;
      }
    }
  }
  
  const looped = generateLoopCrossfade(output, rawLength, xfadeSamples);
  for (let i = 0; i < looped.length; i++) {
    looped[i] *= 0.06; // Perceived level -24dB
  }
  return looped;
}

// 5. visual-ambience-loop.mp3
function makeVisualAmbienceLoop(sampleRate = 44100) {
  const duration = 40.0;
  const rawLength = Math.floor(duration * sampleRate);
  const xfadeSamples = Math.floor(0.5 * sampleRate);
  const totalLength = rawLength + xfadeSamples;
  
  const samples = new Float32Array(totalLength);
  const noise = generateNoise(totalLength);
  
  // Deep low-pass filter swept ambient drone
  let prevVal = 0;
  for (let i = 0; i < totalLength; i++) {
    const t = i / sampleRate;
    const cutoff = 150 + 200 * Math.sin(t * Math.PI * 0.08); // slow sweep
    const rc = 1.0 / (cutoff * 2 * Math.PI);
    const dt = 1.0 / sampleRate;
    const alpha = dt / (rc + dt);
    
    samples[i] = prevVal + alpha * (noise[i] - prevVal);
    prevVal = samples[i];
  }
  
  // Add a very low sub chord (E2=82.41Hz, B2=123.47Hz)
  for (let i = 0; i < totalLength; i++) {
    samples[i] += Math.sin(2 * Math.PI * 82.41 * i / sampleRate) * 0.45;
    samples[i] += Math.sin(2 * Math.PI * 123.47 * i / sampleRate) * 0.30;
  }
  
  const looped = generateLoopCrossfade(samples, rawLength, xfadeSamples);
  for (let i = 0; i < looped.length; i++) {
    looped[i] *= 0.06; // -24dB
  }
  return looped;
}

// 6. live-ambience-loop.mp3
function makeLiveAmbienceLoop(sampleRate = 44100) {
  const duration = 35.0;
  const rawLength = Math.floor(duration * sampleRate);
  const xfadeSamples = Math.floor(0.5 * sampleRate);
  const totalLength = rawLength + xfadeSamples;
  
  const samples = new Float32Array(totalLength);
  
  // Crowd murmur: low-passed noise + random soft human whispers
  const noise = generateNoise(totalLength);
  const murmur = applyLPF(noise, 250, sampleRate);
  
  // Soft thumping pulse (like bass bleed at a concert - 60 BPM)
  const pulseInterval = Math.floor(1.0 * sampleRate); // 1 thump per second
  for (let i = 0; i < totalLength; i++) {
    samples[i] = murmur[i] * 0.6;
    
    const pulseOffset = i % pulseInterval;
    if (pulseOffset < 0.15 * sampleRate) {
      const amp = Math.exp(-pulseOffset / (0.04 * sampleRate));
      samples[i] += Math.sin(2 * Math.PI * 65.0 * pulseOffset / sampleRate) * 0.4 * amp;
    }
  }
  
  const looped = generateLoopCrossfade(samples, rawLength, xfadeSamples);
  for (let i = 0; i < looped.length; i++) {
    looped[i] *= 0.06; // -24dB
  }
  return looped;
}

// 7. personal-ambience-loop.mp3
function makePersonalAmbienceLoop(sampleRate = 44100) {
  const duration = 30.0;
  const rawLength = Math.floor(duration * sampleRate);
  const xfadeSamples = Math.floor(0.5 * sampleRate);
  const totalLength = rawLength + xfadeSamples;
  
  const samples = new Float32Array(totalLength);
  const vinyl = generateVinylCrackle(totalLength, 0.0002, sampleRate);
  
  // Intimate studio tape hiss + breathing (G#2=103.83Hz, D#3=155.56Hz)
  const freqs = [103.83, 155.56];
  for (let i = 0; i < totalLength; i++) {
    let s = 0;
    freqs.forEach(freq => {
      s += Math.sin(2 * Math.PI * freq * i / sampleRate);
    });
    samples[i] = s / 2;
  }
  
  const warmPad = applyLPF(samples, 300, sampleRate);
  
  const mixed = new Float32Array(totalLength);
  for (let i = 0; i < totalLength; i++) {
    mixed[i] = warmPad[i] * 0.5 + vinyl[i] * 0.5;
  }
  
  const looped = generateLoopCrossfade(mixed, rawLength, xfadeSamples);
  for (let i = 0; i < looped.length; i++) {
    looped[i] *= 0.06; // -24dB
  }
  return looped;
}

// 8. music-ambience-loop.mp3
function makeMusicAmbienceLoop(sampleRate = 44100) {
  const duration = 40.0;
  const rawLength = Math.floor(duration * sampleRate);
  const xfadeSamples = Math.floor(0.5 * sampleRate);
  const totalLength = rawLength + xfadeSamples;
  
  const samples = new Float32Array(totalLength);
  const noise = generateNoise(totalLength);
  
  // Sub bass hum (98Hz - G2) + very high-passed ambient clicks
  const warmSub = new Float32Array(totalLength);
  for (let i = 0; i < totalLength; i++) {
    warmSub[i] = Math.sin(2 * Math.PI * 98.0 * i / sampleRate) * 0.45;
  }
  const filteredSub = applyLPF(warmSub, 150, sampleRate);
  
  let hpClicks = applyHPF(noise, 3000, sampleRate);
  
  const mixed = new Float32Array(totalLength);
  for (let i = 0; i < totalLength; i++) {
    mixed[i] = filteredSub[i] * 0.7 + hpClicks[i] * 0.3 * (Math.sin(i * 0.0002) * 0.4 + 0.6);
  }
  
  const looped = generateLoopCrossfade(mixed, rawLength, xfadeSamples);
  for (let i = 0; i < looped.length; i++) {
    looped[i] *= 0.06; // -24dB
  }
  return looped;
}

// 9. hover-shimmer.mp3
function makeHoverShimmer(sampleRate = 44100) {
  const duration = 0.15; // 150ms
  const length = Math.floor(duration * sampleRate);
  const samples = new Float32Array(length);
  
  const startFreq = 380;
  const endFreq = 580;
  let phase = 0;
  for (let i = 0; i < length; i++) {
    const t = i / length;
    const freq = startFreq + (endFreq - startFreq) * t;
    phase += 2 * Math.PI * freq / sampleRate;
    samples[i] = Math.sin(phase) * 0.4;
  }
  
  let noise = generateNoise(length);
  noise = applyLPF(noise, 750, sampleRate);
  noise = applyHPF(noise, 250, sampleRate);
  
  for (let i = 0; i < length; i++) {
    const t = i / length;
    const env = Math.sin(t * Math.PI);
    samples[i] = (samples[i] * 0.45 + noise[i] * 0.55) * env;
  }
  
  const output = applyDelay(samples, 30, 0.45, 0.22, sampleRate);
  for (let i = 0; i < length; i++) {
    output[i] *= 0.12; // -18dB
  }
  return output;
}

// 10. click-confirmation.mp3
function makeClickConfirmation(sampleRate = 44100) {
  const duration = 0.20; // 200ms
  const length = Math.floor(duration * sampleRate);
  const samples = new Float32Array(length);
  
  // Tap click
  const tapDecay = 0.012 * sampleRate;
  for (let i = 0; i < Math.min(length, tapDecay * 3); i++) {
    const amp = Math.exp(-i / tapDecay);
    samples[i] = Math.sin(2 * Math.PI * 920.0 * i / sampleRate) * 0.6 * amp;
  }
  
  const clickLength = Math.floor(0.005 * sampleRate);
  for (let i = 0; i < clickLength; i++) {
    samples[i] += (Math.random() * 2 - 1) * 0.4;
  }
  
  const filteredClick = applyHPF(samples, 700, sampleRate);
  for (let i = 0; i < length; i++) {
    samples[i] = filteredClick[i];
  }
  
  // Soft confirmation chime (523.25Hz - C5)
  const chimeStart = Math.floor(0.04 * sampleRate);
  const chimeLength = length - chimeStart;
  for (let i = 0; i < chimeLength; i++) {
    const amp = Math.exp(-i / (0.02 * sampleRate));
    samples[chimeStart + i] += Math.sin(2 * Math.PI * 523.25 * i / sampleRate) * 0.3 * amp;
  }
  
  const output = applyDelay(samples, 25, 0.3, 0.18, sampleRate);
  for (let i = 0; i < length; i++) {
    output[i] *= 0.20; // -14dB
  }
  return output;
}

// 11. letter-unfold-swell.mp3 (HERO)
function makeLetterUnfoldSwell(sampleRate = 44100) {
  const duration = 0.70; // 700ms
  const length = Math.floor(duration * sampleRate);
  const samples = new Float32Array(length);
  
  const crackle = generateVinylCrackle(length, 0.0007, sampleRate);
  
  // Lush pad chord: Cmaj9 (C3, E3, G3, B3, D4)
  const freqs = [130.81, 164.81, 196.00, 246.94, 293.66];
  const pad = new Float32Array(length);
  const attack = Math.floor(0.35 * sampleRate);
  const decay = length - attack;
  
  for (let i = 0; i < length; i++) {
    let s = 0;
    freqs.forEach(freq => {
      s += Math.sin(2 * Math.PI * freq * i / sampleRate);
      s += Math.sin(2 * Math.PI * (freq * 1.002) * i / sampleRate) * 0.45;
      s += Math.sin(2 * Math.PI * (freq * 0.998) * i / sampleRate) * 0.45;
    });
    s /= (freqs.length * 1.8);
    
    let amp = 0;
    if (i < attack) {
      amp = i / attack;
    } else {
      amp = 1.0 - (i - attack) / decay;
    }
    amp = Math.sin(amp * Math.PI / 2);
    pad[i] = s * amp;
  }
  
  const warmPad = applyLPF(pad, 650, sampleRate);
  
  // Paper rustling
  let rustle = generateNoise(length);
  rustle = applyHPF(rustle, 1300, sampleRate);
  for (let i = 0; i < length; i++) {
    const t = i / length;
    const mod = Math.sin(t * Math.PI) * (0.3 + 0.7 * Math.sin(t * Math.PI * 5) * Math.sin(t * Math.PI * 10));
    rustle[i] *= Math.max(0, mod);
  }
  
  for (let i = 0; i < length; i++) {
    samples[i] = warmPad[i] * 0.6 + rustle[i] * 0.35 + crackle[i] * 0.05;
  }
  
  const output = applyDelay(samples, 65, 0.45, 0.35, sampleRate);
  for (let i = 0; i < length; i++) {
    output[i] *= 0.39; // -8dB
  }
  return output;
}

// 12. transition-flow.mp3
function makeTransitionFlow(sampleRate = 44100) {
  const duration = 0.50; // 500ms
  const length = Math.floor(duration * sampleRate);
  const samples = new Float32Array(length);
  
  // Sine sweep + warm pad wash
  const sweepStart = 110.0;
  const sweepEnd = 330.0;
  let phase = 0;
  const attack = Math.floor(0.15 * sampleRate);
  const decay = length - attack;
  
  for (let i = 0; i < length; i++) {
    const t = i / length;
    const freq = sweepStart + (sweepEnd - sweepStart) * Math.sin(t * Math.PI / 2);
    phase += 2 * Math.PI * freq / sampleRate;
    
    let amp = 0;
    if (i < attack) {
      amp = i / attack;
    } else {
      amp = 1.0 - (i - attack) / decay;
    }
    amp = Math.sin(amp * Math.PI / 2);
    samples[i] = Math.sin(phase) * 0.5 * amp;
  }
  
  const warmWash = applyLPF(samples, 450, sampleRate);
  const output = applyDelay(warmWash, 50, 0.35, 0.25, sampleRate);
  for (let i = 0; i < length; i++) {
    output[i] *= 0.16; // -16dB
  }
  return output;
}

// 13. input-focus-whisper.mp3
function makeInputFocusWhisper(sampleRate = 44100) {
  const duration = 0.25; // 250ms
  const length = Math.floor(duration * sampleRate);
  const samples = new Float32Array(length);
  
  const pad = new Float32Array(length);
  const attack = Math.floor(0.08 * sampleRate);
  const decay = length - attack;
  for (let i = 0; i < length; i++) {
    const s = Math.sin(2 * Math.PI * 220.0 * i / sampleRate); // A3
    let amp = 0;
    if (i < attack) {
      amp = i / attack;
    } else {
      amp = 1.0 - (i - attack) / decay;
    }
    amp = Math.sin(amp * Math.PI / 2);
    pad[i] = s * amp;
  }
  const warmPad = applyLPF(pad, 350, sampleRate);
  
  let noise = generateNoise(length);
  noise = applyHPF(noise, 2500, sampleRate);
  for (let i = 0; i < length; i++) {
    const t = i / length;
    const mod = Math.sin(t * Math.PI * 4) * Math.sin(t * Math.PI * 1.2);
    noise[i] *= Math.max(0, mod);
  }
  
  for (let i = 0; i < length; i++) {
    samples[i] = warmPad[i] * 0.55 + noise[i] * 0.45;
  }
  
  const output = applyDelay(samples, 35, 0.3, 0.18, sampleRate);
  for (let i = 0; i < length; i++) {
    output[i] *= 0.11; // -19dB
  }
  return output;
}

// 14. form-submit-seal.mp3
function makeFormSubmitSeal(sampleRate = 44100) {
  const duration = 0.45; // 450ms
  const length = Math.floor(duration * sampleRate);
  const samples = new Float32Array(length);
  
  // Envelope seal low thud
  const thudDecay = 0.045 * sampleRate;
  for (let i = 0; i < Math.min(length, thudDecay * 4); i++) {
    const amp = Math.exp(-i / thudDecay);
    samples[i] = Math.sin(2 * Math.PI * 105.0 * i / sampleRate) * 0.65 * amp;
  }
  
  // Chime chord (C5, E5, G5)
  const notes = [523.25, 659.25, 783.99];
  const delays = [0.05, 0.12, 0.19];
  const noteSamples = 0.15 * sampleRate;
  
  delays.forEach((delay, idx) => {
    const startIdx = Math.floor(delay * sampleRate);
    const freq = notes[idx];
    for (let i = 0; i < noteSamples && (startIdx + i) < length; i++) {
      const amp = Math.exp(-i / (0.03 * sampleRate));
      const wave = Math.sin(2 * Math.PI * freq * i / sampleRate) * 0.6 +
                   Math.sin(2 * Math.PI * freq * 2.0 * i / sampleRate) * 0.25 +
                   Math.sin(2 * Math.PI * freq * 3.0 * i / sampleRate) * 0.15;
      samples[startIdx + i] += wave * 0.25 * amp;
    }
  });
  
  const output = applyDelay(samples, 45, 0.4, 0.25, sampleRate);
  for (let i = 0; i < length; i++) {
    output[i] *= 0.28; // -12dB
  }
  return output;
}

// 15. streaming-gateway.mp3
function makeStreamingGateway(sampleRate = 44100) {
  const duration = 0.35; // 350ms
  const length = Math.floor(duration * sampleRate);
  const samples = new Float32Array(length);
  
  // Whoosh noise sweep + chime
  let noise = generateNoise(length);
  const sweptNoise = new Float32Array(length);
  let prevVal = 0;
  for (let i = 0; i < length; i++) {
    const t = i / length;
    const cutoff = 300 + 800 * Math.sin(t * Math.PI);
    const rc = 1.0 / (cutoff * 2 * Math.PI);
    const dt = 1.0 / sampleRate;
    const alpha = dt / (rc + dt);
    sweptNoise[i] = prevVal + alpha * (noise[i] - prevVal);
    prevVal = sweptNoise[i];
  }
  
  const chimeFreq = 880.0; // A5
  const chimeStart = Math.floor(0.05 * sampleRate);
  const chimeLength = length - chimeStart;
  for (let i = 0; i < chimeLength; i++) {
    const amp = Math.exp(-i / (0.04 * sampleRate));
    samples[chimeStart + i] += Math.sin(2 * Math.PI * chimeFreq * i / sampleRate) * 0.35 * amp;
  }
  
  for (let i = 0; i < length; i++) {
    const t = i / length;
    const env = Math.sin(t * Math.PI);
    samples[i] = samples[i] * 0.5 + sweptNoise[i] * 0.5 * env;
  }
  
  const output = applyDelay(samples, 40, 0.35, 0.22, sampleRate);
  for (let i = 0; i < length; i++) {
    output[i] *= 0.22; // -13dB
  }
  return output;
}

// 16. gentle-decline.mp3
function makeGentleDecline(sampleRate = 44100) {
  const duration = 0.20; // 200ms
  const length = Math.floor(duration * sampleRate);
  const samples = new Float32Array(length);
  
  const freq = 135.0;
  for (let i = 0; i < length; i++) {
    const amp = Math.exp(-i / (0.045 * sampleRate));
    samples[i] = (Math.sin(2 * Math.PI * freq * i / sampleRate) * 0.75 +
                  Math.sin(2 * Math.PI * freq * 1.5 * i / sampleRate) * 0.25) * amp;
  }
  
  const warmTone = applyLPF(samples, 200, sampleRate);
  for (let i = 0; i < length; i++) {
    warmTone[i] *= 0.14; // -17dB
  }
  return warmTone;
}

// -----------------------------------------------------------------------------
// Generator Main Runner
// -----------------------------------------------------------------------------

function run() {
  console.log("Synthesizing 16 high-fidelity audio assets...");
  
  const sampleRate = 44100;
  
  const sounds = [
    { name: 'ambient-foundation-loop.mp3', fn: makeAmbientFoundationLoop, kbps: 64 },
    { name: 'melodic-undertone-loop.mp3', fn: makeMelodicUndertoneLoop, kbps: 64 },
    { name: 'silence-breath-texture.mp3', fn: makeSilenceBreathTexture, kbps: 64 },
    { name: 'letters-ambience-loop.mp3', fn: makeLettersAmbienceLoop, kbps: 64 },
    { name: 'visual-ambience-loop.mp3', fn: makeVisualAmbienceLoop, kbps: 64 },
    { name: 'live-ambience-loop.mp3', fn: makeLiveAmbienceLoop, kbps: 64 },
    { name: 'personal-ambience-loop.mp3', fn: makePersonalAmbienceLoop, kbps: 64 },
    { name: 'music-ambience-loop.mp3', fn: makeMusicAmbienceLoop, kbps: 64 },
    { name: 'hover-shimmer.mp3', fn: makeHoverShimmer },
    { name: 'click-confirmation.mp3', fn: makeClickConfirmation },
    { name: 'letter-unfold-swell.mp3', fn: makeLetterUnfoldSwell },
    { name: 'transition-flow.mp3', fn: makeTransitionFlow },
    { name: 'input-focus-whisper.mp3', fn: makeInputFocusWhisper },
    { name: 'form-submit-seal.mp3', fn: makeFormSubmitSeal },
    { name: 'streaming-gateway.mp3', fn: makeStreamingGateway },
    { name: 'gentle-decline.mp3', fn: makeGentleDecline }
  ];
  
  sounds.forEach(sound => {
    try {
      const samples = sound.fn(sampleRate);
      writeMp3(sound.name, samples, sampleRate, sound.kbps || 128);
    } catch (err) {
      console.error(`Failed to generate ${sound.name}:`, err);
    }
  });
  
  console.log("All 16 audio assets generated successfully.");
}

run();
