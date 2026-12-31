/**
 * Procedural Web Audio synthesizer for Bastion Tactique.
 * Produces tactile, warm acoustic-leaning SFX with voice throttling so continuous
 * troop clashes and dispatches stay crisp and pleasant.
 */
class SoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private masterGain: GainNode | null = null;
  private muted = false;
  private lastTimes: Record<string, number> = {};

  setMuted(m: boolean) {
    this.muted = m;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(m ? 0 : 0.65, this.ctx.currentTime, 0.02);
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  unlock() {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.65;
      this.masterGain.connect(this.ctx.destination);
      this.buildNoiseBuffer();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  private buildNoiseBuffer() {
    if (!this.ctx) return;
    const len = this.ctx.sampleRate * 0.5;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buf;
  }

  private canPlay(key: string, minGapMs: number): boolean {
    if (this.muted || !this.ctx || !this.masterGain || this.ctx.state !== 'running') return false;
    const now = performance.now();
    const prev = this.lastTimes[key] ?? 0;
    if (now - prev < minGapMs) return false;
    this.lastTimes[key] = now;
    return true;
  }

  private tone(
    freq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    delay = 0
  ) {
    if (!this.ctx || !this.masterGain) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + duration);
    }
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(volume, t0 + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }

  private noiseBurst(duration: number, filterFreq: number, q: number, volume: number, delay = 0) {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const t0 = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(filterFreq, t0);
    filter.Q.setValueAtTime(q, t0);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(volume, t0 + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(t0);
    src.stop(t0 + duration + 0.02);
  }

  // Soft wooden pluck when grabbing or chaining a tower
  playTowerSelect(chainIndex = 0) {
    if (!this.canPlay('select', 45)) return;
    const scale = [392, 440, 493.88, 587.33, 659.25];
    const f = scale[Math.min(chainIndex, scale.length - 1)];
    this.tone(f, f * 1.04, 0.11, 'triangle', 0.18);
    this.tone(f * 2, f * 2, 0.06, 'sine', 0.06);
  }

  // Snappy tactile click when creating a supply lane
  playLaneConnect(isReinforce: boolean) {
    if (!this.canPlay('connect', 55)) return;
    if (isReinforce) {
      this.tone(523.25, 659.25, 0.14, 'triangle', 0.2);
      this.tone(783.99, 783.99, 0.16, 'sine', 0.11, 0.045);
    } else {
      this.tone(330, 493.88, 0.13, 'triangle', 0.22);
      this.tone(659.25, 659.25, 0.12, 'sine', 0.1, 0.04);
    }
  }

  // Clean snip whoosh when slicing a lane
  playLaneCut() {
    if (!this.canPlay('cut', 70)) return;
    this.noiseBurst(0.11, 2200, 1.4, 0.16);
    this.tone(620, 260, 0.09, 'sine', 0.12);
  }

  // Subtle rhythmic pop on unit dispatch (weightier for vehicles & tanks)
  playDispatch(isPlayer: boolean, tier = 1) {
    if (!this.canPlay(isPlayer ? 'dispP' : 'dispE', isPlayer ? 95 : 190)) return;
    if (tier >= 4) {
      const f = (tier === 5 ? 92 : 118) + Math.random() * 14;
      this.tone(f, f * 0.56, 0.11, 'triangle', isPlayer ? 0.11 : 0.05);
      this.noiseBurst(0.06, 520, 1.0, isPlayer ? 0.065 : 0.03);
      return;
    }
    if (tier === 3) {
      const f = (isPlayer ? 220 : 180) + Math.random() * 25;
      this.tone(f, f * 1.18, 0.075, 'triangle', isPlayer ? 0.075 : 0.035);
      return;
    }
    const base = isPlayer ? (tier === 2 ? 235 : 280) + Math.random() * 30 : 210 + Math.random() * 25;
    this.tone(base, base * 0.68, 0.055, 'sine', isPlayer ? 0.065 : 0.03);
  }

  // Crisp light clink on mid-lane unit clash
  playClash() {
    if (!this.canPlay('clash', 68)) return;
    const pitch = 1150 + Math.random() * 350;
    this.tone(pitch, pitch * 0.65, 0.05, 'triangle', 0.055);
    this.noiseBurst(0.035, 3200, 2.2, 0.05);
  }

  // Soft thump on unit hitting a tower
  playTowerHit(isPlayerTower: boolean) {
    if (!this.canPlay(isPlayerTower ? 'hitP' : 'hitE', 75)) return;
    const f = isPlayerTower ? 175 + Math.random() * 20 : 210 + Math.random() * 25;
    this.tone(f, f * 0.55, 0.075, 'triangle', isPlayerTower ? 0.09 : 0.065);
  }

  // Heavy artillery boom from Bastion turrets
  playCannonFire() {
    if (!this.canPlay('cannon', 180)) return;
    this.tone(135, 46, 0.22, 'sawtooth', 0.12);
    this.tone(110, 40, 0.26, 'sine', 0.18);
    this.noiseBurst(0.18, 420, 0.8, 0.16);
  }

  // Snappy twin-cannon fire for moving Char fort units
  playTankFire() {
    if (!this.canPlay('tankFire', 120)) return;
    this.tone(210, 72, 0.12, 'sawtooth', 0.085);
    this.tone(160, 58, 0.14, 'triangle', 0.1);
    this.noiseBurst(0.09, 780, 1.1, 0.09);
  }

  playExplosion() {
    if (!this.canPlay('boom', 130)) return;
    this.tone(92, 34, 0.25, 'sine', 0.16);
    this.noiseBurst(0.22, 680, 0.7, 0.14);
  }

  // Deep sharp blast when a hidden mine destroys a unit
  playMineExplosion() {
    if (!this.canPlay('mineBoom', 90)) return;
    this.tone(118, 28, 0.34, 'sawtooth', 0.16);
    this.tone(78, 24, 0.38, 'sine', 0.24);
    this.noiseBurst(0.28, 520, 0.65, 0.22);
    this.noiseBurst(0.12, 1800, 1.2, 0.12, 0.01);
  }

  // Satisfying chord when capturing a tower
  playCapture(byPlayer: boolean) {
    if (!this.canPlay(byPlayer ? 'capP' : 'capE', 140)) return;
    if (byPlayer) {
      this.tone(392, 392, 0.24, 'triangle', 0.17, 0);
      this.tone(493.88, 493.88, 0.28, 'triangle', 0.15, 0.045);
      this.tone(587.33, 587.33, 0.34, 'sine', 0.14, 0.09);
      this.tone(783.99, 783.99, 0.42, 'sine', 0.12, 0.14);
    } else {
      this.tone(246.94, 220, 0.26, 'triangle', 0.14, 0);
      this.tone(185, 164.81, 0.32, 'sine', 0.13, 0.07);
    }
  }

  // Golden rising chime for tower upgrade or permanent defense upgrade
  playUpgrade() {
    if (!this.canPlay('upgrade', 120)) return;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, i) => {
      this.tone(n, n * 1.01, 0.24, 'triangle', 0.14, i * 0.055);
      this.tone(n * 2, n * 2, 0.12, 'sine', 0.04, i * 0.055);
    });
  }

  // Rejected action soft dull click
  playDenied() {
    if (!this.canPlay('denied', 120)) return;
    this.tone(190, 145, 0.09, 'sine', 0.1);
  }

  // Metallic sparkle pickup when a unit collects gold or silver
  playLootPickup(isGold: boolean) {
    if (!this.canPlay('lootPick', 85)) return;
    const f = isGold ? 880 : 698.46;
    this.tone(f, f * 1.18, 0.09, 'sine', 0.09);
    this.tone(f * 1.5, f * 1.5, 0.08, 'triangle', 0.05, 0.03);
  }

  // Warm chime when gold or silver arrives back at the tower
  playLootDeposit(isGold: boolean) {
    if (!this.canPlay('lootDep', 95)) return;
    if (isGold) {
      this.tone(659.25, 659.25, 0.14, 'triangle', 0.13, 0);
      this.tone(880, 880, 0.18, 'triangle', 0.12, 0.05);
      this.tone(1318.5, 1318.5, 0.24, 'sine', 0.08, 0.1);
    } else {
      this.tone(587.33, 587.33, 0.12, 'triangle', 0.1, 0);
      this.tone(783.99, 783.99, 0.18, 'sine', 0.09, 0.05);
    }
  }

  // Tactile timber knock when a builder places a bridge section
  playBridgePlank() {
    if (!this.canPlay('bridgePlank', 85)) return;
    const f = 195 + Math.random() * 45;
    this.tone(f, f * 0.62, 0.085, 'triangle', 0.14);
    this.noiseBurst(0.055, 980, 1.8, 0.12);
  }

  // Bright wooden-bell chord when a bridge connects both banks
  playBridgeComplete() {
    if (!this.canPlay('bridgeDone', 140)) return;
    this.tone(392, 392, 0.18, 'triangle', 0.15, 0);
    this.tone(493.88, 493.88, 0.22, 'triangle', 0.14, 0.05);
    this.tone(587.33, 587.33, 0.28, 'sine', 0.14, 0.1);
    this.tone(783.99, 783.99, 0.36, 'sine', 0.11, 0.15);
  }

  // Level Victory fanfare
  playVictory() {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const seq = [
      { f: 523.25, d: 0.0, l: 0.18 },
      { f: 659.25, d: 0.1, l: 0.18 },
      { f: 783.99, d: 0.2, l: 0.22 },
      { f: 1046.5, d: 0.32, l: 0.55 },
    ];
    seq.forEach((s) => {
      this.tone(s.f, s.f, s.l, 'triangle', 0.17, s.d);
      this.tone(s.f * 0.5, s.f * 0.5, s.l, 'sine', 0.1, s.d);
    });
    this.tone(659.25, 659.25, 0.55, 'sine', 0.11, 0.32);
    this.tone(783.99, 783.99, 0.55, 'sine', 0.1, 0.32);
  }

  // Gentle Defeat cadence
  playDefeat() {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const seq = [
      { f: 349.23, d: 0.0, l: 0.26 },
      { f: 311.13, d: 0.18, l: 0.26 },
      { f: 277.18, d: 0.36, l: 0.32 },
      { f: 233.08, d: 0.56, l: 0.58 },
    ];
    seq.forEach((s) => {
      this.tone(s.f, s.f * 0.985, s.l, 'triangle', 0.15, s.d);
    });
  }
}

export const soundEngine = new SoundEngine();
