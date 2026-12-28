// Pure Web Audio API procedural synthesizer for OVERDRIVE
// Engine hum, drift tire screech, nitro whoosh, cyber weapons, KO boom, and Synthwave bass loop

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineSub: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private driftGain: GainNode | null = null;
  private driftFilter: BiquadFilterNode | null = null;
  private muted = false;
  private musicTimer: number | null = null;
  private musicStep = 0;
  private musicIntense = false;
  private racingActive = false;

  setMuted(m: boolean) {
    this.muted = m;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(m ? 0 : 0.34, this.ctx.currentTime, 0.03);
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  unlock() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.34;
      this.masterGain.connect(this.ctx.destination);
      this.initContinuousNodes();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  private initContinuousNodes() {
    if (!this.ctx || !this.masterGain) return;

    // Engine synth
    this.engineFilter = this.ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 260;

    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;

    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 65;

    this.engineSub = this.ctx.createOscillator();
    this.engineSub.type = 'triangle';
    this.engineSub.frequency.value = 32.5;

    this.engineOsc.connect(this.engineFilter);
    this.engineSub.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.masterGain);

    this.engineOsc.start();
    this.engineSub.start();

    // Drift noise
    const bufSize = this.ctx.sampleRate * 1.5;
    const noiseBuf = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = noiseBuf;
    noise.loop = true;

    this.driftFilter = this.ctx.createBiquadFilter();
    this.driftFilter.type = 'bandpass';
    this.driftFilter.frequency.value = 1150;
    this.driftFilter.Q.value = 3.2;

    this.driftGain = this.ctx.createGain();
    this.driftGain.gain.value = 0;

    noise.connect(this.driftFilter);
    this.driftFilter.connect(this.driftGain);
    this.driftGain.connect(this.masterGain);
    noise.start();
  }

  startRaceAudio(intense = false) {
    this.unlock();
    this.racingActive = true;
    this.musicIntense = intense;
    this.musicStep = 0;
    this.stopMusicLoop();
    const bpm = intense ? 140 : 126;
    const stepMs = (60 / bpm / 4) * 1000;
    this.musicTimer = window.setInterval(() => this.playMusicStep(), stepMs);
  }

  setIntense(intense: boolean) {
    if (this.musicIntense === intense) return;
    this.musicIntense = intense;
    if (this.racingActive) {
      this.startRaceAudio(intense);
    }
  }

  stopRaceAudio() {
    this.racingActive = false;
    this.stopMusicLoop();
    if (this.ctx && this.engineGain && this.driftGain) {
      const now = this.ctx.currentTime;
      this.engineGain.gain.setTargetAtTime(0, now, 0.06);
      this.driftGain.gain.setTargetAtTime(0, now, 0.06);
    }
  }

  private stopMusicLoop() {
    if (this.musicTimer !== null) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  updateDriving(speedRatio: number, isDrifting: boolean, isNitro: boolean) {
    if (!this.ctx || !this.racingActive || !this.engineOsc || !this.engineSub || !this.engineGain || !this.engineFilter || !this.driftGain || !this.driftFilter) {
      return;
    }
    const now = this.ctx.currentTime;
    const clamped = Math.max(0, Math.min(1.5, speedRatio));
    const baseFreq = 58 + clamped * 118 + (isNitro ? 38 : 0);
    this.engineOsc.frequency.setTargetAtTime(baseFreq, now, 0.04);
    this.engineSub.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.04);
    this.engineFilter.frequency.setTargetAtTime(220 + clamped * 680 + (isNitro ? 500 : 0), now, 0.05);
    this.engineGain.gain.setTargetAtTime(0.05 + clamped * 0.055, now, 0.05);

    const driftVol = isDrifting && clamped > 0.25 ? 0.065 : 0;
    this.driftGain.gain.setTargetAtTime(driftVol, now, 0.04);
    this.driftFilter.frequency.setTargetAtTime(950 + clamped * 520, now, 0.05);
  }

  private playMusicStep() {
    if (!this.ctx || !this.masterGain || this.muted || !this.racingActive) return;
    const now = this.ctx.currentTime;
    const step = this.musicStep % 16;
    this.musicStep++;

    // Driving darksynth bassline (D minor / F / G / A progression)
    const bar = Math.floor(this.musicStep / 16) % 4;
    const roots = [73.42, 73.42, 87.31, 65.41]; // D2, D2, F2, C2
    const root = roots[bar];
    const bassFreq = step % 4 === 2 ? root * 2 : root;

    const osc = this.ctx.createOscillator();
    const filt = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(bassFreq, now);
    filt.type = 'lowpass';
    filt.frequency.setValueAtTime(this.musicIntense ? 900 : 520, now);
    filt.frequency.exponentialRampToValueAtTime(140, now + 0.11);

    g.gain.setValueAtTime(0.085, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

    osc.connect(filt);
    filt.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.13);

    // 4-on-the-floor kick
    if (step % 4 === 0) {
      const k = this.ctx.createOscillator();
      const kg = this.ctx.createGain();
      k.type = 'sine';
      k.frequency.setValueAtTime(135, now);
      k.frequency.exponentialRampToValueAtTime(38, now + 0.11);
      kg.gain.setValueAtTime(0.22, now);
      kg.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      k.connect(kg);
      kg.connect(this.masterGain);
      k.start(now);
      k.stop(now + 0.13);
    }

    // Crisp snare/clap on 4 and 12
    if (step === 4 || step === 12) {
      this.playNoiseBurst(0.09, 1800, 0.08);
    }

    // High synth arp when intense
    if (this.musicIntense && step % 2 === 0) {
      const arpNotes = [587.33, 698.46, 880, 1046.5, 880, 698.46, 659.25, 587.33];
      const note = arpNotes[(step / 2) % arpNotes.length];
      const a = this.ctx.createOscillator();
      const ag = this.ctx.createGain();
      a.type = 'square';
      a.frequency.setValueAtTime(note, now);
      ag.gain.setValueAtTime(0.032, now);
      ag.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      a.connect(ag);
      ag.connect(this.masterGain);
      a.start(now);
      a.stop(now + 0.1);
    }
  }

  private playNoiseBurst(duration: number, freq: number, volume: number) {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const len = Math.floor(this.ctx.sampleRate * duration);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(volume, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + duration);
    src.connect(f);
    f.connect(g);
    g.connect(this.masterGain);
    src.start(now);
  }

  playShot(kind: string) {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    if (kind === 'railgun') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(1180, now);
      osc.frequency.exponentialRampToValueAtTime(140, now + 0.22);
      g.gain.setValueAtTime(0.18, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.25);
    } else if (kind === 'arc_coil') {
      osc.type = 'square';
      osc.frequency.setValueAtTime(920, now);
      osc.frequency.linearRampToValueAtTime(1480, now + 0.04);
      osc.frequency.exponentialRampToValueAtTime(320, now + 0.12);
      g.gain.setValueAtTime(0.11, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.14);
    } else if (kind === 'swarm_missile') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(380, now);
      osc.frequency.exponentialRampToValueAtTime(760, now + 0.12);
      g.gain.setValueAtTime(0.1, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.14);
    } else {
      osc.type = 'square';
      osc.frequency.setValueAtTime(640, now);
      osc.frequency.exponentialRampToValueAtTime(190, now + 0.07);
      g.gain.setValueAtTime(0.08, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.09);
    }
  }

  playImpact(heavy = false) {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(heavy ? 180 : 140, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + (heavy ? 0.18 : 0.1));
    g.gain.setValueAtTime(heavy ? 0.28 : 0.16, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.2 : 0.11));
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.22);
    this.playNoiseBurst(heavy ? 0.16 : 0.08, heavy ? 700 : 1100, heavy ? 0.16 : 0.09);
  }

  playExplosion() {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(24, now + 0.45);
    g.gain.setValueAtTime(0.32, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.5);
    this.playNoiseBurst(0.42, 420, 0.26);
  }

  playHop() {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(480, now + 0.085);
    g.gain.setValueAtTime(0.16, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  playTrick() {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const freqs = [523.25, 659.25, 783.99, 1046.5];
    freqs.forEach((f, i) => {
      if (!this.ctx || !this.masterGain) return;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(f, now + i * 0.03);
      g.gain.setValueAtTime(0.14, now + i * 0.03);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.03 + 0.14);
      o.connect(g);
      g.connect(this.masterGain);
      o.start(now + i * 0.03);
      o.stop(now + i * 0.03 + 0.15);
    });
  }

  playCoin() {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const notes = [987.77, 1318.51]; // B5 -> E6 sparkling arcade coin chime
    notes.forEach((f, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(f, now + idx * 0.045);
      g.gain.setValueAtTime(0.11, now + idx * 0.045);
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.045 + 0.14);
      o.connect(g);
      g.connect(this.masterGain);
      o.start(now + idx * 0.045);
      o.stop(now + idx * 0.045 + 0.15);
    });
  }

  playWeaponArm() {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const notes = [440, 587.33, 880, 1174.66];
    notes.forEach((f, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(f, now + idx * 0.032);
      g.gain.setValueAtTime(0.085, now + idx * 0.032);
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.032 + 0.14);
      o.connect(g);
      g.connect(this.masterGain);
      o.start(now + idx * 0.032);
      o.stop(now + idx * 0.032 + 0.15);
    });
  }

  playShieldUp() {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(220, now);
    o.frequency.exponentialRampToValueAtTime(620, now + 0.18);
    g.gain.setValueAtTime(0.11, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    o.connect(g);
    g.connect(this.masterGain);
    o.start(now);
    o.stop(now + 0.24);
  }

  playBoost(pitch = 1) {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(260 * pitch, now);
    osc.frequency.exponentialRampToValueAtTime(840 * pitch, now + 0.2);
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.25);
  }

  playSkill() {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const notes = [440, 659.25, 880, 1174.66];
    notes.forEach((n, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(n, now + idx * 0.035);
      g.gain.setValueAtTime(0.12, now + idx * 0.035);
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.035 + 0.14);
      o.connect(g);
      g.connect(this.masterGain);
      o.start(now + idx * 0.035);
      o.stop(now + idx * 0.035 + 0.16);
    });
  }

  playUiClick(high = false) {
    this.unlock();
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(high ? 820 : 520, now);
    o.frequency.exponentialRampToValueAtTime(high ? 1120 : 340, now + 0.06);
    g.gain.setValueAtTime(0.09, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    o.connect(g);
    g.connect(this.masterGain);
    o.start(now);
    o.stop(now + 0.08);
  }

  playPlayerHit(severity = 0.5) {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const clamped = Math.max(0.15, Math.min(1, severity));

    // Punchy metallic hull thump + crisp warning drop
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(240 + clamped * 110, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.14 + clamped * 0.08);
    g.gain.setValueAtTime(0.15 + clamped * 0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16 + clamped * 0.09);

    const filt = this.ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.setValueAtTime(1400, now);
    filt.frequency.exponentialRampToValueAtTime(260, now + 0.16);

    osc.connect(filt);
    filt.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.26);

    this.playNoiseBurst(0.08 + clamped * 0.06, 950, 0.08 + clamped * 0.09);
  }

  playShieldHit() {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(980, now);
    o.frequency.exponentialRampToValueAtTime(520, now + 0.11);
    g.gain.setValueAtTime(0.12, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    o.connect(g);
    g.connect(this.masterGain);
    o.start(now);
    o.stop(now + 0.14);
  }

  playLowHpBeep() {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    [0, 0.14].forEach((offset) => {
      if (!this.ctx || !this.masterGain) return;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(880, now + offset);
      o.frequency.setValueAtTime(660, now + offset + 0.045);
      g.gain.setValueAtTime(0.055, now + offset);
      g.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.095);
      o.connect(g);
      g.connect(this.masterGain);
      o.start(now + offset);
      o.stop(now + offset + 0.11);
    });
  }

  playCountdown(go = false) {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'square';
    o.frequency.setValueAtTime(go ? 880 : 440, now);
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (go ? 0.3 : 0.14));
    o.connect(g);
    g.connect(this.masterGain);
    o.start(now);
    o.stop(now + (go ? 0.32 : 0.16));
  }
}

export const sound = new SoundEngine();
