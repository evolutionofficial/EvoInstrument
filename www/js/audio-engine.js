/**
 * Evo Instrument — High-Output Procedural Web Audio Engine
 * Zero external samples needed -> instant load, 100% offline, ultra-low latency.
 */

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function midiToNoteName(midi) {
  const name = NOTE_NAMES[((midi % 12) + 12) % 12];
  const octave = Math.floor(midi / 12) - 1;
  return `${name}${octave}`;
}

function createNoiseBuffer(ctx, duration = 2.0) {
  const sampleRate = ctx.sampleRate;
  const length = Math.floor(sampleRate * duration);
  const buffer = ctx.createBuffer(2, length, sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
  }
  return buffer;
}

function createImpulseResponse(ctx, duration = 1.9, decay = 2.4) {
  const sampleRate = ctx.sampleRate;
  const length = Math.floor(sampleRate * duration);
  const impulse = ctx.createBuffer(2, length, sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    let last = 0;
    for (let i = 0; i < length; i++) {
      const env = Math.pow(1 - i / length, decay);
      last = last * 0.25 + (Math.random() * 2 - 1) * 0.75;
      data[i] = last * env * (ch === 0 ? 1 : 0.96);
    }
  }
  return impulse;
}

function createDistortionCurve(amount = 38) {
  const samples = 1024;
  const curve = new Float32Array(samples);
  const deg = Math.PI / 180;
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    curve[i] = ((3 + amount) * x * 20 * deg) / (Math.PI + amount * Math.abs(x));
  }
  return curve;
}

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.reverbSend = null;
    this.reverbNode = null;
    this.dryBus = null;
    this.noiseBuffer = null;
    this.distortionCurve = null;
    this.volume = 0.85;
    this.reverbLevel = 0.28;
    this.activeKeyboardVoices = new Map();
    this.sustain = false;
    this.sustainedVoices = new Set();
    this.openHatGain = null;
    this.ready = false;
  }

  ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AudioCtx({ latencyHint: 'interactive' });
      this.dryBus = this.ctx.createGain();
      this.dryBus.gain.value = 1.0;

      this.reverbNode = this.ctx.createConvolver();
      this.reverbNode.buffer = createImpulseResponse(this.ctx, 1.85, 2.5);
      this.reverbSend = this.ctx.createGain();
      this.reverbSend.gain.value = this.reverbLevel;
      this.reverbNode.connect(this.reverbSend);

      const lowShelf = this.ctx.createBiquadFilter();
      lowShelf.type = 'lowshelf'; lowShelf.frequency.value = 115; lowShelf.gain.value = 2.0;

      const presence = this.ctx.createBiquadFilter();
      presence.type = 'peaking'; presence.frequency.value = 2800; presence.Q.value = 0.9; presence.gain.value = 1.5;

      const compressor = this.ctx.createDynamicsCompressor();
      compressor.threshold.value = -16; compressor.knee.value = 12; compressor.ratio.value = 4.2;
      compressor.attack.value = 0.004; compressor.release.value = 0.14;

      const makeup = this.ctx.createGain(); makeup.gain.value = 1.55;

      const limiter = this.ctx.createDynamicsCompressor();
      limiter.threshold.value = -1.2; limiter.knee.value = 0; limiter.ratio.value = 20;
      limiter.attack.value = 0.001; limiter.release.value = 0.05;

      this.masterGain = this.ctx.createGain(); this.masterGain.gain.value = this.volume;

      this.dryBus.connect(lowShelf);
      this.reverbSend.connect(lowShelf);
      lowShelf.connect(presence);
      presence.connect(compressor);
      compressor.connect(makeup);
      makeup.connect(limiter);
      limiter.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      this.noiseBuffer = createNoiseBuffer(this.ctx, 2.0);
      this.distortionCurve = createDistortionCurve(42);
      this.ready = true;
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    return this.ctx;
  }

  unlock() {
    const ctx = this.ensureContext();
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const buf = ctx.createBuffer(1, 1, ctx.sampleRate);
    const src = ctx.createBufferSource();
    src.buffer = buf; src.connect(ctx.destination); src.start(0);
  }

  setVolume(val) {
    this.volume = Math.max(0, Math.min(1.2, val));
    if (this.masterGain && this.ctx) this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.02);
  }

  setReverb(val) {
    this.reverbLevel = Math.max(0, Math.min(0.85, val));
    if (this.reverbSend && this.ctx) this.reverbSend.gain.setTargetAtTime(this.reverbLevel, this.ctx.currentTime, 0.03);
  }

  setSustain(on) {
    this.sustain = Boolean(on);
    if (!this.sustain) {
      this.sustainedVoices.forEach((fn) => fn());
      this.sustainedVoices.clear();
    }
  }

  connectVoice(node, reverbAmount = 0.25) {
    node.connect(this.dryBus);
    if (reverbAmount > 0 && this.reverbNode) {
      const send = this.ctx.createGain(); send.gain.value = reverbAmount;
      node.connect(send); send.connect(this.reverbNode);
    }
  }

  noteOn(midi, voice = 'piano', velocity = 0.9) {
    const ctx = this.ensureContext();
    const now = ctx.currentTime;
    const freq = midiToFreq(midi);
    if (this.activeKeyboardVoices.has(midi)) {
      this.activeKeyboardVoices.get(midi)(true);
      this.activeKeyboardVoices.delete(midi);
    }
    let releaseFn;
    switch (voice) {
      case 'strings': releaseFn = this._playStrings(ctx, now, freq, velocity); break;
      case 'synth': releaseFn = this._playSynth(ctx, now, freq, velocity); break;
      case 'brass': releaseFn = this._playBrass(ctx, now, freq, velocity); break;
      case 'organ': releaseFn = this._playOrgan(ctx, now, freq, velocity); break;
      default: releaseFn = this._playPiano(ctx, now, freq, velocity); break;
    }
    this.activeKeyboardVoices.set(midi, releaseFn);
  }

  noteOff(midi) {
    const releaseFn = this.activeKeyboardVoices.get(midi);
    if (!releaseFn) return;
    this.activeKeyboardVoices.delete(midi);
    if (this.sustain) this.sustainedVoices.add(releaseFn);
    else releaseFn(false);
  }

  allNotesOff() {
    this.activeKeyboardVoices.forEach((fn) => fn(true));
    this.activeKeyboardVoices.clear();
    this.sustainedVoices.forEach((fn) => fn(true));
    this.sustainedVoices.clear();
  }

  _playPiano(ctx, now, freq, velocity) {
    const out = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(1600 + freq * 3.8 + velocity * 2600, 11000), now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(420, freq * 2.1), now + 1.45);
    filter.Q.value = 0.8;
    const osc1 = ctx.createOscillator(); osc1.type = 'triangle'; osc1.frequency.value = freq;
    const osc2 = ctx.createOscillator(); osc2.type = 'sine'; osc2.frequency.value = freq * 2; osc2.detune.value = 1.8;
    const osc3 = ctx.createOscillator(); osc3.type = 'sawtooth'; osc3.frequency.value = freq; osc3.detune.value = -2.2;
    const g1 = ctx.createGain(); g1.gain.value = 0.62;
    const g2 = ctx.createGain(); g2.gain.value = 0.24;
    const g3 = ctx.createGain(); g3.gain.value = 0.16;
    const hammer = ctx.createBufferSource(); hammer.buffer = this.noiseBuffer;
    const hFilter = ctx.createBiquadFilter(); hFilter.type = 'bandpass'; hFilter.frequency.value = Math.min(3800, freq * 4.5 + 800); hFilter.Q.value = 1.6;
    const hGain = ctx.createGain(); hGain.gain.setValueAtTime(0.24 * velocity, now); hGain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    osc1.connect(g1).connect(filter); osc2.connect(g2).connect(filter); osc3.connect(g3).connect(filter);
    hammer.connect(hFilter).connect(hGain).connect(filter); filter.connect(out);
    const decayTime = Math.max(1.2, 4.4 - (freq / 700));
    out.gain.setValueAtTime(0.001, now);
    out.gain.linearRampToValueAtTime(0.62 * velocity, now + 0.006);
    out.gain.exponentialRampToValueAtTime(0.22 * velocity, now + 0.28);
    out.gain.exponentialRampToValueAtTime(0.0008, now + decayTime);
    this.connectVoice(out, 0.32);
    osc1.start(now); osc2.start(now); osc3.start(now); hammer.start(now); hammer.stop(now + 0.06);
    const stopTime = now + decayTime + 0.1; osc1.stop(stopTime); osc2.stop(stopTime); osc3.stop(stopTime);
    let released = false;
    return (fast = false) => {
      if (released) return; released = true;
      const t = ctx.currentTime; const rel = fast ? 0.06 : 0.28;
      out.gain.cancelScheduledValues(t);
      out.gain.setValueAtTime(Math.max(0.001, out.gain.value), t);
      out.gain.exponentialRampToValueAtTime(0.0005, t + rel);
      try { osc1.stop(t + rel + 0.02); osc2.stop(t + rel + 0.02); osc3.stop(t + rel + 0.02); } catch (_) {}
    };
  }

  _playStrings(ctx, now, freq, velocity) {
    const out = ctx.createGain();
    const filter = ctx.createBiquadFilter(); filter.type = 'lowpass';
    filter.frequency.setValueAtTime(750, now);
    filter.frequency.linearRampToValueAtTime(Math.min(3600, freq * 5.2 + 900), now + 0.55);
    filter.Q.value = 0.7;
    const lfo = ctx.createOscillator(); const lfoGain = ctx.createGain();
    lfo.frequency.value = 5.4; lfoGain.gain.value = freq * 0.005; lfo.connect(lfoGain);
    const oscs = [-11, -3.5, 4, 11.5].map((d, idx) => {
      const osc = ctx.createOscillator(); osc.type = idx % 2 === 0 ? 'sawtooth' : 'triangle';
      osc.frequency.value = freq; osc.detune.value = d; lfoGain.connect(osc.frequency);
      const g = ctx.createGain(); g.gain.value = 0.14; osc.connect(g).connect(filter); osc.start(now); return osc;
    });
    filter.connect(out); out.gain.setValueAtTime(0.001, now); out.gain.linearRampToValueAtTime(0.5 * velocity, now + 0.28);
    this.connectVoice(out, 0.55); lfo.start(now);
    let released = false;
    return (fast = false) => {
      if (released) return; released = true;
      const t = ctx.currentTime; const rel = fast ? 0.1 : 0.65;
      out.gain.cancelScheduledValues(t); out.gain.setValueAtTime(Math.max(0.001, out.gain.value), t);
      out.gain.exponentialRampToValueAtTime(0.0005, t + rel);
      oscs.forEach((o) => { try { o.stop(t + rel + 0.03); } catch (_) {} });
      try { lfo.stop(t + rel + 0.03); } catch (_) {}
    };
  }

  _playSynth(ctx, now, freq, velocity) {
    const out = ctx.createGain();
    const filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.Q.value = 3.2;
    filter.frequency.setValueAtTime(Math.min(9000, freq * 8 + 1800), now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(450, freq * 2.4), now + 0.35);
    const osc1 = ctx.createOscillator(); osc1.type = 'sawtooth'; osc1.frequency.value = freq; osc1.detune.value = -9;
    const osc2 = ctx.createOscillator(); osc2.type = 'sawtooth'; osc2.frequency.value = freq; osc2.detune.value = 9;
    const sub = ctx.createOscillator(); sub.type = 'square'; sub.frequency.value = freq * 0.5;
    const g1 = ctx.createGain(); g1.gain.value = 0.26;
    const g2 = ctx.createGain(); g2.gain.value = 0.26;
    const gSub = ctx.createGain(); gSub.gain.value = 0.14;
    osc1.connect(g1).connect(filter); osc2.connect(g2).connect(filter); sub.connect(gSub).connect(filter);
    filter.connect(out);
    out.gain.setValueAtTime(0.001, now); out.gain.linearRampToValueAtTime(0.55 * velocity, now + 0.015);
    out.gain.exponentialRampToValueAtTime(0.42 * velocity, now + 0.18);
    this.connectVoice(out, 0.35); osc1.start(now); osc2.start(now); sub.start(now);
    let released = false;
    return (fast = false) => {
      if (released) return; released = true;
      const t = ctx.currentTime; const rel = fast ? 0.06 : 0.24;
      out.gain.cancelScheduledValues(t); out.gain.setValueAtTime(Math.max(0.001, out.gain.value), t);
      out.gain.exponentialRampToValueAtTime(0.0005, t + rel);
      try { osc1.stop(t + rel + 0.02); osc2.stop(t + rel + 0.02); sub.stop(t + rel + 0.02); } catch (_) {}
    };
  }

  _playBrass(ctx, now, freq, velocity) {
    const out = ctx.createGain();
    const filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.Q.value = 1.6;
    filter.frequency.setValueAtTime(380, now);
    filter.frequency.exponentialRampToValueAtTime(Math.min(5800, freq * 6 + 1200), now + 0.09);
    filter.frequency.exponentialRampToValueAtTime(Math.min(3400, freq * 3.8 + 600), now + 0.35);
    const formant = ctx.createBiquadFilter(); formant.type = 'peaking'; formant.frequency.value = 1150; formant.Q.value = 1.2; formant.gain.value = 3.5;
    const oscs = [-6, 0, 6].map((det) => {
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = freq; o.detune.value = det;
      const g = ctx.createGain(); g.gain.value = 0.21; o.connect(g).connect(filter); o.start(now); return o;
    });
    filter.connect(formant).connect(out);
    out.gain.setValueAtTime(0.001, now); out.gain.linearRampToValueAtTime(0.6 * velocity, now + 0.065);
    out.gain.linearRampToValueAtTime(0.46 * velocity, now + 0.22);
    this.connectVoice(out, 0.32);
    let released = false;
    return (fast = false) => {
      if (released) return; released = true;
      const t = ctx.currentTime; const rel = fast ? 0.06 : 0.22;
      out.gain.cancelScheduledValues(t); out.gain.setValueAtTime(Math.max(0.001, out.gain.value), t);
      out.gain.exponentialRampToValueAtTime(0.0005, t + rel);
      oscs.forEach((o) => { try { o.stop(t + rel + 0.02); } catch (_) {} });
    };
  }

  _playOrgan(ctx, now, freq, velocity) {
    const out = ctx.createGain();
    const lfo = ctx.createOscillator(); const lfoGain = ctx.createGain();
    lfo.frequency.value = 6.2; lfoGain.gain.value = 0.04; lfo.connect(lfoGain).connect(out.gain);
    const drawbars = [
      { mult: 0.5, gain: 0.28 }, { mult: 1.0, gain: 0.38 }, { mult: 1.5, gain: 0.14 },
      { mult: 2.0, gain: 0.26 }, { mult: 3.0, gain: 0.13 }, { mult: 4.0, gain: 0.10 },
    ];
    const oscs = drawbars.map((db) => {
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = freq * db.mult;
      const g = ctx.createGain(); g.gain.value = db.gain * 0.62; o.connect(g).connect(out); o.start(now); return o;
    });
    const click = ctx.createBufferSource(); click.buffer = this.noiseBuffer;
    const cFilter = ctx.createBiquadFilter(); cFilter.type = 'bandpass'; cFilter.frequency.value = 3200;
    const cGain = ctx.createGain(); cGain.gain.setValueAtTime(0.18 * velocity, now); cGain.gain.exponentialRampToValueAtTime(0.001, now + 0.014);
    click.connect(cFilter).connect(cGain).connect(out); click.start(now); click.stop(now + 0.02);
    out.gain.setValueAtTime(0.001, now); out.gain.linearRampToValueAtTime(0.62 * velocity, now + 0.01);
    this.connectVoice(out, 0.28); lfo.start(now);
    let released = false;
    return () => {
      if (released) return; released = true;
      const t = ctx.currentTime; out.gain.cancelScheduledValues(t);
      out.gain.setValueAtTime(Math.max(0.001, out.gain.value), t);
      out.gain.exponentialRampToValueAtTime(0.0005, t + 0.075);
      oscs.forEach((o) => { try { o.stop(t + 0.1); } catch (_) {} });
      try { lfo.stop(t + 0.1); } catch (_) {}
    };
  }

  pluckGuitar(freq, mode = 'acoustic', velocity = 0.92) {
    const ctx = this.ensureContext(); const now = ctx.currentTime; const out = ctx.createGain();
    const oscMain = ctx.createOscillator(); const oscHarm = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gMain = ctx.createGain(); const gHarm = ctx.createGain();
    const pick = ctx.createBufferSource(); pick.buffer = this.noiseBuffer;
    const pickFilter = ctx.createBiquadFilter(); pickFilter.type = 'bandpass';
    const pickGain = ctx.createGain();

    if (mode === 'overdrive') {
      oscMain.type = 'sawtooth'; oscMain.frequency.value = freq;
      oscHarm.type = 'square'; oscHarm.frequency.value = freq * 2; oscHarm.detune.value = 3;
      gMain.gain.value = 0.72; gHarm.gain.value = 0.22;
      const drivePre = ctx.createGain(); drivePre.gain.value = 2.6;
      const shaper = ctx.createWaveShaper(); shaper.curve = this.distortionCurve; shaper.oversample = '2x';
      filter.type = 'lowpass'; filter.frequency.setValueAtTime(4200, now); filter.frequency.exponentialRampToValueAtTime(2200, now + 1.8); filter.Q.value = 1.4;
      const midBoost = ctx.createBiquadFilter(); midBoost.type = 'peaking'; midBoost.frequency.value = 980; midBoost.Q.value = 1.1; midBoost.gain.value = 4.0;
      pickFilter.frequency.value = 2600; pickFilter.Q.value = 1.5;
      pickGain.gain.setValueAtTime(0.32 * velocity, now); pickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
      oscMain.connect(gMain).connect(drivePre); oscHarm.connect(gHarm).connect(drivePre);
      pick.connect(pickFilter).connect(pickGain).connect(drivePre);
      drivePre.connect(shaper).connect(midBoost).connect(filter).connect(out);
      out.gain.setValueAtTime(0.001, now); out.gain.linearRampToValueAtTime(0.46 * velocity, now + 0.004);
      out.gain.exponentialRampToValueAtTime(0.28 * velocity, now + 0.35); out.gain.exponentialRampToValueAtTime(0.0008, now + 3.6);
      this.connectVoice(out, 0.32);
    } else if (mode === 'clean') {
      oscMain.type = 'triangle'; oscMain.frequency.value = freq;
      oscHarm.type = 'sawtooth'; oscHarm.frequency.value = freq; oscHarm.detune.value = 2;
      gMain.gain.value = 0.68; gHarm.gain.value = 0.28;
      filter.type = 'lowpass'; filter.frequency.setValueAtTime(Math.min(6800, freq * 8 + 1400), now);
      filter.frequency.exponentialRampToValueAtTime(Math.max(700, freq * 2.5), now + 1.4); filter.Q.value = 1.2;
      pickFilter.frequency.value = 3400; pickFilter.Q.value = 1.8;
      pickGain.gain.setValueAtTime(0.28 * velocity, now); pickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.028);
      oscMain.connect(gMain).connect(filter); oscHarm.connect(gHarm).connect(filter);
      pick.connect(pickFilter).connect(pickGain).connect(filter); filter.connect(out);
      out.gain.setValueAtTime(0.001, now); out.gain.linearRampToValueAtTime(0.66 * velocity, now + 0.004);
      out.gain.exponentialRampToValueAtTime(0.28 * velocity, now + 0.3); out.gain.exponentialRampToValueAtTime(0.0008, now + 3.1);
      this.connectVoice(out, 0.38);
    } else {
      oscMain.type = 'sawtooth'; oscMain.frequency.value = freq;
      oscHarm.type = 'triangle'; oscHarm.frequency.value = freq * 2;
      gMain.gain.value = 0.44; gHarm.gain.value = 0.32;
      const body = ctx.createBiquadFilter(); body.type = 'peaking'; body.frequency.value = 210; body.Q.value = 1.6; body.gain.value = 5.5;
      filter.type = 'lowpass'; filter.frequency.setValueAtTime(Math.min(5400, freq * 7 + 1200), now);
      filter.frequency.exponentialRampToValueAtTime(Math.max(480, freq * 2.0), now + 0.85); filter.Q.value = 0.9;
      pickFilter.frequency.value = 2900; pickFilter.Q.value = 1.2;
      pickGain.gain.setValueAtTime(0.38 * velocity, now); pickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.026);
      oscMain.connect(gMain).connect(body); oscHarm.connect(gHarm).connect(body);
      pick.connect(pickFilter).connect(pickGain).connect(body); body.connect(filter).connect(out);
      out.gain.setValueAtTime(0.001, now); out.gain.linearRampToValueAtTime(0.76 * velocity, now + 0.003);
      out.gain.exponentialRampToValueAtTime(0.24 * velocity, now + 0.25); out.gain.exponentialRampToValueAtTime(0.0008, now + 2.6);
      this.connectVoice(out, 0.32);
    }
    oscMain.start(now); oscHarm.start(now); pick.start(now); pick.stop(now + 0.05);
    oscMain.stop(now + 3.8); oscHarm.stop(now + 3.8);
    let stopped = false;
    return {
      setPitch(newFreq, glide = 0.015) {
        if (stopped) return; const t = ctx.currentTime;
        oscMain.frequency.setTargetAtTime(newFreq, t, glide);
        oscHarm.frequency.setTargetAtTime(newFreq * (mode === 'clean' ? 1 : 2), t, glide);
      },
      release(fade = 0.16) {
        if (stopped) return; stopped = true; const t = ctx.currentTime;
        out.gain.cancelScheduledValues(t); out.gain.setValueAtTime(Math.max(0.001, out.gain.value), t);
        out.gain.exponentialRampToValueAtTime(0.0005, t + fade);
        try { oscMain.stop(t + fade + 0.03); oscHarm.stop(t + fade + 0.03); } catch (_) {}
      },
    };
  }

  pluckBass(freq, mode = 'finger', velocity = 0.95) {
    const ctx = this.ensureContext(); const now = ctx.currentTime; const out = ctx.createGain();
    const oscSub = ctx.createOscillator(); oscSub.type = 'sine'; oscSub.frequency.value = freq;
    const oscBody = ctx.createOscillator(); oscBody.type = mode === 'finger' ? 'triangle' : 'sawtooth'; oscBody.frequency.value = freq;
    const oscUpper = ctx.createOscillator(); oscUpper.type = 'triangle'; oscUpper.frequency.value = freq * 2;
    const gSub = ctx.createGain(); const gBody = ctx.createGain(); const gUpper = ctx.createGain();
    const filter = ctx.createBiquadFilter(); filter.type = 'lowpass';
    if (mode === 'slap') {
      gSub.gain.value = 0.68; gBody.gain.value = 0.45; gUpper.gain.value = 0.34;
      filter.frequency.setValueAtTime(3400, now); filter.frequency.exponentialRampToValueAtTime(520, now + 0.22); filter.Q.value = 3.2;
      const slap = ctx.createBufferSource(); slap.buffer = this.noiseBuffer;
      const sf = ctx.createBiquadFilter(); sf.type = 'bandpass'; sf.frequency.value = 1800; sf.Q.value = 1.4;
      const sg = ctx.createGain(); sg.gain.setValueAtTime(0.45 * velocity, now); sg.gain.exponentialRampToValueAtTime(0.001, now + 0.032);
      slap.connect(sf).connect(sg).connect(out); slap.start(now); slap.stop(now + 0.045);
    } else if (mode === 'pick') {
      gSub.gain.value = 0.62; gBody.gain.value = 0.48; gUpper.gain.value = 0.26;
      filter.frequency.setValueAtTime(2200, now); filter.frequency.exponentialRampToValueAtTime(420, now + 0.35); filter.Q.value = 2.0;
    } else {
      gSub.gain.value = 0.78; gBody.gain.value = 0.42; gUpper.gain.value = 0.18;
      filter.frequency.setValueAtTime(1100, now); filter.frequency.exponentialRampToValueAtTime(280, now + 0.45); filter.Q.value = 1.4;
    }
    oscSub.connect(gSub).connect(out); oscBody.connect(gBody).connect(filter); oscUpper.connect(gUpper).connect(filter); filter.connect(out);
    out.gain.setValueAtTime(0.001, now); out.gain.linearRampToValueAtTime(0.92 * velocity, now + 0.006);
    out.gain.exponentialRampToValueAtTime(0.55 * velocity, now + 0.22); out.gain.exponentialRampToValueAtTime(0.0008, now + 2.4);
    this.connectVoice(out, 0.08);
    oscSub.start(now); oscBody.start(now); oscUpper.start(now);
    oscSub.stop(now + 2.55); oscBody.stop(now + 2.55); oscUpper.stop(now + 2.55);
    let stopped = false;
    return {
      setPitch(newFreq, glide = 0.015) {
        if (stopped) return; const t = ctx.currentTime;
        oscSub.frequency.setTargetAtTime(newFreq, t, glide);
        oscBody.frequency.setTargetAtTime(newFreq, t, glide);
        oscUpper.frequency.setTargetAtTime(newFreq * 2, t, glide);
      },
      release(fade = 0.12) {
        if (stopped) return; stopped = true; const t = ctx.currentTime;
        out.gain.cancelScheduledValues(t); out.gain.setValueAtTime(Math.max(0.001, out.gain.value), t);
        out.gain.exponentialRampToValueAtTime(0.0005, t + fade);
        try { oscSub.stop(t + fade + 0.03); oscBody.stop(t + fade + 0.03); oscUpper.stop(t + fade + 0.03); } catch (_) {}
      },
    };
  }

  playAcousticDrum(piece, velocity = 0.95) {
    const ctx = this.ensureContext(); const now = ctx.currentTime;
    switch (piece) {
      case 'kick': {
        const osc = ctx.createOscillator(); const gain = ctx.createGain(); osc.type = 'sine';
        osc.frequency.setValueAtTime(165, now); osc.frequency.exponentialRampToValueAtTime(48, now + 0.085); osc.frequency.exponentialRampToValueAtTime(36, now + 0.32);
        gain.gain.setValueAtTime(1.15 * velocity, now); gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
        const click = ctx.createBufferSource(); click.buffer = this.noiseBuffer;
        const cf = ctx.createBiquadFilter(); cf.type = 'bandpass'; cf.frequency.value = 3200;
        const cg = ctx.createGain(); cg.gain.setValueAtTime(0.28 * velocity, now); cg.gain.exponentialRampToValueAtTime(0.001, now + 0.018);
        osc.connect(gain); click.connect(cf).connect(cg).connect(gain); this.connectVoice(gain, 0.12);
        osc.start(now); osc.stop(now + 0.42); click.start(now); click.stop(now + 0.03); break;
      }
      case 'snare': {
        const noise = ctx.createBufferSource(); noise.buffer = this.noiseBuffer;
        const nf = ctx.createBiquadFilter(); nf.type = 'highpass'; nf.frequency.value = 1350;
        const ng = ctx.createGain(); ng.gain.setValueAtTime(0.75 * velocity, now); ng.gain.exponentialRampToValueAtTime(0.001, now + 0.21);
        const body = ctx.createOscillator(); body.type = 'triangle';
        body.frequency.setValueAtTime(215, now); body.frequency.exponentialRampToValueAtTime(115, now + 0.09);
        const bg = ctx.createGain(); bg.gain.setValueAtTime(0.62 * velocity, now); bg.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
        noise.connect(nf).connect(ng); body.connect(bg); this.connectVoice(ng, 0.26); this.connectVoice(bg, 0.2);
        noise.start(now); noise.stop(now + 0.23); body.start(now); body.stop(now + 0.14); break;
      }
      case 'hihat-closed':
        if (this.openHatGain) { this.openHatGain.gain.cancelScheduledValues(now); this.openHatGain.gain.setTargetAtTime(0.0005, now, 0.008); }
        this._playMetalNoise(ctx, now, 7800, 0.055, 0.42 * velocity, 0.1); break;
      case 'hihat-open': this.openHatGain = this._playMetalNoise(ctx, now, 6800, 0.48, 0.44 * velocity, 0.22); break;
      case 'crash':
        this._playMetalNoise(ctx, now, 4800, 1.55, 0.48 * velocity, 0.45);
        this._playMetalNoise(ctx, now, 9200, 1.15, 0.26 * velocity, 0.42); break;
      case 'ride': {
        this._playMetalNoise(ctx, now, 6400, 0.85, 0.34 * velocity, 0.36);
        const ping = ctx.createOscillator(); ping.type = 'sine'; ping.frequency.value = 3120;
        const pg = ctx.createGain(); pg.gain.setValueAtTime(0.11 * velocity, now); pg.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
        ping.connect(pg); this.connectVoice(pg, 0.35); ping.start(now); ping.stop(now + 0.3); break;
      }
      case 'tom-hi': this._playTom(ctx, now, 250, 130, 0.26, velocity); break;
      case 'tom-mid': this._playTom(ctx, now, 185, 92, 0.31, velocity); break;
      case 'tom-floor': this._playTom(ctx, now, 132, 62, 0.38, velocity); break;
    }
  }

  _playTom(ctx, now, startFreq, endFreq, dur, velocity) {
    const osc = ctx.createOscillator(); osc.type = 'sine';
    osc.frequency.setValueAtTime(startFreq, now); osc.frequency.exponentialRampToValueAtTime(endFreq, now + dur * 0.45);
    const gain = ctx.createGain(); gain.gain.setValueAtTime(0.88 * velocity, now); gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    const slap = ctx.createBufferSource(); slap.buffer = this.noiseBuffer;
    const sf = ctx.createBiquadFilter(); sf.type = 'bandpass'; sf.frequency.value = startFreq * 3.5;
    const sg = ctx.createGain(); sg.gain.setValueAtTime(0.16 * velocity, now); sg.gain.exponentialRampToValueAtTime(0.001, now + 0.03);
    osc.connect(gain); slap.connect(sf).connect(sg).connect(gain); this.connectVoice(gain, 0.24);
    osc.start(now); osc.stop(now + dur + 0.03); slap.start(now); slap.stop(now + 0.04);
  }

  _playMetalNoise(ctx, now, hpFreq, dur, gainVal, rev) {
    const noise = ctx.createBufferSource(); noise.buffer = this.noiseBuffer;
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = hpFreq;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = hpFreq * 1.18; bp.Q.value = 0.65;
    const g = ctx.createGain(); g.gain.setValueAtTime(gainVal, now); g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    noise.connect(hp).connect(bp).connect(g); this.connectVoice(g, rev); noise.start(now); noise.stop(now + dur + 0.04); return g;
  }

  playElectronicPad(kitId, padId, velocity = 0.95) {
    const ctx = this.ensureContext(); const now = ctx.currentTime;
    if (padId === 'kick-808') {
      const dur = kitId === 'lofi' ? 0.36 : kitId === 'synthwave' ? 0.42 : 0.72;
      const osc = ctx.createOscillator(); osc.type = 'sine';
      osc.frequency.setValueAtTime(kitId === 'synthwave' ? 185 : 155, now);
      osc.frequency.exponentialRampToValueAtTime(kitId === 'trap' ? 38 : 48, now + 0.09);
      const g = ctx.createGain(); g.gain.setValueAtTime(1.18 * velocity, now); g.gain.exponentialRampToValueAtTime(0.001, now + dur);
      osc.connect(g); this.connectVoice(g, kitId === 'lofi' ? 0.1 : 0.06); osc.start(now); osc.stop(now + dur + 0.05); return;
    }
    if (padId === 'snare') {
      if (kitId === 'synthwave') {
        const n = ctx.createBufferSource(); n.buffer = this.noiseBuffer;
        const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1900; f.Q.value = 0.7;
        const g = ctx.createGain(); g.gain.setValueAtTime(0.85 * velocity, now); g.gain.setValueAtTime(0.55 * velocity, now + 0.18); g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
        n.connect(f).connect(g); this.connectVoice(g, 0.55); n.start(now); n.stop(now + 0.26);
      } else this.playAcousticDrum('snare', kitId === 'lofi' ? 0.72 : 1.0);
      return;
    }
    if (padId === 'clap') {
      [0, 0.011, 0.022].forEach((off, idx) => {
        const n = ctx.createBufferSource(); n.buffer = this.noiseBuffer;
        const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1600; f.Q.value = 1.4;
        const g = ctx.createGain(); const dur = idx === 2 ? 0.19 : 0.025;
        g.gain.setValueAtTime((idx === 2 ? 0.68 : 0.42) * velocity, now + off);
        g.gain.exponentialRampToValueAtTime(0.001, now + off + dur);
        n.connect(f).connect(g); this.connectVoice(g, 0.34); n.start(now + off); n.stop(now + off + dur + 0.02);
      });
      return;
    }
    if (padId === 'hat-c') { this.playAcousticDrum('hihat-closed', velocity * (kitId === 'lofi' ? 0.65 : 0.9)); return; }
    if (padId === 'hat-o') { this.playAcousticDrum('hihat-open', velocity * (kitId === 'lofi' ? 0.6 : 0.85)); return; }
    if (padId === 'crash') { this.playAcousticDrum('crash', velocity * 0.85); return; }
    if (padId === 'rim') {
      const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.setValueAtTime(840, now); o.frequency.exponentialRampToValueAtTime(320, now + 0.025);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.55 * velocity, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
      o.connect(g); this.connectVoice(g, 0.22); o.start(now); o.stop(now + 0.07); return;
    }
    if (padId === 'cowbell') {
      [540, 800].forEach((freq) => {
        const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = freq;
        const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 720; f.Q.value = 2.6;
        const g = ctx.createGain(); g.gain.setValueAtTime(0.28 * velocity, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
        o.connect(f).connect(g); this.connectVoice(g, 0.22); o.start(now); o.stop(now + 0.26);
      });
      return;
    }
    if (padId === 'shaker') { this._playMetalNoise(ctx, now, 5200, 0.09, 0.28 * velocity, 0.16); return; }
    if (padId === 'tom-hi') { this._playTom(ctx, now, 280, 140, 0.24, velocity); return; }
    if (padId === 'tom-mid') { this._playTom(ctx, now, 190, 92, 0.28, velocity); return; }
    if (padId === 'tom-lo') { this._playTom(ctx, now, 125, 58, 0.34, velocity); return; }
    if (padId === 'laser') {
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(1450, now); o.frequency.exponentialRampToValueAtTime(95, now + 0.22);
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 3200; f.Q.value = 6;
      const g = ctx.createGain(); g.gain.setValueAtTime(0.45 * velocity, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      o.connect(f).connect(g); this.connectVoice(g, 0.35); o.start(now); o.stop(now + 0.26); return;
    }
    if (padId === 'sub-c' || padId === 'sub-f' || padId === 'sub-g') {
      const freq = padId === 'sub-c' ? 65.41 : padId === 'sub-f' ? 87.31 : 98.0;
      const o = ctx.createOscillator(); o.type = kitId === 'synthwave' ? 'sawtooth' : 'sine'; o.frequency.value = freq;
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(kitId === 'synthwave' ? 950 : 280, now); f.frequency.exponentialRampToValueAtTime(160, now + 0.48);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.75 * velocity, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.58);
      o.connect(f).connect(g); this.connectVoice(g, 0.14); o.start(now); o.stop(now + 0.6); return;
    }
    if (padId === 'chord-c' || padId === 'chord-am' || padId === 'chord-f' || padId === 'chord-g') {
      const chords = { 'chord-c': [60, 64, 67, 71], 'chord-am': [57, 60, 64, 67], 'chord-f': [53, 57, 60, 64], 'chord-g': [55, 59, 62, 65] };
      chords[padId].forEach((m) => {
        const o = ctx.createOscillator(); o.type = kitId === 'synthwave' ? 'sawtooth' : 'triangle'; o.frequency.value = midiToFreq(m);
        const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(kitId === 'lofi' ? 1200 : 2800, now); f.frequency.exponentialRampToValueAtTime(650, now + 0.5);
        const g = ctx.createGain(); g.gain.setValueAtTime(0.001, now); g.gain.linearRampToValueAtTime(0.16 * velocity, now + 0.015); g.gain.exponentialRampToValueAtTime(0.001, now + 0.68);
        o.connect(f).connect(g); this.connectVoice(g, 0.46); o.start(now); o.stop(now + 0.72);
      });
      return;
    }
    if (padId === 'bell') {
      const o1 = ctx.createOscillator(); o1.type = 'sine'; o1.frequency.value = 880;
      const o2 = ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = 1760;
      const g = ctx.createGain(); g.gain.setValueAtTime(0.32 * velocity, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.52);
      o1.connect(g); o2.connect(g); this.connectVoice(g, 0.48); o1.start(now); o2.start(now); o1.stop(now + 0.55); o2.stop(now + 0.55); return;
    }
    if (padId === 'sub-drop') {
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(160, now); o.frequency.exponentialRampToValueAtTime(28, now + 0.95);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.9 * velocity, now); g.gain.exponentialRampToValueAtTime(0.001, now + 1.0);
      o.connect(g); this.connectVoice(g, 0.16); o.start(now); o.stop(now + 1.05); return;
    }
    if (padId === 'perc') {
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(490, now); o.frequency.exponentialRampToValueAtTime(210, now + 0.08);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.55 * velocity, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      o.connect(g); this.connectVoice(g, 0.25); o.start(now); o.stop(now + 0.14);
    }
  }
}
