import type { SoundKind, EventBus } from '../core/contracts';
type Voice = [OscillatorType | 'noise', number, number, number, number, number?];
// Source, start and end Hz, amplitude, decay, optional delay in seconds.
const sounds: Record<SoundKind, Voice[]> = {
  step_grass: [['noise', 2200, 400, 0.12, 0.095]],
  step_stone: [
    ['noise', 780, 210, 0.2, 0.085],
    ['triangle', 142, 70, 0.1, 0.06]
  ],
  step_wood: [
    ['triangle', 245, 110, 0.14, 0.11],
    ['noise', 440, 210, 0.12, 0.09]
  ],
  step_sand: [['noise', 3500, 580, 0.11, 0.16]],
  step_nether: [['noise', 460, 98, 0.27, 0.18]],
  break: [
    ['noise', 1100, 110, 0.35, 0.26],
    ['noise', 2300, 450, 0.13, 0.14, 0.06]
  ],
  place: [
    ['triangle', 171, 68, 0.27, 0.15],
    ['noise', 630, 330, 0.17, 0.09]
  ],
  pickup: [['sine', 625, 1270, 0.18, 0.12]],
  craft: [
    ['triangle', 512, 866, 0.16, 0.16],
    ['sine', 1198, 1200, 0.12, 0.22, 0.09]
  ],
  sword_swing: [['noise', 3700, 270, 0.25, 0.24]],
  hit: [
    ['noise', 1350, 160, 0.4, 0.15],
    ['square', 134, 49, 0.075, 0.12]
  ],
  hurt: [['sawtooth', 236, 80, 0.12, 0.23]],
  bow: [
    ['triangle', 631, 98, 0.14, 0.21],
    ['noise', 3600, 1500, 0.09, 0.21]
  ],
  rocket: [
    ['noise', 840, 4000, 0.26, 0.55],
    ['sine', 381, 1500, 0.09, 0.42]
  ],
  elytra: [['noise', 1250, 190, 0.24, 0.58]],
  portal: [
    ['sine', 98, 320, 0.17, 0.8],
    ['sine', 105, 280, 0.12, 0.92]
  ],
  door: [
    ['triangle', 320, 135, 0.14, 0.28],
    ['noise', 450, 180, 0.28, 0.14, 0.18]
  ],
  chest: [
    ['sawtooth', 138, 296, 0.06, 0.31],
    ['noise', 645, 180, 0.15, 0.22]
  ],
  bell: [
    ['sine', 885, 885, 0.16, 1.4],
    ['sine', 2261, 2259, 0.064, 0.95]
  ],
  sleep: [['sine', 311, 156, 0.14, 1.2]],
  eat: [
    ['noise', 1360, 350, 0.22, 0.16],
    ['noise', 2100, 680, 0.19, 0.15, 0.12]
  ],
  shear: [['noise', 4300, 2000, 0.16, 0.13]],
  piglin_snort: [
    ['sawtooth', 145, 85, 0.06, 0.34],
    ['noise', 350, 780, 0.26, 0.24]
  ],
  piglin_angry: [
    ['sawtooth', 234, 89, 0.1, 0.56],
    ['noise', 655, 231, 0.21, 0.4]
  ],
  piglin_barter: [
    ['triangle', 740, 988, 0.19, 0.26],
    ['sine', 1534, 1533, 0.12, 0.35, 0.08]
  ],
  magma_jump: [['sine', 96, 352, 0.23, 0.21]],
  enderman_teleport: [
    ['sawtooth', 760, 80, 0.055, 0.37],
    ['noise', 230, 1400, 0.18, 0.43]
  ],
  dragon_roar: [
    ['sawtooth', 118, 37, 0.14, 1.4],
    ['noise', 710, 70, 0.48, 1.5]
  ],
  creeper_hiss: [['noise', 3100, 6400, 0.26, 1.5]],
  explosion: [
    ['noise', 1040, 46, 0.55, 1.08],
    ['sine', 158, 28, 0.35, 0.77]
  ],
  level_up: [
    ['sine', 540, 1080, 0.18, 0.36],
    ['triangle', 1620, 1620, 0.11, 0.47, 0.2]
  ],
  redstone: [['square', 402, 212, 0.055, 0.093]],
  note: []
};
export class SoundEngine {
  private context?: AudioContext;
  private master?: GainNode;
  private muted = false;
  private level = 0.6;
  private off?: () => void;
  constructor(bus?: EventBus) {
    this.off = bus?.on('sound:play', (e) => this.play(e.kind, e.pitch, e.noteIndex));
  }
  unlock() {
    if (typeof AudioContext === 'undefined') return;
    if (!this.context) {
      const ctx = (this.context = new AudioContext());
      this.master = ctx.createGain();
      this.master.gain.value = this.muted ? 0 : this.level;
      this.master.connect(ctx.createDynamicsCompressor()).connect(ctx.destination);
    }
    if (this.context.state === 'suspended') void this.context.resume().catch(() => {});
  }
  setMuted(muted: boolean) {
    this.muted = muted;
    this.setVolume(this.level);
  }
  setVolume(v: number) {
    this.level = Math.max(0, Math.min(1, v));
    if (this.master && this.context)
      this.master.gain.setTargetAtTime(this.muted ? 0 : this.level, this.context.currentTime, 0.015);
  }
  private voice([kind, start, end, amp, length, delay = 0]: Voice, pitch: number) {
    const ctx = this.context;
    if (!ctx || !this.master) return;
    const t = ctx.currentTime + delay,
      env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(amp, t + 0.006);
    env.gain.exponentialRampToValueAtTime(0.0001, t + length);
    env.connect(this.master);
    let source: AudioScheduledSourceNode, param: AudioParam;
    if (kind === 'noise') {
      const node = ctx.createBufferSource(),
        filter = ctx.createBiquadFilter();
      node.buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * length), ctx.sampleRate);
      const data = node.buffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      filter.type = 'lowpass';
      node.connect(filter).connect(env);
      source = node;
      param = filter.frequency;
    } else {
      const osc = ctx.createOscillator();
      osc.type = kind;
      osc.connect(env);
      source = osc;
      param = osc.frequency;
    }
    param.setValueAtTime(start * pitch, t);
    param.exponentialRampToValueAtTime(end * pitch, t + length);
    source.start(t);
    source.stop(t + length + 0.01);
    source.onended = () => {
      env.disconnect();
      source.disconnect();
    };
  }
  play(kind: SoundKind, pitch = 1, noteIndex = 0) {
    if (this.muted || !this.level) return;
    this.unlock();
    if (!this.context) return;
    pitch = Math.max(0.1, Math.min(4, pitch));
    if (kind === 'note') {
      const f = [261.63, 293.66, 329.63, 349.23, 392, 440, 493.88, 523.25][
        Math.max(0, Math.min(7, Math.floor(noteIndex)))
      ];
      for (const h of [1, 2, 3, 5])
        this.voice(['sine', f * h * 1.003, f * h, 0.23 / h, 1.4 / Math.sqrt(h)], pitch);
    } else for (const voice of sounds[kind]) this.voice(voice, pitch);
  }
  playNote(index: number) {
    this.play('note', 1, index);
  }
  dispose() {
    this.off?.();
    void this.context?.close();
    this.context = undefined;
    this.master = undefined;
  }
}
