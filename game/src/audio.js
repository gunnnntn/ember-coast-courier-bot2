// audio.js — all sound is synthesised with WebAudio: a puttering radial engine whose
// pitch follows the throttle, wind rush that follows airspeed, and small
// chimes/thuds for mission events. No audio files, nothing fetched.

export class CourierAudio {
  constructor() {
    this.context = null;
    this.muted = false;
  }

  start() {
    if (this.context) {
      if (this.context.state === 'suspended') this.context.resume();
      return;
    }
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return;
    const ctx = new AudioCtor();
    this.context = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.5;
    this.master.connect(ctx.destination);

    // Engine: two detuned saws through a lowpass, amplitude-chopped by an
    // LFO so it putters like a small radial at idle.
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 420;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0.0;
    this.engineOscA = ctx.createOscillator();
    this.engineOscA.type = 'sawtooth';
    this.engineOscB = ctx.createOscillator();
    this.engineOscB.type = 'square';
    const chop = ctx.createOscillator();
    chop.type = 'sine';
    chop.frequency.value = 11;
    this.chopGain = ctx.createGain();
    this.chopGain.gain.value = 0.35;
    chop.connect(this.chopGain);
    this.chopGain.connect(this.engineGain.gain);
    this.engineOscA.connect(this.engineFilter);
    this.engineOscB.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.master);
    this.engineOscA.start();
    this.engineOscB.start();
    chop.start();
    this.chopOsc = chop;

    // Wind: filtered noise, gain follows airspeed.
    const noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer;
    noise.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 700;
    this.windFilter.Q.value = 0.6;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    noise.connect(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(this.master);
    noise.start();
  }

  update(throttle, speedKmh, airborne) {
    if (!this.context) return;
    const t = this.context.currentTime;
    const rpm = 28 + throttle * 62;
    this.engineOscA.frequency.setTargetAtTime(rpm, t, 0.08);
    this.engineOscB.frequency.setTargetAtTime(rpm * 1.5 + 3, t, 0.08);
    this.chopOsc.frequency.setTargetAtTime(6 + throttle * 16, t, 0.1);
    this.engineFilter.frequency.setTargetAtTime(320 + throttle * 900, t, 0.1);
    this.engineGain.gain.setTargetAtTime(airborne || throttle > 0.03 ? 0.16 + throttle * 0.13 : 0.05, t, 0.12);
    this.windGain.gain.setTargetAtTime(Math.min(0.20, speedKmh / 320 * 0.20), t, 0.15);
    this.windFilter.frequency.setTargetAtTime(450 + speedKmh * 2.4, t, 0.15);
  }

  tone(frequency, seconds, type = 'sine', volume = 0.22, delay = 0) {
    if (!this.context) return;
    const ctx = this.context;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.value = frequency;
    const start = ctx.currentTime + delay;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(volume, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, start + seconds);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(start);
    osc.stop(start + seconds + 0.05);
  }

  ringChime() { this.tone(880, 0.35); this.tone(1318, 0.5, 'sine', 0.2, 0.09); }
  parcelWhistle() {
    if (!this.context) return;
    const ctx = this.context;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1500, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(620, ctx.currentTime + 1.1);
    gain.gain.setValueAtTime(0.10, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 1.15);
    osc.connect(gain); gain.connect(this.master);
    osc.start(); osc.stop(ctx.currentTime + 1.2);
  }
  thud(strength = 1) {
    this.tone(64, 0.4, 'sine', 0.4 * strength);
    this.tone(110, 0.25, 'triangle', 0.25 * strength);
  }
  fanfare() {
    [523, 659, 784, 1046].forEach((note, i) => this.tone(note, 0.55, 'triangle', 0.24, i * 0.14));
  }
  sadTrombone() {
    [392, 370, 349, 311].forEach((note, i) => this.tone(note, 0.5, 'sawtooth', 0.10, i * 0.22));
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
    return this.muted;
  }
}
