import { loadAudioVolume, saveAudioVolume } from './rules';
import type { AABB, WeaponId } from './types';

function createSoftClipCurve(drive = 2.4): Float32Array<ArrayBuffer> {
  const samples = 256;
  const curve = new Float32Array(new ArrayBuffer(samples * 4));
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    curve[i] = Math.tanh(x * drive) / Math.tanh(drive);
  }
  return curve;
}

export class BarnAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private reverbSend: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private clipCurve = createSoftClipCurve(2.5);

  private ambienceGain: GainNode | null = null;
  private ambienceSrc: AudioBufferSourceNode | null = null;
  private ambienceLfo: OscillatorNode | null = null;
  private ambienceActive = false;

  private muted = false;
  private volume = loadAudioVolume();
  private stepParity = 0;

  public isMuted(): boolean {
    return this.muted;
  }

  public getVolume(): number {
    return this.volume;
  }

  public setVolume(v: number): number {
    this.volume = saveAudioVolume(v);
    this.syncMasterGain();
    return this.volume;
  }

  public setMuted(m: boolean): void {
    this.muted = m;
    this.syncMasterGain();
    this.syncAmbience();
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    this.syncMasterGain();
    this.syncAmbience();
    return this.muted;
  }

  public setAmbienceActive(active: boolean): void {
    this.ambienceActive = active;
    this.syncAmbience();
  }

  public unlock(): void {
    if (typeof window === 'undefined') return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.buildGraph();
      this.createNoiseBuffer();
      this.createBarnImpulse();
      this.startAmbienceLoop();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    this.syncMasterGain();
    this.syncAmbience();
  }

  private buildGraph(): void {
    if (!this.ctx) return;
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : this.volume;

    this.compressor = this.ctx.createDynamicsCompressor();
    this.compressor.threshold.value = -13;
    this.compressor.knee.value = 16;
    this.compressor.ratio.value = 4.5;
    this.compressor.attack.value = 0.003;
    this.compressor.release.value = 0.16;

    this.reverbNode = this.ctx.createConvolver();
    this.reverbSend = this.ctx.createGain();
    this.reverbSend.gain.value = 0.24;

    this.reverbSend.connect(this.reverbNode);
    this.reverbNode.connect(this.masterGain);
    this.masterGain.connect(this.compressor);
    this.compressor.connect(this.ctx.destination);
  }

  private syncMasterGain(): void {
    if (!this.ctx || !this.masterGain) return;
    const target = this.muted ? 0 : this.volume;
    this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.025);
  }

  private syncAmbience(): void {
    if (!this.ctx || !this.ambienceGain) return;
    const target = !this.muted && this.ambienceActive ? 0.028 : 0;
    this.ambienceGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.25);
  }

  private ensureCtx(): AudioContext | null {
    if (this.muted || this.volume <= 0.001) return null;
    if (!this.ctx) {
      this.unlock();
    }
    if (!this.ctx || this.ctx.state === 'suspended') return null;
    return this.ctx;
  }

  private createNoiseBuffer(): void {
    if (!this.ctx) return;
    const len = this.ctx.sampleRate * 2;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    // Warm pink/brown-tinted broadband noise so transients punch without metallic hiss
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.95 * b2 + white * 0.048;
      const pink = (b0 + b1 + b2 + white * 0.18) * 1.45;
      data[i] = Math.max(-1, Math.min(1, white * 0.42 + pink * 0.58));
    }
    this.noiseBuffer = buf;
  }

  private createBarnImpulse(): void {
    if (!this.ctx || !this.reverbNode) return;
    const sr = this.ctx.sampleRate;
    const dur = 0.52;
    const len = Math.floor(sr * dur);
    const buf = this.ctx.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const t = i / sr;
        const env = Math.exp(-t * 6.4);
        const sample = (Math.random() * 2 - 1) * env;
        lp = lp * 0.68 + sample * 0.32;
        data[i] = lp * 0.55;
      }
      // Natural barn timber wall early reflections
      for (const [tapMs, amp] of [
        [14 + ch * 4, 0.24],
        [33 + ch * 5, 0.18],
        [58 - ch * 3, 0.13],
        [91 + ch * 6, 0.08],
      ] as Array<[number, number]>) {
        const idx = Math.min(len - 1, Math.floor((tapMs / 1000) * sr));
        data[idx] += amp;
      }
    }
    this.reverbNode.buffer = buf;
  }

  private startAmbienceLoop(): void {
    if (!this.ctx || !this.noiseBuffer || !this.masterGain || this.ambienceSrc) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 175;
    bp.Q.value = 0.9;

    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 0.14;
    const lfoGain = this.ctx.createGain();
    lfoGain.gain.value = 48;
    lfo.connect(lfoGain);
    lfoGain.connect(bp.frequency);

    const gain = this.ctx.createGain();
    gain.gain.value = !this.muted && this.ambienceActive ? 0.028 : 0;

    src.connect(bp);
    bp.connect(gain);
    gain.connect(this.masterGain);
    src.start();
    lfo.start();

    this.ambienceSrc = src;
    this.ambienceLfo = lfo;
    this.ambienceGain = gain;
  }

  private createClipper(ctx: AudioContext, oversample: OverSampleType = '2x'): WaveShaperNode {
    const shaper = ctx.createWaveShaper();
    shaper.curve = this.clipCurve;
    shaper.oversample = oversample;
    return shaper;
  }

  private routeOut(node: AudioNode, pan = 0, reverbMix = 0): void {
    if (!this.ctx || !this.masterGain) return;
    const clampedPan = Math.max(-1, Math.min(1, pan));
    if (typeof this.ctx.createStereoPanner === 'function') {
      const panner = this.ctx.createStereoPanner();
      panner.pan.value = clampedPan;
      node.connect(panner);
      panner.connect(this.masterGain);
      if (reverbMix > 0 && this.reverbSend) {
        const send = this.ctx.createGain();
        send.gain.value = reverbMix;
        panner.connect(send);
        send.connect(this.reverbSend);
      }
    } else {
      node.connect(this.masterGain);
      if (reverbMix > 0 && this.reverbSend) {
        node.connect(this.reverbSend);
      }
    }
  }

  /**
   * Short realistic filtered noise transient burst (wood tap, metal latch, cloth brush).
   */
  private triggerNoiseBurst(
    startTime: number,
    dur: number,
    freq: number,
    q: number,
    gainPeak: number,
    pan = 0,
    reverbMix = 0.08,
    filterType: BiquadFilterType = 'bandpass',
  ): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.playbackRate.value = 0.92 + Math.random() * 0.16;

    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freq, startTime);
    filter.Q.value = q;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(Math.max(0.001, gainPeak), startTime);
    gain.gain.exponentialRampToValueAtTime(0.0008, startTime + dur);

    src.connect(filter);
    filter.connect(gain);
    this.routeOut(gain, pan, reverbMix);
    src.start(startTime, Math.random() * 1.1);
    src.stop(startTime + dur + 0.015);
  }

  public playFootstep(surface: 'wood' | 'straw' = 'straw', sprinting = false): void {
    const ctx = this.ensureCtx();
    if (!ctx || !this.noiseBuffer) return;
    const t = ctx.currentTime;
    this.stepParity = 1 - this.stepParity;
    const jitter = this.stepParity === 0 ? 1.05 : 0.93;
    const boost = sprinting ? 1.28 : 1.0;
    const pan = this.stepParity === 0 ? -0.06 : 0.06;

    if (surface === 'wood') {
      // Damped hollow plank thump + leather sole scuff
      const thump = ctx.createOscillator();
      thump.type = 'sine';
      thump.frequency.setValueAtTime(118 * jitter, t);
      thump.frequency.exponentialRampToValueAtTime(48, t + 0.055);
      const tGain = ctx.createGain();
      tGain.gain.setValueAtTime(0.085 * boost, t);
      tGain.gain.exponentialRampToValueAtTime(0.001, t + 0.068);
      thump.connect(tGain);
      this.routeOut(tGain, pan, 0.14);
      thump.start(t);
      thump.stop(t + 0.075);

      this.triggerNoiseBurst(t, 0.048, 520 * jitter, 2.1, 0.046 * boost, pan, 0.1);
      return;
    }

    // Dry straw rustle (mid stalk crunch + soft earth sole weight)
    this.triggerNoiseBurst(t, 0.095, 1180 * jitter, 1.25, 0.056 * boost, pan, 0.04);
    this.triggerNoiseBurst(t + 0.014, 0.075, 2550 * jitter, 1.4, 0.026 * boost, pan, 0.03);
    this.triggerNoiseBurst(t, 0.06, 170, 1.1, 0.045 * boost, pan, 0.03, 'lowpass');
  }

  public playCatMeow(proximityRatio: number, pan = 0): void {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const t = ctx.currentTime;
    const vol = 0.011 + proximityRatio * 0.048;

    // Subtle soft glottal source (warm triangle + faint 2nd harmonic sine)
    const glottal = ctx.createOscillator();
    glottal.type = 'triangle';
    const base = 430 + (Math.random() - 0.5) * 32;
    glottal.frequency.setValueAtTime(base * 0.94, t);
    glottal.frequency.exponentialRampToValueAtTime(base * 1.16, t + 0.13);
    glottal.frequency.exponentialRampToValueAtTime(base * 0.78, t + 0.42);

    const overtone = ctx.createOscillator();
    overtone.type = 'sine';
    overtone.frequency.setValueAtTime(base * 1.88, t);
    overtone.frequency.exponentialRampToValueAtTime(base * 2.32, t + 0.13);
    overtone.frequency.exponentialRampToValueAtTime(base * 1.56, t + 0.42);

    const overtoneGain = ctx.createGain();
    overtoneGain.gain.value = 0.22;

    const vib = ctx.createOscillator();
    vib.frequency.value = 4.4;
    const vibGain = ctx.createGain();
    vibGain.gain.value = 3.5;
    vib.connect(vibGain);
    vibGain.connect(glottal.frequency);

    // Muffled natural barn absorption lowpass
    const preLp = ctx.createBiquadFilter();
    preLp.type = 'lowpass';
    preLp.frequency.value = 1150 + proximityRatio * 320;
    preLp.Q.value = 0.7;

    glottal.connect(preLp);
    overtone.connect(overtoneGain);
    overtoneGain.connect(preLp);

    // Gentle mouth formant blended softly with fundamental
    const fMouth = ctx.createBiquadFilter();
    fMouth.type = 'bandpass';
    fMouth.frequency.setValueAtTime(680, t);
    fMouth.frequency.exponentialRampToValueAtTime(960 + proximityRatio * 140, t + 0.14);
    fMouth.frequency.exponentialRampToValueAtTime(640, t + 0.4);
    fMouth.Q.value = 1.4;

    const bodyGain = ctx.createGain();
    bodyGain.gain.value = 0.45;
    const mouthGain = ctx.createGain();
    mouthGain.gain.value = 0.55;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0005, t);
    env.gain.linearRampToValueAtTime(vol, t + 0.085);
    env.gain.setValueAtTime(vol * 0.8, t + 0.2);
    env.gain.exponentialRampToValueAtTime(0.0005, t + 0.44);

    preLp.connect(bodyGain);
    preLp.connect(fMouth);
    fMouth.connect(mouthGain);
    bodyGain.connect(env);
    mouthGain.connect(env);
    this.routeOut(env, pan, 0.22);

    // Whisper-soft breath onset
    this.triggerNoiseBurst(t, 0.09, 1280, 1.4, vol * 0.16, pan, 0.16);

    vib.start(t);
    glottal.start(t);
    overtone.start(t);
    vib.stop(t + 0.46);
    glottal.stop(t + 0.46);
    overtone.stop(t + 0.46);
  }

  public playCatRescue(): void {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const t = ctx.currentTime;

    // Gentle purr-chirp + soft acoustic bell resolve
    const chirp = ctx.createOscillator();
    chirp.type = 'triangle';
    chirp.frequency.setValueAtTime(480, t);
    chirp.frequency.exponentialRampToValueAtTime(720, t + 0.16);
    const cLp = ctx.createBiquadFilter();
    cLp.type = 'lowpass';
    cLp.frequency.value = 1350;
    const cGain = ctx.createGain();
    cGain.gain.setValueAtTime(0.001, t);
    cGain.gain.linearRampToValueAtTime(0.055, t + 0.03);
    cGain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    chirp.connect(cLp);
    cLp.connect(cGain);
    this.routeOut(cGain, 0, 0.26);
    chirp.start(t);
    chirp.stop(t + 0.24);

    this.playAcousticNote(392.0, t + 0.04, 0.55, 0.065, 1300, 0.34);
    this.playAcousticNote(523.25, t + 0.13, 0.65, 0.07, 1450, 0.36);
  }

  public playPigSnort(angry: boolean, pan = 0, atten = 1): void {
    const ctx = this.ensureCtx();
    if (!ctx || atten <= 0.04) return;
    const t = ctx.currentTime;
    const dur = angry ? 0.32 : 0.21;
    const amp = 0.25 + atten * 0.75;

    // Guttural pharyngeal pulse
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    const startFreq = angry ? 128 : 84;
    osc.frequency.setValueAtTime(startFreq + (Math.random() - 0.5) * 12, t);
    osc.frequency.exponentialRampToValueAtTime(angry ? 182 : 70, t + dur * 0.85);

    const flutter = ctx.createOscillator();
    flutter.frequency.value = angry ? 28 : 21;
    const flutterDepth = ctx.createGain();
    flutterDepth.gain.value = angry ? 32 : 16;
    flutter.connect(flutterDepth);
    flutterDepth.connect(osc.frequency);

    const throatFilter = ctx.createBiquadFilter();
    throatFilter.type = 'bandpass';
    throatFilter.frequency.setValueAtTime(angry ? 360 : 240, t);
    throatFilter.Q.value = 1.6;

    const vGain = ctx.createGain();
    const peak = (angry ? 0.14 : 0.068) * amp;
    vGain.gain.setValueAtTime(0.001, t);
    vGain.gain.linearRampToValueAtTime(peak, t + 0.035);
    vGain.gain.exponentialRampToValueAtTime(0.001, t + dur);

    osc.connect(throatFilter);
    throatFilter.connect(vGain);
    this.routeOut(vGain, pan, 0.2);

    // Wet nasal air snort modulated by pharyngeal rattle
    if (this.noiseBuffer) {
      const air = ctx.createBufferSource();
      air.buffer = this.noiseBuffer;
      const snoutBp = ctx.createBiquadFilter();
      snoutBp.type = 'bandpass';
      snoutBp.frequency.setValueAtTime(angry ? 680 : 420, t);
      snoutBp.Q.value = 1.9;

      const airFlutterGain = ctx.createGain();
      airFlutterGain.gain.setValueAtTime((angry ? 0.095 : 0.045) * amp, t);
      airFlutterGain.gain.exponentialRampToValueAtTime(0.001, t + dur * 0.92);

      const flutterMod = ctx.createGain();
      flutterMod.gain.value = (angry ? 220 : 120);
      flutter.connect(flutterMod);
      flutterMod.connect(snoutBp.frequency);

      air.connect(snoutBp);
      snoutBp.connect(airFlutterGain);
      this.routeOut(airFlutterGain, pan, 0.18);
      air.start(t, Math.random() * 0.8);
      air.stop(t + dur + 0.02);
    }

    flutter.start(t);
    osc.start(t);
    flutter.stop(t + dur + 0.02);
    osc.stop(t + dur + 0.02);
  }

  public playPigChargeGrunt(pan = 0, atten = 1): void {
    const ctx = this.ensureCtx();
    if (!ctx || atten <= 0.04) return;
    const t = ctx.currentTime;
    const amp = 0.3 + atten * 0.7;

    const triggerSnortSyllable = (
      offsetSec: number,
      pitchScale: number,
      dur: number,
      peakGain: number,
    ) => {
      const st = t + offsetSec;
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      const f0 = (142 + (Math.random() - 0.5) * 14) * pitchScale;
      osc.frequency.setValueAtTime(f0, st);
      osc.frequency.exponentialRampToValueAtTime(210 * pitchScale, st + dur * 0.42);
      osc.frequency.exponentialRampToValueAtTime(120 * pitchScale, st + dur);

      const flutter = ctx.createOscillator();
      flutter.frequency.value = 38;
      const flutterDepth = ctx.createGain();
      flutterDepth.gain.value = 42;
      flutter.connect(flutterDepth);
      flutterDepth.connect(osc.frequency);

      const throat = ctx.createBiquadFilter();
      throat.type = 'bandpass';
      throat.frequency.setValueAtTime(340, st);
      throat.frequency.exponentialRampToValueAtTime(640, st + dur * 0.5);
      throat.Q.value = 1.5;

      const clipper = this.createClipper(ctx, 'none');
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, st);
      gain.gain.linearRampToValueAtTime(peakGain, st + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, st + dur);

      osc.connect(throat);
      throat.connect(clipper);
      clipper.connect(gain);
      this.routeOut(gain, pan, 0.24);

      if (this.noiseBuffer) {
        const air = ctx.createBufferSource();
        air.buffer = this.noiseBuffer;
        const snoutBp = ctx.createBiquadFilter();
        snoutBp.type = 'bandpass';
        snoutBp.frequency.setValueAtTime(960, st);
        snoutBp.Q.value = 1.8;

        const snoutFlutter = ctx.createGain();
        snoutFlutter.gain.value = 260;
        flutter.connect(snoutFlutter);
        snoutFlutter.connect(snoutBp.frequency);

        const airClip = this.createClipper(ctx, 'none');
        const airGain = ctx.createGain();
        airGain.gain.setValueAtTime(0.001, st);
        airGain.gain.linearRampToValueAtTime(peakGain * 0.85, st + 0.018);
        airGain.gain.exponentialRampToValueAtTime(0.001, st + dur * 0.94);

        air.connect(snoutBp);
        snoutBp.connect(airClip);
        airClip.connect(airGain);
        this.routeOut(airGain, pan, 0.2);

        air.start(st, Math.random() * 0.8);
        air.stop(st + dur + 0.02);
      }

      // Coarse wet "хр-" onset puff
      this.triggerNoiseBurst(st, 0.055, 1150, 1.4, peakGain * 0.6, pan, 0.16);

      flutter.start(st);
      osc.start(st);
      flutter.stop(st + dur + 0.02);
      osc.stop(st + dur + 0.02);
    };

    // Distinct Ukrainian double-grunt "хрю-хрю!"
    triggerSnortSyllable(0, 1.0, 0.13, 0.145 * amp);
    triggerSnortSyllable(0.115, 1.08, 0.16, 0.16 * amp);
  }

  public playPigSqueal(pan = 0, atten = 1): void {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const t = ctx.currentTime;
    const amp = 0.35 + atten * 0.65;

    const osc1 = ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc1.frequency.setValueAtTime(380, t);
    osc1.frequency.exponentialRampToValueAtTime(640, t + 0.075);
    osc1.frequency.exponentialRampToValueAtTime(245, t + 0.36);

    const osc2 = ctx.createOscillator();
    osc2.type = 'sawtooth';
    osc2.frequency.setValueAtTime(396, t);
    osc2.frequency.exponentialRampToValueAtTime(668, t + 0.075);
    osc2.frequency.exponentialRampToValueAtTime(255, t + 0.36);

    const formant = ctx.createBiquadFilter();
    formant.type = 'bandpass';
    formant.frequency.setValueAtTime(1120, t);
    formant.frequency.exponentialRampToValueAtTime(1680, t + 0.09);
    formant.frequency.exponentialRampToValueAtTime(860, t + 0.34);
    formant.Q.value = 1.9;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.11 * amp, t + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.38);

    osc1.connect(formant);
    osc2.connect(formant);
    formant.connect(gain);
    this.routeOut(gain, pan, 0.28);

    // Strained breath noise overlay
    this.triggerNoiseBurst(t, 0.28, 1450, 1.5, 0.065 * amp, pan, 0.2);

    osc1.start(t);
    osc2.start(t);
    osc1.stop(t + 0.39);
    osc2.stop(t + 0.39);
  }

  public playFenceImpact(pan = 0, atten = 1): void {
    const ctx = this.ensureCtx();
    if (!ctx || atten <= 0.06) return;
    const t = ctx.currentTime;
    const amp = 0.25 + atten * 0.75;

    const clipper = this.createClipper(ctx, 'none');
    const thud = ctx.createOscillator();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(98, t);
    thud.frequency.exponentialRampToValueAtTime(34, t + 0.14);
    const tGain = ctx.createGain();
    tGain.gain.setValueAtTime(0.22 * amp, t);
    tGain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    thud.connect(clipper);
    clipper.connect(tGain);
    this.routeOut(tGain, pan, 0.26);
    thud.start(t);
    thud.stop(t + 0.17);

    // Double timber plank rattle
    this.triggerNoiseBurst(t, 0.095, 440, 1.8, 0.12 * amp, pan, 0.2);
    this.triggerNoiseBurst(t + 0.026, 0.075, 920, 2.2, 0.075 * amp, pan, 0.18);
  }

  public playGunshot(weaponId: WeaponId): void {
    const ctx = this.ensureCtx();
    if (!ctx || !this.noiseBuffer) return;
    const t = ctx.currentTime;

    const isShotgun = weaponId === 'shotgun';
    const isRevolver = weaponId === 'revolver';

    // 1. Sharp 8ms supersonic muzzle crack through soft-clipper
    const crackSrc = ctx.createBufferSource();
    crackSrc.buffer = this.noiseBuffer;
    const crackBp = ctx.createBiquadFilter();
    crackBp.type = 'bandpass';
    crackBp.frequency.value = isShotgun ? 1850 : isRevolver ? 2500 : 3000;
    crackBp.Q.value = 0.9;
    const crackClip = this.createClipper(ctx);
    const crackGain = ctx.createGain();
    crackGain.gain.setValueAtTime(isShotgun ? 0.42 : 0.34, t);
    crackGain.gain.exponentialRampToValueAtTime(0.001, t + 0.032);
    crackSrc.connect(crackBp);
    crackBp.connect(crackClip);
    crackClip.connect(crackGain);
    this.routeOut(crackGain, 0, 0.38);
    crackSrc.start(t, Math.random() * 0.5);
    crackSrc.stop(t + 0.04);

    // 2. Powder blast & barn-tail noise
    const tailSrc = ctx.createBufferSource();
    tailSrc.buffer = this.noiseBuffer;
    const tailLp = ctx.createBiquadFilter();
    tailLp.type = 'lowpass';
    const cutoff = isShotgun ? 1850 : isRevolver ? 2450 : 2900;
    const tailDur = isShotgun ? 0.36 : isRevolver ? 0.21 : 0.17;
    tailLp.frequency.setValueAtTime(cutoff, t);
    tailLp.frequency.exponentialRampToValueAtTime(165, t + tailDur);

    const tailGain = ctx.createGain();
    tailGain.gain.setValueAtTime(isShotgun ? 0.34 : 0.23, t);
    tailGain.gain.exponentialRampToValueAtTime(0.001, t + tailDur + 0.02);

    tailSrc.connect(tailLp);
    tailLp.connect(tailGain);
    this.routeOut(tailGain, 0, isShotgun ? 0.65 : 0.48);
    tailSrc.start(t, Math.random() * 0.6);
    tailSrc.stop(t + tailDur + 0.04);

    // 3. Chest sub-punch
    const bodyClip = this.createClipper(ctx, 'none');
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(isShotgun ? 124 : isRevolver ? 172 : 196, t);
    osc.frequency.exponentialRampToValueAtTime(34, t + (isShotgun ? 0.16 : 0.11));
    const oGain = ctx.createGain();
    oGain.gain.setValueAtTime(isShotgun ? 0.32 : 0.24, t);
    oGain.gain.exponentialRampToValueAtTime(0.001, t + 0.17);
    osc.connect(bodyClip);
    bodyClip.connect(oGain);
    this.routeOut(oGain, 0, 0.22);
    osc.start(t);
    osc.stop(t + 0.18);

    // 4. Dry mechanical action clack (pure damped steel/bolt noise, zero synth chirp)
    if (isShotgun) {
      this.triggerNoiseBurst(t + 0.095, 0.036, 1750, 3.4, 0.068, 0.12, 0.12);
      this.triggerNoiseBurst(t + 0.145, 0.032, 920, 2.8, 0.048, 0.14, 0.1);
    } else if (isRevolver) {
      this.triggerNoiseBurst(t + 0.035, 0.024, 2400, 4.2, 0.055, 0.1, 0.08);
    } else {
      this.triggerNoiseBurst(t + 0.042, 0.026, 2900, 3.8, 0.052, 0.14, 0.08);
      this.triggerNoiseBurst(t + 0.088, 0.022, 3800, 4.5, 0.028, 0.22, 0.08);
    }
  }

  public playImpact(kind?: AABB['kind'] | null, pan = 0, atten = 1): void {
    const ctx = this.ensureCtx();
    if (!ctx || !kind || atten <= 0.05) return;
    const t = ctx.currentTime + 0.018;

    if (kind === 'barrel') {
      // Hollow oak barrel stave thump + crisp splinter
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(165, t);
      osc.frequency.exponentialRampToValueAtTime(74, t + 0.11);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.095 * atten, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      osc.connect(gain);
      this.routeOut(gain, pan, 0.24);
      osc.start(t);
      osc.stop(t + 0.13);

      this.triggerNoiseBurst(t, 0.042, 740, 2.6, 0.065 * atten, pan, 0.16);
    } else if (kind === 'hay' || kind === 'sack') {
      // Muffled straw / burlap thud
      this.triggerNoiseBurst(t, 0.085, 360, 0.9, 0.062 * atten, pan, 0.06, 'lowpass');
      this.triggerNoiseBurst(t, 0.05, 1150, 1.4, 0.028 * atten, pan, 0.05);
    } else {
      // Wood / wall / fence bullet crack & chip
      this.triggerNoiseBurst(t, 0.055, 860 + Math.random() * 180, 2.5, 0.075 * atten, pan, 0.16);
      this.triggerNoiseBurst(t + 0.006, 0.032, 2150, 3.0, 0.042 * atten, pan, 0.14);
    }
  }

  public playDryFire(): void {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const t = ctx.currentTime;
    // Two tight steel firing-pin/hammer clicks (no square-wave blip)
    this.triggerNoiseBurst(t, 0.018, 2850, 4.5, 0.082, 0.12, 0.06);
    this.triggerNoiseBurst(t + 0.015, 0.02, 1650, 3.8, 0.052, 0.12, 0.06);
  }

  public playPickup(): void {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const t = ctx.currentTime;
    // Wooden rack lift thud + leather sling rustle + crisp steel chamber clack
    this.triggerNoiseBurst(t, 0.075, 290, 1.4, 0.11, 0.06, 0.14, 'lowpass');
    this.triggerNoiseBurst(t + 0.022, 0.06, 840, 1.8, 0.065, 0.08, 0.12);
    this.triggerNoiseBurst(t + 0.052, 0.028, 2450, 4.2, 0.085, 0.1, 0.15);
    this.triggerNoiseBurst(t + 0.105, 0.024, 3100, 4.8, 0.07, 0.12, 0.12);
  }

  public playPlayerHurt(): void {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const t = ctx.currentTime;
    const clipper = this.createClipper(ctx, 'none');

    // Visceral low body thump
    const thump = ctx.createOscillator();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(104, t);
    thump.frequency.exponentialRampToValueAtTime(30, t + 0.22);

    const tGain = ctx.createGain();
    tGain.gain.setValueAtTime(0.28, t);
    tGain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
    thump.connect(clipper);
    clipper.connect(tGain);
    this.routeOut(tGain, 0, 0.2);
    thump.start(t);
    thump.stop(t + 0.25);

    // Organic heavy cloth scuff & winded knock burst
    this.triggerNoiseBurst(t, 0.14, 340, 1.2, 0.16, 0, 0.18, 'lowpass');
    this.triggerNoiseBurst(t + 0.015, 0.11, 960, 1.5, 0.075, 0, 0.12);
  }

  public playBossRoar(pan = 0, atten = 1): void {
    const ctx = this.ensureCtx();
    if (!ctx || atten <= 0.04) return;
    const t = ctx.currentTime;
    const clipper = this.createClipper(ctx, '2x');

    for (const detune of [1, 0.96]) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(102 * detune, t);
      osc.frequency.exponentialRampToValueAtTime(46 * detune, t + 0.58);

      const bp = ctx.createBiquadFilter();
      bp.type = 'lowpass';
      bp.frequency.setValueAtTime(420, t);
      bp.frequency.exponentialRampToValueAtTime(180, t + 0.6);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.01, t);
      g.gain.linearRampToValueAtTime(0.18 * atten, t + 0.06);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.64);

      osc.connect(bp);
      bp.connect(clipper);
      clipper.connect(g);
      this.routeOut(g, pan, 0.42);
      osc.start(t);
      osc.stop(t + 0.66);
    }

    this.triggerNoiseBurst(t + 0.02, 0.46, 360, 1.1, 0.16 * atten, pan, 0.34, 'lowpass');
  }

  public playBossStomp(pan = 0, atten = 1): void {
    const ctx = this.ensureCtx();
    if (!ctx || atten <= 0.04) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(92, t);
    osc.frequency.exponentialRampToValueAtTime(24, t + 0.34);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.34 * atten, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
    osc.connect(g);
    this.routeOut(g, pan, 0.35);
    osc.start(t);
    osc.stop(t + 0.38);

    this.triggerNoiseBurst(t, 0.24, 240, 0.9, 0.22 * atten, pan, 0.28, 'lowpass');
    this.triggerNoiseBurst(t + 0.01, 0.12, 780, 1.6, 0.1 * atten, pan, 0.2);
  }

  public playBossStunCrash(pan = 0, atten = 1): void {
    const ctx = this.ensureCtx();
    if (!ctx || atten <= 0.04) return;
    const t = ctx.currentTime;
    this.triggerNoiseBurst(t, 0.16, 480, 1.5, 0.24 * atten, pan, 0.32, 'lowpass');
    this.triggerNoiseBurst(t + 0.01, 0.09, 1850, 3.2, 0.14 * atten, pan, 0.26);
    const dazeOsc = ctx.createOscillator();
    dazeOsc.type = 'triangle';
    dazeOsc.frequency.setValueAtTime(160, t + 0.06);
    dazeOsc.frequency.exponentialRampToValueAtTime(68, t + 0.42);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.14 * atten, t + 0.06);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.44);
    dazeOsc.connect(g);
    this.routeOut(g, pan, 0.3);
    dazeOsc.start(t + 0.06);
    dazeOsc.stop(t + 0.46);
  }

  public playBossPounce(pan = 0, atten = 1): void {
    const ctx = this.ensureCtx();
    if (!ctx || atten <= 0.04) return;
    const t = ctx.currentTime;
    const whoosh = ctx.createOscillator();
    whoosh.type = 'triangle';
    whoosh.frequency.setValueAtTime(75, t);
    whoosh.frequency.exponentialRampToValueAtTime(195, t + 0.16);
    whoosh.frequency.exponentialRampToValueAtTime(62, t + 0.38);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.01, t);
    g.gain.linearRampToValueAtTime(0.22 * atten, t + 0.06);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
    whoosh.connect(g);
    this.routeOut(g, pan, 0.3);
    whoosh.start(t);
    whoosh.stop(t + 0.42);
    this.triggerNoiseBurst(t, 0.28, 380, 1.1, 0.18 * atten, pan, 0.24, 'bandpass');
  }

  public playBossSpin(pan = 0, atten = 1): void {
    const ctx = this.ensureCtx();
    if (!ctx || atten <= 0.04) return;
    const t = ctx.currentTime;
    this.triggerNoiseBurst(t, 0.22, 620, 1.6, 0.16 * atten, pan, 0.24);
    this.triggerNoiseBurst(t + 0.24, 0.22, 740, 1.8, 0.16 * atten, -pan * 0.6, 0.24);
    this.triggerNoiseBurst(t + 0.48, 0.22, 660, 1.7, 0.14 * atten, pan * 0.6, 0.24);
  }

  public playBossBarrageThrow(pan = 0, atten = 1): void {
    const ctx = this.ensureCtx();
    if (!ctx || atten <= 0.04) return;
    const t = ctx.currentTime;
    this.triggerNoiseBurst(t, 0.14, 340, 1.2, 0.2 * atten, pan, 0.26, 'lowpass');
    this.triggerNoiseBurst(t + 0.04, 0.18, 920, 1.8, 0.12 * atten, pan, 0.22);
  }

  public playBossFrenzyDash(pan = 0, atten = 1): void {
    const ctx = this.ensureCtx();
    if (!ctx || atten <= 0.04) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(145, t);
    osc.frequency.exponentialRampToValueAtTime(64, t + 0.22);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 460;
    bp.Q.value = 1.4;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.01, t);
    g.gain.linearRampToValueAtTime(0.2 * atten, t + 0.025);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
    osc.connect(bp);
    bp.connect(g);
    this.routeOut(g, pan, 0.3);
    osc.start(t);
    osc.stop(t + 0.25);
    this.triggerNoiseBurst(t, 0.12, 720, 1.6, 0.16 * atten, pan, 0.22);
  }

  public playBossBellowShock(pan = 0, atten = 1): void {
    const ctx = this.ensureCtx();
    if (!ctx || atten <= 0.04) return;
    const t = ctx.currentTime;
    this.playBossRoar(pan, atten);
    this.triggerNoiseBurst(t + 0.05, 0.28, 220, 1.0, 0.22 * atten, pan, 0.38, 'lowpass');
  }

  public playBossRewardFanfare(): void {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const t = ctx.currentTime;
    const notes: Array<[number, number, number]> = [
      [392.0, 0.0, 0.55],
      [493.88, 0.09, 0.6],
      [587.33, 0.18, 0.72],
      [783.99, 0.28, 1.05],
    ];
    for (const [freq, off, dur] of notes) {
      this.playAcousticNote(freq, t + off, dur, 0.088, 1750, 0.42);
    }
  }

  /**
   * Warm damped acoustic plucked string voice for restrained atmospheric ending stings.
   */
  private playAcousticNote(
    freq: number,
    startTime: number,
    dur: number,
    gainPeak: number,
    brightness = 1400,
    reverbMix = 0.38,
  ): void {
    if (!this.ctx) return;
    const osc1 = this.ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc1.frequency.setValueAtTime(freq, startTime);

    const osc2 = this.ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(freq * 1.0025, startTime);

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(brightness, startTime);
    lp.frequency.exponentialRampToValueAtTime(Math.max(240, freq * 1.3), startTime + dur * 0.75);
    lp.Q.value = 0.8;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, startTime);
    gain.gain.linearRampToValueAtTime(gainPeak, startTime + 0.014);
    gain.gain.exponentialRampToValueAtTime(0.0008, startTime + dur);

    osc1.connect(lp);
    osc2.connect(lp);
    lp.connect(gain);
    this.routeOut(gain, 0, reverbMix);

    osc1.start(startTime);
    osc2.start(startTime);
    osc1.stop(startTime + dur + 0.02);
    osc2.stop(startTime + dur + 0.02);
  }

  public playStageUnlockCue(): void {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const t = ctx.currentTime;
    const notes: Array<[number, number, number]> = [
      [329.63, 0.0, 0.45],
      [440.0, 0.1, 0.5],
      [523.25, 0.22, 0.72],
    ];
    for (const [freq, off, dur] of notes) {
      this.playAcousticNote(freq, t + off, dur, 0.072, 1450, 0.36);
    }
  }

  public playVictory(): void {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const t = ctx.currentTime;
    // Warm folk-acoustic D-major 9 resolution
    const chord: Array<[number, number, number]> = [
      [293.66, 0.0, 0.85],
      [440.0, 0.08, 0.8],
      [587.33, 0.16, 0.85],
      [739.99, 0.25, 0.95],
      [659.25, 0.35, 1.05],
    ];
    for (const [freq, off, dur] of chord) {
      this.playAcousticNote(freq, t + off, dur, 0.085, 1650, 0.4);
    }
  }

  public playWeaponSwap(): void {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const t = ctx.currentTime;
    // Sling cloth brush + quiet steel latch tick
    this.triggerNoiseBurst(t, 0.055, 680, 1.5, 0.058, 0.14, 0.08);
    this.triggerNoiseBurst(t + 0.028, 0.018, 2250, 4.0, 0.048, 0.14, 0.08);
  }

  public playUiClick(): void {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const t = ctx.currentTime;
    this.triggerNoiseBurst(t, 0.016, 1350, 2.8, 0.052, 0, 0.02);
    this.triggerNoiseBurst(t, 0.022, 320, 1.4, 0.036, 0, 0.02, 'lowpass');
  }

  public playCatAngryYowl(): void {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const t = ctx.currentTime;

    const carrier = ctx.createOscillator();
    carrier.type = 'sawtooth';
    carrier.frequency.setValueAtTime(690, t);
    carrier.frequency.exponentialRampToValueAtTime(1080, t + 0.08);
    carrier.frequency.exponentialRampToValueAtTime(510, t + 0.38);

    const rasp = ctx.createOscillator();
    rasp.frequency.value = 34;
    const raspGain = ctx.createGain();
    raspGain.gain.value = 45;
    rasp.connect(raspGain);
    raspGain.connect(carrier.frequency);

    const formant = ctx.createBiquadFilter();
    formant.type = 'bandpass';
    formant.frequency.setValueAtTime(1250, t);
    formant.frequency.exponentialRampToValueAtTime(1920, t + 0.09);
    formant.frequency.exponentialRampToValueAtTime(920, t + 0.38);
    formant.Q.value = 2.4;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.01, t);
    gain.gain.linearRampToValueAtTime(0.16, t + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.44);

    carrier.connect(formant);
    formant.connect(gain);
    this.routeOut(gain, 0, 0.36);

    this.triggerNoiseBurst(t, 0.28, 2650, 1.4, 0.14, 0, 0.22);

    rasp.start(t);
    carrier.start(t);
    rasp.stop(t + 0.45);
    carrier.stop(t + 0.45);
  }

  public playEasterEggSting(): void {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const t = ctx.currentTime;
    // Tense sparse acoustic minor-second/tritone pluck
    const notes: Array<[number, number, number]> = [
      [329.63, 0.0, 0.55],
      [311.13, 0.12, 0.55],
      [293.66, 0.24, 0.6],
      [220.0, 0.38, 0.9],
    ];
    for (const [freq, off, dur] of notes) {
      this.playAcousticNote(freq, t + off, dur, 0.088, 1250, 0.42);
    }
  }

  public playDefeat(): void {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const t = ctx.currentTime;
    // Low somber acoustic descent + muffled wood settle
    this.triggerNoiseBurst(t, 0.18, 220, 1.0, 0.14, 0, 0.28, 'lowpass');
    const notes: Array<[number, number, number]> = [
      [246.94, 0.0, 0.55],
      [220.0, 0.14, 0.55],
      [185.0, 0.28, 0.65],
      [146.83, 0.44, 0.95],
    ];
    for (const [freq, off, dur] of notes) {
      this.playAcousticNote(freq, t + off, dur, 0.085, 860, 0.36);
    }
  }

  public dispose(): void {
    try {
      this.ambienceSrc?.stop();
      this.ambienceLfo?.stop();
      void this.ctx?.close();
    } catch {
      // ignore close errors
    }
    this.ambienceSrc = null;
    this.ambienceLfo = null;
    this.ctx = null;
  }
}
