/**
 * Pebble & Iron — Procedural Web Audio soundscape.
 * Generates granite slide rumble, rhythmic broom swooshes, velocity-scaled
 * stone clacks, wooden board thuds, and warm brass end chimes offline.
 */

export class CurlingAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.noiseBuffer = null;
    this.slideNode = null;
    this.slideGain = null;
    this.slideFilter = null;
    this.sweepNode = null;
    this.sweepGain = null;
    this.sweepFilter = null;
    this.lastSweepPulse = 0;
  }

  unlock() {
    if (this.muted) return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.noiseBuffer = this.createNoiseBuffer(2.0);
      this.setupLoops();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  createNoiseBuffer(seconds) {
    const length = Math.floor(this.ctx.sampleRate * seconds);
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.08 * white) / 1.08;
      data[i] = last * 2.2;
    }
    return buffer;
  }

  setupLoops() {
    // Low pebbled granite slide bed
    this.slideFilter = this.ctx.createBiquadFilter();
    this.slideFilter.type = 'bandpass';
    this.slideFilter.frequency.value = 180;
    this.slideFilter.Q.value = 1.4;

    this.slideGain = this.ctx.createGain();
    this.slideGain.gain.value = 0;

    this.slideNode = this.ctx.createBufferSource();
    this.slideNode.buffer = this.noiseBuffer;
    this.slideNode.loop = true;
    this.slideNode.connect(this.slideFilter);
    this.slideFilter.connect(this.slideGain);
    this.slideGain.connect(this.ctx.destination);
    this.slideNode.start();

    // Bristle broom swoosh bed
    this.sweepFilter = this.ctx.createBiquadFilter();
    this.sweepFilter.type = 'bandpass';
    this.sweepFilter.frequency.value = 1900;
    this.sweepFilter.Q.value = 1.8;

    this.sweepGain = this.ctx.createGain();
    this.sweepGain.gain.value = 0;

    this.sweepNode = this.ctx.createBufferSource();
    this.sweepNode.buffer = this.noiseBuffer;
    this.sweepNode.loop = true;
    this.sweepNode.connect(this.sweepFilter);
    this.sweepFilter.connect(this.sweepGain);
    this.sweepGain.connect(this.ctx.destination);
    this.sweepNode.start();
  }

  setMuted(muted) {
    this.muted = muted;
    if (muted && this.ctx && this.slideGain && this.sweepGain) {
      const now = this.ctx.currentTime;
      this.slideGain.gain.setTargetAtTime(0, now, 0.04);
      this.sweepGain.gain.setTargetAtTime(0, now, 0.04);
    }
  }

  updateSlide(maxSpeed, sweeping) {
    if (!this.ctx || !this.slideGain || !this.sweepGain) return;
    const now = this.ctx.currentTime;
    if (this.muted || maxSpeed < 0.05) {
      this.slideGain.gain.setTargetAtTime(0, now, 0.08);
      this.sweepGain.gain.setTargetAtTime(0, now, 0.05);
      return;
    }

    const norm = Math.min(1, maxSpeed / 5.5);
    this.slideGain.gain.setTargetAtTime(norm * 0.14, now, 0.06);
    this.slideFilter.frequency.setTargetAtTime(110 + norm * 240, now, 0.08);

    if (sweeping) {
      const phase = Math.abs(Math.sin(now * 16.5));
      this.sweepGain.gain.setTargetAtTime(0.05 + phase * 0.13, now, 0.025);
      this.sweepFilter.frequency.setTargetAtTime(1500 + phase * 1400, now, 0.03);
    } else {
      this.sweepGain.gain.setTargetAtTime(0, now, 0.04);
    }
  }

  playRelease() {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(145, now);
    osc.frequency.exponentialRampToValueAtTime(72, now + 0.18);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  playStoneHit(impact) {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const strength = Math.max(0.15, Math.min(1, impact / 4.2));

    // Crisp dual-harmonic granite clack
    const freqs = [1180 + Math.random() * 140, 2420 + Math.random() * 240];
    freqs.forEach((f, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = idx === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(f, now);
      osc.frequency.exponentialRampToValueAtTime(f * 0.62, now + 0.09);
      gain.gain.setValueAtTime(strength * (idx === 0 ? 0.22 : 0.1), now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.13);
    });

    // Short percussive click transient
    const click = this.ctx.createBufferSource();
    click.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 1800;
    const cGain = this.ctx.createGain();
    cGain.gain.setValueAtTime(strength * 0.25, now);
    cGain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    click.connect(filter);
    filter.connect(cGain);
    cGain.connect(this.ctx.destination);
    click.start(now);
    click.stop(now + 0.05);
  }

  playBoardThud() {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.16);
    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  playEndChime(isMatchWin = false) {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const notes = isMatchWin ? [392, 493.88, 587.33, 783.99] : [440, 554.37, 659.25];
    notes.forEach((freq, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      const t = now + idx * 0.095;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.11, t + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.65);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.7);
    });
  }

  playClick() {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(640, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.045);
    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.06);
  }
}
