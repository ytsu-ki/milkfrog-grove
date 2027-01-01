import { AUDIO_VOLUMES } from './settings';
import type { AssetManifest } from './types';

export interface AudioAssetProvider {
  readonly manifest: AssetManifest;
  getAudioUrl(audioKey: string): string;
}

export interface PlayerAudio {
  playSword(): void;
  playDash?(): void;
  playDodge?(): void;
  playChargeReady?(): void;
  playSpinSlash?(): void;
  playBowDraw?(): void;
  playBowRelease?(): void;
  playPowerShot?(): void;
  playArrowEmpty?(): void;
  playArrowHit?(): void;
}

export interface MagicAudio {
  playFire(): void;
  playHeal(): void;
  playFrost?(): void;
  playThunder?(): void;
}

export interface EnemyAudio {
  playHit(): void;
  playDeath(): void;
  playEnemyAttack(soundKey: string): void;
  playBossRoar?(): void;
  playFrogRoar?(): void;
  playFrogLeap?(): void;
}

export interface SynthAudio {
  playDash(): void;
  playDodge(): void;
  playChargeReady(): void;
  playSpinSlash(): void;
  playCrit(): void;
  playParry(): void;
  playPickup(): void;
  playChest(): void;
  playShrine(): void;
  playFrost(): void;
  playThunder(): void;
  playUpgrade(): void;
  playBossRoar(): void;
  playFrogRoar(): void;
  playFrogLeap(): void;
  playVictory(): void;
  playBowDraw(): void;
  playBowRelease(): void;
  playPowerShot(): void;
  playArrowEmpty(): void;
  playArrowHit(): void;
}

const SFX_VOLUME_BY_KEY: Readonly<Record<string, number>> = {
  'sword.wav': AUDIO_VOLUMES.sword,
  'Fire.wav': AUDIO_VOLUMES.magic,
  'heal.wav': AUDIO_VOLUMES.magic,
  'hit.wav': AUDIO_VOLUMES.enemy,
  'death.wav': AUDIO_VOLUMES.enemy,
  'attack/claw.wav': AUDIO_VOLUMES.enemy,
  'attack/fireball.wav': AUDIO_VOLUMES.enemy,
  'attack/slash.wav': AUDIO_VOLUMES.enemy,
};

function safePlay(element: HTMLAudioElement): Promise<boolean> {
  try {
    const result = element.play();
    if (result && typeof result.then === 'function') {
      return result.then(
        () => true,
        () => false,
      );
    }
    return Promise.resolve(true);
  } catch {
    return Promise.resolve(false);
  }
}

export class AudioManager
  implements PlayerAudio, MagicAudio, EnemyAudio, SynthAudio
{
  private readonly assets: AudioAssetProvider;
  private readonly sfxTemplates = new Map<string, HTMLAudioElement>();
  private readonly activeClones = new Set<HTMLAudioElement>();
  private bgm: HTMLAudioElement | null = null;
  private audioCtx: AudioContext | null = null;
  private muted = false;
  private bgmUnlocked = false;
  private userInteracted = false;
  private unlockTarget: Window | null = null;

  private readonly onFirstInteraction = (): void => {
    this.unlock();
  };

  constructor(assets: AudioAssetProvider) {
    this.assets = assets;

    if (typeof Audio === 'undefined') {
      return;
    }

    // Prefer main.mp3 (Safari/Chrome/Firefox compatible) and fall back to main.ogg.
    const bgmKey = this.selectBgmKey();
    if (bgmKey) {
      const bgm = new Audio(this.assets.getAudioUrl(bgmKey));
      bgm.loop = true;
      bgm.preload = 'auto';
      bgm.volume = AUDIO_VOLUMES.bgm;
      bgm.muted = this.muted;
      this.bgm = bgm;
    }

    for (const [key, volume] of Object.entries(SFX_VOLUME_BY_KEY)) {
      if (!this.assets.manifest.audio[key]) {
        continue;
      }
      const audio = new Audio(this.assets.getAudioUrl(key));
      audio.preload = 'auto';
      audio.volume = volume;
      audio.muted = this.muted;
      this.sfxTemplates.set(key, audio);
    }
  }

  private selectBgmKey(): string | null {
    const audioMap = this.assets.manifest.audio;
    if (typeof Audio !== 'undefined' && audioMap['main.mp3']) {
      const probe = new Audio();
      if (probe.canPlayType('audio/mpeg') !== '') {
        return 'main.mp3';
      }
    }
    if (audioMap['main.ogg']) {
      return 'main.ogg';
    }
    if (audioMap['main.mp3']) {
      return 'main.mp3';
    }
    return null;
  }

  private getSynthContext(): AudioContext | null {
    if (this.muted || !this.userInteracted || typeof window === 'undefined') {
      return null;
    }

    try {
      if (!this.audioCtx) {
        const Ctor =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext;
        if (!Ctor) {
          return null;
        }
        this.audioCtx = new Ctor();
      }

      if (this.audioCtx.state === 'suspended') {
        void this.audioCtx.resume().catch(() => {});
      }
      return this.audioCtx;
    } catch {
      return null;
    }
  }

  private scheduleTone(
    ctx: AudioContext,
    type: OscillatorType,
    startFreq: number,
    endFreq: number,
    delaySec: number,
    durationSec: number,
    peakGain: number,
  ): void {
    const now = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, startFreq), now);
    if (endFreq !== startFreq) {
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(20, endFreq),
        now + durationSec,
      );
    }

    const scaledGain = Math.max(0.0001, peakGain * AUDIO_VOLUMES.synth);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(scaledGain, now + Math.min(0.012, durationSec * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  }

  private scheduleNoise(
    ctx: AudioContext,
    delaySec: number,
    durationSec: number,
    peakGain: number,
    filterFreq: number,
    filterType: BiquadFilterType = 'bandpass',
  ): void {
    const sampleCount = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const now = ctx.currentTime + delaySec;
    const source = ctx.createBufferSource();
    source.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(filterFreq, now);

    const gain = ctx.createGain();
    const scaledGain = Math.max(0.0001, peakGain * AUDIO_VOLUMES.synth);
    gain.gain.setValueAtTime(scaledGain, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    source.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    source.start(now);
    source.stop(now + durationSec + 0.02);
  }

  private runSynth(fn: (ctx: AudioContext) => void): void {
    const ctx = this.getSynthContext();
    if (!ctx) {
      return;
    }
    try {
      fn(ctx);
    } catch {
      // Never surface Web Audio errors into runtime console.
    }
  }

  public attachUnlockListeners(target: Window = window): void {
    this.detachUnlockListeners();
    this.unlockTarget = target;
    target.addEventListener('keydown', this.onFirstInteraction);
    target.addEventListener('pointerdown', this.onFirstInteraction);
    target.addEventListener('touchstart', this.onFirstInteraction, {
      passive: true,
    });
    target.addEventListener('touchend', this.onFirstInteraction, {
      passive: true,
    });
  }

  public detachUnlockListeners(): void {
    if (!this.unlockTarget) {
      return;
    }
    this.unlockTarget.removeEventListener('keydown', this.onFirstInteraction);
    this.unlockTarget.removeEventListener('pointerdown', this.onFirstInteraction);
    this.unlockTarget.removeEventListener('touchstart', this.onFirstInteraction);
    this.unlockTarget.removeEventListener('touchend', this.onFirstInteraction);
    this.unlockTarget = null;
  }

  public unlock(): void {
    this.userInteracted = true;

    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      void this.audioCtx.resume().catch(() => {});
    }

    if (this.bgmUnlocked || !this.bgm) {
      return;
    }

    if (this.muted) {
      this.bgmUnlocked = true;
      this.detachUnlockListeners();
      return;
    }

    this.bgm.muted = false;
    this.bgm.volume = AUDIO_VOLUMES.bgm;
    void safePlay(this.bgm).then((started) => {
      if (started) {
        this.bgmUnlocked = true;
        this.detachUnlockListeners();
      }
    });
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;

    if (this.bgm) {
      this.bgm.muted = muted;
      if (muted) {
        this.bgm.pause();
      } else if (this.bgmUnlocked && this.bgm.paused) {
        void safePlay(this.bgm);
      } else if (!this.bgmUnlocked) {
        this.unlock();
      }
    }

    for (const template of this.sfxTemplates.values()) {
      template.muted = muted;
      if (muted) {
        template.pause();
      }
    }

    for (const clone of this.activeClones) {
      clone.muted = muted;
      if (muted) {
        clone.pause();
      }
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  private playSfx(audioKey: string, volume: number): void {
    if (this.muted || typeof Audio === 'undefined') {
      return;
    }

    let template = this.sfxTemplates.get(audioKey);
    if (!template) {
      if (!this.assets.manifest.audio[audioKey]) {
        return;
      }
      template = new Audio(this.assets.getAudioUrl(audioKey));
      template.preload = 'auto';
      template.volume = volume;
      this.sfxTemplates.set(audioKey, template);
    }

    if (template.paused || template.ended) {
      template.currentTime = 0;
      template.volume = volume;
      template.muted = false;
      void safePlay(template);
      return;
    }

    // Clone only when the template is currently playing so rapid overlapping SFX work cleanly.
    const clone = template.cloneNode(true) as HTMLAudioElement;
    clone.volume = volume;
    clone.muted = false;
    this.activeClones.add(clone);
    const cleanup = (): void => {
      this.activeClones.delete(clone);
    };
    clone.addEventListener('ended', cleanup, { once: true });
    clone.addEventListener('error', cleanup, { once: true });
    void safePlay(clone).then((started) => {
      if (!started) {
        cleanup();
      }
    });
  }

  // Manifest-backed classic SFX
  public playSword(): void {
    this.playSfx('sword.wav', AUDIO_VOLUMES.sword);
  }

  public playFire(): void {
    this.playSfx('Fire.wav', AUDIO_VOLUMES.magic);
  }

  public playHeal(): void {
    this.playSfx('heal.wav', AUDIO_VOLUMES.magic);
  }

  public playHit(): void {
    this.playSfx('hit.wav', AUDIO_VOLUMES.enemy);
  }

  public playDeath(): void {
    this.playSfx('death.wav', AUDIO_VOLUMES.enemy);
  }

  public playEnemyAttack(soundKey: string): void {
    this.playSfx(soundKey, AUDIO_VOLUMES.enemy);
  }

  // Procedural retro 8-bit Web Audio synth SFX
  public playDash(): void {
    this.runSynth((ctx) => {
      this.scheduleTone(ctx, 'triangle', 540, 170, 0, 0.095, 0.7);
      this.scheduleNoise(ctx, 0, 0.085, 0.45, 1600, 'highpass');
    });
  }

  public playDodge(): void {
    this.runSynth((ctx) => {
      this.scheduleTone(ctx, 'square', 659, 659, 0, 0.06, 0.55);
      this.scheduleTone(ctx, 'square', 988, 1318, 0.045, 0.11, 0.65);
    });
  }

  public playChargeReady(): void {
    this.runSynth((ctx) => {
      this.scheduleTone(ctx, 'triangle', 587, 880, 0, 0.09, 0.65);
      this.scheduleTone(ctx, 'square', 1175, 1175, 0.06, 0.08, 0.45);
    });
  }

  public playSpinSlash(): void {
    this.runSynth((ctx) => {
      this.scheduleTone(ctx, 'sawtooth', 360, 740, 0, 0.08, 0.6);
      this.scheduleTone(ctx, 'sawtooth', 740, 210, 0.07, 0.13, 0.65);
      this.scheduleNoise(ctx, 0.02, 0.14, 0.55, 1200, 'bandpass');
    });
  }

  public playCrit(): void {
    this.runSynth((ctx) => {
      this.scheduleTone(ctx, 'square', 1046, 440, 0, 0.1, 0.75);
      this.scheduleTone(ctx, 'triangle', 160, 58, 0, 0.12, 0.9);
    });
  }

  public playParry(): void {
    this.runSynth((ctx) => {
      this.scheduleTone(ctx, 'square', 1244, 1760, 0, 0.08, 0.75);
      this.scheduleTone(ctx, 'triangle', 880, 1320, 0.02, 0.15, 0.7);
      this.scheduleNoise(ctx, 0, 0.06, 0.4, 2800, 'highpass');
    });
  }

  public playPickup(): void {
    this.runSynth((ctx) => {
      this.scheduleTone(ctx, 'square', 784, 784, 0, 0.055, 0.5);
      this.scheduleTone(ctx, 'square', 1175, 1175, 0.05, 0.08, 0.55);
    });
  }

  public playChest(): void {
    this.runSynth((ctx) => {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, idx) => {
        this.scheduleTone(ctx, 'square', freq, freq, idx * 0.075, 0.13, 0.6);
      });
    });
  }

  public playShrine(): void {
    this.runSynth((ctx) => {
      const chord = [329.63, 493.88, 659.25, 987.77];
      chord.forEach((freq, idx) => {
        this.scheduleTone(ctx, 'triangle', freq, freq * 1.03, idx * 0.045, 0.34, 0.55);
      });
    });
  }

  public playFrost(): void {
    this.runSynth((ctx) => {
      this.scheduleTone(ctx, 'sine', 1568, 1318, 0, 0.1, 0.55);
      this.scheduleTone(ctx, 'triangle', 2093, 1046, 0.05, 0.16, 0.55);
      this.scheduleNoise(ctx, 0, 0.2, 0.5, 3200, 'highpass');
    });
  }

  public playThunder(): void {
    this.runSynth((ctx) => {
      this.scheduleTone(ctx, 'sawtooth', 1480, 140, 0, 0.18, 0.7);
      this.scheduleTone(ctx, 'square', 920, 90, 0.04, 0.18, 0.55);
      this.scheduleNoise(ctx, 0, 0.22, 0.75, 900, 'bandpass');
    });
  }

  public playUpgrade(): void {
    this.runSynth((ctx) => {
      const notes = [440, 554.37, 659.25, 880];
      notes.forEach((freq, idx) => {
        this.scheduleTone(ctx, 'square', freq, freq, idx * 0.055, 0.1, 0.55);
      });
    });
  }

  public playBossRoar(): void {
    this.runSynth((ctx) => {
      this.scheduleTone(ctx, 'sawtooth', 145, 58, 0, 0.48, 0.85);
      this.scheduleTone(ctx, 'square', 98, 44, 0.05, 0.45, 0.65);
      this.scheduleNoise(ctx, 0, 0.5, 0.75, 240, 'lowpass');
    });
  }

  public playFrogRoar(): void {
    this.runSynth((ctx) => {
      // Resonant comical-epic double croak-roar ("CROAAAK — GERO-ROOOAR!")
      // Croak 1: nasal upward frog swell into low throat ribbit
      this.scheduleTone(ctx, 'sawtooth', 112, 215, 0, 0.11, 0.72);
      this.scheduleTone(ctx, 'sawtooth', 215, 82, 0.1, 0.13, 0.78);
      this.scheduleTone(ctx, 'triangle', 92, 64, 0.02, 0.2, 0.65);
      // Croak 2: towering booming Final Boss croak-roar
      this.scheduleTone(ctx, 'sawtooth', 98, 240, 0.25, 0.14, 0.86);
      this.scheduleTone(ctx, 'sawtooth', 240, 56, 0.37, 0.32, 0.9);
      this.scheduleTone(ctx, 'square', 78, 42, 0.28, 0.4, 0.62);
      this.scheduleNoise(ctx, 0.24, 0.42, 0.68, 360, 'bandpass');
    });
  }

  public playFrogLeap(): void {
    this.runSynth((ctx) => {
      // Springy elastic frog boing + upward sky-whoosh
      this.scheduleTone(ctx, 'triangle', 145, 560, 0, 0.16, 0.82);
      this.scheduleTone(ctx, 'sine', 220, 680, 0.04, 0.15, 0.55);
      this.scheduleTone(ctx, 'triangle', 560, 320, 0.15, 0.11, 0.48);
      this.scheduleNoise(ctx, 0.02, 0.2, 0.45, 1400, 'bandpass');
    });
  }

  public playVictory(): void {
    this.runSynth((ctx) => {
      const fanfare: ReadonlyArray<[number, number, number]> = [
        [523.25, 0, 0.11],
        [659.25, 0.1, 0.11],
        [783.99, 0.2, 0.11],
        [1046.5, 0.3, 0.16],
        [1318.5, 0.44, 0.28],
      ];
      for (const [freq, delay, dur] of fanfare) {
        this.scheduleTone(ctx, 'square', freq, freq, delay, dur, 0.6);
        this.scheduleTone(ctx, 'triangle', freq * 0.5, freq * 0.5, delay, dur, 0.45);
      }
    });
  }

  public playBowDraw(): void {
    this.runSynth((ctx) => {
      this.scheduleTone(ctx, 'triangle', 190, 320, 0, 0.11, 0.45);
      this.scheduleNoise(ctx, 0.01, 0.09, 0.22, 1100, 'bandpass');
    });
  }

  public playBowRelease(): void {
    this.runSynth((ctx) => {
      this.scheduleTone(ctx, 'triangle', 430, 185, 0, 0.11, 0.65);
      this.scheduleNoise(ctx, 0, 0.075, 0.42, 2400, 'highpass');
    });
  }

  public playPowerShot(): void {
    this.runSynth((ctx) => {
      this.scheduleTone(ctx, 'sawtooth', 540, 220, 0, 0.16, 0.72);
      this.scheduleTone(ctx, 'square', 1046, 1568, 0.02, 0.16, 0.55);
      this.scheduleNoise(ctx, 0, 0.12, 0.55, 2200, 'bandpass');
    });
  }

  public playArrowEmpty(): void {
    this.runSynth((ctx) => {
      this.scheduleTone(ctx, 'square', 180, 105, 0, 0.055, 0.45);
    });
  }

  public playArrowHit(): void {
    this.runSynth((ctx) => {
      this.scheduleTone(ctx, 'triangle', 640, 210, 0, 0.08, 0.68);
      this.scheduleNoise(ctx, 0, 0.055, 0.4, 1500, 'bandpass');
    });
  }

  public destroy(): void {
    this.detachUnlockListeners();
    if (this.bgm) {
      this.bgm.pause();
    }
    for (const template of this.sfxTemplates.values()) {
      template.pause();
    }
    for (const clone of this.activeClones) {
      clone.pause();
    }
    this.activeClones.clear();
    if (this.audioCtx) {
      void this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
  }
}
