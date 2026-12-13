import type { EngineType } from '../types/game';

function makeSoftClipCurve(amount = 28): Float32Array<ArrayBuffer> {
  const n = 256;
  const buf = new ArrayBuffer(n * 4);
  const curve = new Float32Array(buf);
  const deg = Math.PI / 180;
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curve[i] = ((3 + amount) * x * 20 * deg) / (Math.PI + amount * Math.abs(x));
  }
  return curve;
}

export class ProceduralSoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineOsc: OscillatorNode | null = null;
  private subOsc: OscillatorNode | null = null;
  private harmonicOsc: OscillatorNode | null = null;
  private lopeOsc: OscillatorNode | null = null;
  private lopeGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private exhaustRumbleGain: GainNode | null = null;
  private engineGain: GainNode | null = null;
  private turboOsc: OscillatorNode | null = null;
  private turboGain: GainNode | null = null;
  private tireGain: GainNode | null = null;
  private sirenOsc: OscillatorNode | null = null;
  private sirenGain: GainNode | null = null;
  private sirenLfo: OscillatorNode | null = null;
  private sirenActive = false;
  private noiseBuffer: AudioBuffer | null = null;
  private initialized = false;
  private enabled = true;
  private prevThrottle = 0;
  private prevBoost = 0;
  private lastBovTime = 0;

  public setEnabled(enabled: boolean) {
    this.enabled = enabled;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(enabled ? 0.32 : 0, this.ctx.currentTime, 0.05);
    }
  }

  public unlock() {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }

    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.enabled ? 0.32 : 0;
      this.masterGain.connect(this.ctx.destination);

      // Shared white-noise buffer for exhaust burble, intake air, BOV flutter & tire screech
      const bufferSize = Math.floor(this.ctx.sampleRate * 1.5);
      this.noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const output = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        output[i] = Math.random() * 2 - 1;
      }

      // Warm exhaust saturation + dynamic throttle-controlled lowpass filter
      const shaper = this.ctx.createWaveShaper();
      shaper.curve = makeSoftClipCurve(24);
      shaper.oversample = '2x';

      this.engineFilter = this.ctx.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = 280;
      this.engineFilter.Q.value = 2.6;

      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0.09;

      this.engineGain.connect(shaper);
      shaper.connect(this.engineFilter);
      this.engineFilter.connect(this.masterGain);

      // 1. Primary cylinder firing tone
      this.engineOsc = this.ctx.createOscillator();
      this.engineOsc.type = 'sawtooth';
      this.engineOsc.frequency.value = 48;
      this.engineOsc.connect(this.engineGain);
      this.engineOsc.start();

      // 2. Deep crankshaft sub-bass rumble
      this.subOsc = this.ctx.createOscillator();
      this.subOsc.type = 'triangle';
      this.subOsc.frequency.value = 24;
      const subGain = this.ctx.createGain();
      subGain.gain.value = 0.85;
      this.subOsc.connect(subGain);
      subGain.connect(this.engineGain);
      this.subOsc.start();

      // 3. Upper exhaust rasp / valvetrain harmonic (2x firing frequency)
      this.harmonicOsc = this.ctx.createOscillator();
      this.harmonicOsc.type = 'square';
      this.harmonicOsc.frequency.value = 96;
      const harmGain = this.ctx.createGain();
      harmGain.gain.value = 0.24;
      this.harmonicOsc.connect(harmGain);
      harmGain.connect(this.engineGain);
      this.harmonicOsc.start();

      // 4. Camshaft idle lope modulation for authentic mechanical throb
      this.lopeOsc = this.ctx.createOscillator();
      this.lopeOsc.type = 'sine';
      this.lopeOsc.frequency.value = 14;
      this.lopeGain = this.ctx.createGain();
      this.lopeGain.gain.value = 0.02;
      this.lopeOsc.connect(this.lopeGain);
      this.lopeGain.connect(this.engineGain.gain);
      this.lopeOsc.start();

      // 5. Continuous low-frequency exhaust airflow / rumble noise
      const rumbleNoise = this.ctx.createBufferSource();
      rumbleNoise.buffer = this.noiseBuffer;
      rumbleNoise.loop = true;
      const rumbleFilter = this.ctx.createBiquadFilter();
      rumbleFilter.type = 'bandpass';
      rumbleFilter.frequency.value = 145;
      rumbleFilter.Q.value = 1.4;
      this.exhaustRumbleGain = this.ctx.createGain();
      this.exhaustRumbleGain.gain.value = 0.05;
      rumbleNoise.connect(rumbleFilter);
      rumbleFilter.connect(this.exhaustRumbleGain);
      this.exhaustRumbleGain.connect(this.masterGain);
      rumbleNoise.start();

      // 6. Turbocharger compressor spool whistle
      this.turboGain = this.ctx.createGain();
      this.turboGain.gain.value = 0;
      this.turboOsc = this.ctx.createOscillator();
      this.turboOsc.type = 'sine';
      this.turboOsc.frequency.value = 2100;
      this.turboOsc.connect(this.turboGain);
      this.turboGain.connect(this.masterGain);
      this.turboOsc.start();

      // 7. Tire screech noise loop
      const whiteNoise = this.ctx.createBufferSource();
      whiteNoise.buffer = this.noiseBuffer;
      whiteNoise.loop = true;
      const tireFilter = this.ctx.createBiquadFilter();
      tireFilter.type = 'bandpass';
      tireFilter.frequency.value = 1280;
      tireFilter.Q.value = 4.2;
      this.tireGain = this.ctx.createGain();
      this.tireGain.gain.value = 0;
      whiteNoise.connect(tireFilter);
      tireFilter.connect(this.tireGain);
      this.tireGain.connect(this.masterGain);
      whiteNoise.start();

      // 8. Police Interceptor Siren (wail sweep modulated by 1.3 Hz LFO)
      this.sirenGain = this.ctx.createGain();
      this.sirenGain.gain.value = 0;
      this.sirenOsc = this.ctx.createOscillator();
      this.sirenOsc.type = 'triangle';
      this.sirenOsc.frequency.value = 740;
      this.sirenLfo = this.ctx.createOscillator();
      this.sirenLfo.type = 'sine';
      this.sirenLfo.frequency.value = 1.45;
      const sirenLfoGain = this.ctx.createGain();
      sirenLfoGain.gain.value = 240;
      this.sirenLfo.connect(sirenLfoGain);
      sirenLfoGain.connect(this.sirenOsc.frequency);
      this.sirenOsc.connect(this.sirenGain);
      this.sirenGain.connect(this.masterGain);
      this.sirenOsc.start();
      this.sirenLfo.start();

      this.initialized = true;
    } catch {
      // Audio blocked or unsupported
    }
  }

  public update(
    rpm: number,
    pitchMult: number,
    turboBoost: number,
    slipAmount: number,
    throttle: number,
    engineType?: EngineType
  ) {
    if (
      !this.initialized ||
      !this.ctx ||
      !this.engineOsc ||
      !this.subOsc ||
      !this.harmonicOsc ||
      !this.lopeOsc ||
      !this.lopeGain ||
      !this.engineFilter ||
      !this.exhaustRumbleGain ||
      !this.engineGain ||
      !this.turboOsc ||
      !this.turboGain ||
      !this.tireGain
    ) {
      return;
    }

    const safeRpm = Number.isFinite(rpm) ? rpm : 800;
    const safePitch = Number.isFinite(pitchMult) ? Math.max(0.4, Math.min(2.2, pitchMult)) : 1;
    const safeBoost = Number.isFinite(turboBoost) ? Math.max(0, Math.min(4, turboBoost)) : 0;
    const safeSlip = Number.isFinite(slipAmount) ? Math.max(0, Math.min(3, slipAmount)) : 0;
    const safeThrottle = Number.isFinite(throttle) ? Math.max(0, Math.min(1, throttle)) : 0;

    const now = this.ctx.currentTime;
    const rpmNorm = Math.max(0, Math.min(1, (safeRpm - 800) / 7400));

    // Authentic 4-stroke firing cadence scaled by engine architecture
    const engineFlavor =
      engineType === 'v16_quad'
        ? 1.32
        : engineType === 'v12_hyper'
          ? 1.24
          : engineType === 'v10_screamer'
            ? 1.15
            : engineType === 'v8_muscle'
              ? 0.78
              : engineType === 'v6_twin'
                ? 0.96
                : 1.05;

    const baseFreq = (26 + rpmNorm * 136) * ((safePitch + engineFlavor) * 0.5);
    this.engineOsc.frequency.setTargetAtTime(baseFreq, now, 0.035);
    this.subOsc.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.035);
    this.harmonicOsc.frequency.setTargetAtTime(baseFreq * 2.02, now, 0.035);

    // Subtle cam chop at idle, smooth roar at high RPM
    const isV8Chop = engineType === 'v8_muscle' ? 1.5 : 1.0;
    this.lopeOsc.frequency.setTargetAtTime(10 + rpmNorm * 26, now, 0.06);
    this.lopeGain.gain.setTargetAtTime((1 - rpmNorm * 0.7) * 0.025 * isV8Chop, now, 0.06);

    // Open exhaust resonance filter dynamically with RPM + throttle load
    const cutoff = 230 + rpmNorm * 1400 + safeThrottle * 560;
    this.engineFilter.frequency.setTargetAtTime(cutoff, now, 0.045);

    const loadGain = 0.075 + safeThrottle * 0.115 + rpmNorm * 0.045;
    this.engineGain.gain.setTargetAtTime(loadGain, now, 0.045);
    this.exhaustRumbleGain.gain.setTargetAtTime(0.035 + safeThrottle * 0.065 + rpmNorm * 0.04, now, 0.05);

    // Turbo spool whistle
    const tGain = Math.max(0, safeBoost - 0.12) * 0.032;
    this.turboOsc.frequency.setTargetAtTime(1900 + safeBoost * 1850, now, 0.05);
    this.turboGain.gain.setTargetAtTime(tGain, now, 0.05);

    // Turbo blow-off valve flutter ("pssshh-tutu!") + exhaust pop on throttle lift-off
    if (
      this.prevThrottle > 0.45 &&
      safeThrottle < 0.15 &&
      this.prevBoost > 0.42 &&
      now - this.lastBovTime > 0.65
    ) {
      this.lastBovTime = now;
      this.playBlowOffAndCrackle(this.prevBoost);
    }
    this.prevThrottle = safeThrottle;
    this.prevBoost = safeBoost;

    // Tire screech
    const screech = Math.min(0.18, Math.max(0, safeSlip) * 0.16);
    this.tireGain.gain.setTargetAtTime(screech, now, 0.05);
  }

  private playBlowOffAndCrackle(boost: number) {
    if (!this.initialized || !this.ctx || !this.masterGain || !this.noiseBuffer || !this.enabled) {
      return;
    }
    const now = this.ctx.currentTime;
    // Blow-off valve flutter bursts
    for (let i = 0; i < 3; i++) {
      const t = now + i * 0.065;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(3400 - i * 450, t);
      bp.Q.value = 3.2;
      const g = this.ctx.createGain();
      const amp = Math.min(0.14, 0.07 * boost) * (1 - i * 0.28);
      g.gain.setValueAtTime(amp, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
      src.connect(bp);
      bp.connect(g);
      g.connect(this.masterGain);
      src.start(t);
      src.stop(t + 0.06);
    }

    // Subtle exhaust overrun burble pop
    const popOsc = this.ctx.createOscillator();
    const popGain = this.ctx.createGain();
    popOsc.type = 'triangle';
    popOsc.frequency.setValueAtTime(115, now + 0.08);
    popOsc.frequency.exponentialRampToValueAtTime(42, now + 0.15);
    popGain.gain.setValueAtTime(0.16, now + 0.08);
    popGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    popOsc.connect(popGain);
    popGain.connect(this.masterGain);
    popOsc.start(now + 0.08);
    popOsc.stop(now + 0.17);
  }

  public playExhaustBackfire(intensity = 1) {
    if (!this.initialized || !this.ctx || !this.masterGain || !this.noiseBuffer || !this.enabled) {
      return;
    }
    const now = this.ctx.currentTime;
    const clamped = Number.isFinite(intensity) ? Math.max(0.4, Math.min(1.8, intensity)) : 1;
    const popCount = clamped > 1.05 ? 3 : 2;

    for (let i = 0; i < popCount; i++) {
      const t = now + i * 0.068;
      // Sharp low-mid combustion bang
      const bangOsc = this.ctx.createOscillator();
      const bangGain = this.ctx.createGain();
      bangOsc.type = 'sawtooth';
      bangOsc.frequency.setValueAtTime(165 - i * 24, t);
      bangOsc.frequency.exponentialRampToValueAtTime(38, t + 0.085);
      const bangAmp = Math.min(0.28, (0.19 - i * 0.03) * clamped);
      bangGain.gain.setValueAtTime(bangAmp, t);
      bangGain.gain.exponentialRampToValueAtTime(0.001, t + 0.095);
      bangOsc.connect(bangGain);
      bangGain.connect(this.masterGain);
      bangOsc.start(t);
      bangOsc.stop(t + 0.1);

      // High-energy exhaust crackle noise burst
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(950 + i * 280, t);
      bp.Q.value = 1.6;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(Math.min(0.24, 0.17 * clamped), t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
      src.connect(bp);
      bp.connect(ng);
      ng.connect(this.masterGain);
      src.start(t);
      src.stop(t + 0.09);
    }
  }

  public playEngineStart() {
    if (!this.initialized || !this.ctx || !this.masterGain || !this.enabled) return;
    const now = this.ctx.currentTime;
    // Brief starter crank bursts followed by V-engine bark
    for (let i = 0; i < 3; i++) {
      const t = now + i * 0.095;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(75, t);
      osc.frequency.linearRampToValueAtTime(105, t + 0.07);
      g.gain.setValueAtTime(0.12, t);
      g.gain.exponentialRampToValueAtTime(0.005, t + 0.085);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.09);
    }
    const bark = this.ctx.createOscillator();
    const barkG = this.ctx.createGain();
    bark.type = 'sawtooth';
    bark.frequency.setValueAtTime(95, now + 0.28);
    bark.frequency.exponentialRampToValueAtTime(52, now + 0.62);
    barkG.gain.setValueAtTime(0.22, now + 0.28);
    barkG.gain.exponentialRampToValueAtTime(0.001, now + 0.65);
    bark.connect(barkG);
    barkG.connect(this.masterGain);
    bark.start(now + 0.28);
    bark.stop(now + 0.66);
  }

  public playShiftClick() {
    if (!this.initialized || !this.ctx || !this.masterGain || !this.enabled) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(70, now + 0.06);
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  public playDoorLatch() {
    if (!this.initialized || !this.ctx || !this.masterGain || !this.enabled) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(260, now);
    osc.frequency.exponentialRampToValueAtTime(95, now + 0.09);
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  public playPurchaseChime() {
    if (!this.initialized || !this.ctx || !this.masterGain || !this.enabled) return;
    const now = this.ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.06);
      g.gain.setValueAtTime(0.14, now + i * 0.06);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.06 + 0.25);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now + i * 0.06);
      osc.stop(now + i * 0.06 + 0.26);
    });
  }

  public playIndicatorTick(tickHigh: boolean) {
    if (!this.initialized || !this.ctx || !this.masterGain || !this.enabled) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(tickHigh ? 920 : 680, now);
    osc.frequency.exponentialRampToValueAtTime(180, now + 0.025);
    g.gain.setValueAtTime(0.1, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.03);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.035);
  }

  public playSwitchClick() {
    if (!this.initialized || !this.ctx || !this.masterGain || !this.enabled) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(160, now + 0.04);
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.05);
  }

  public setPoliceSiren(active: boolean) {
    if (this.sirenActive === active) return;
    this.sirenActive = active;
    if (!this.initialized || !this.ctx || !this.sirenGain) return;
    const now = this.ctx.currentTime;
    this.sirenGain.gain.setTargetAtTime(active ? 0.11 : 0, now, 0.08);
  }

  public dispose() {
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.initialized = false;
  }
}
