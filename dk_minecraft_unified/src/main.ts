import './ui/styles.css';
import * as THREE from 'three';
import { GameApp, GameContent, presetDefaults, type StartOptions } from './game/gameApp';
import { SceneManager } from './engine/sceneManager';
import { SoundEngine } from './audio/soundEngine';
import { WorldStorage } from './persistence/worldStorage';
import type { WorldSaveSnapshot, GameMode, Difficulty, CameraMode, WeatherKind } from './core/contracts';
import { Hud, showTitle, type NoticeTone } from './ui/hud';
import { Modals } from './ui/modals';
import { Controls } from './ui/controls';
import { explorer, type Modal } from './ui/common';

const el = (id: string) => document.getElementById(id)!;
const initial: StartOptions = {
  name: 'DK의 모험',
  seed: 2027,
  mode: 'survival',
  dimension: 'overworld',
  difficulty: 'easy'
};
class Client {
  readonly content = new GameContent();
  readonly storage = new WorldStorage();
  readonly canvas = el('game-canvas') as HTMLCanvasElement;
  readonly view = new SceneManager(this.canvas, this.content.atlas);
  readonly audio = new SoundEngine();
  readonly hud = new Hud(el('hud'));
  readonly modals = new Modals(el('modal'), this);
  game = new GameApp(this.content, initial, this.storage, undefined, this.view, true);
  readonly controls = new Controls(this, this.canvas);
  playing = false;
  touch = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
  volume = 0.45;
  fps = 0;
  private last = 0;
  private stamp = 0;
  private frames = 0;
  private hudTime = 0;
  get guideOpen() {
    return this.modals.current?.modal === 'guide';
  }
  get paused() {
    return !!this.modals.current;
  }
  constructor() {
    const resize = () => {
      this.view.resize(innerWidth, innerHeight, Math.min(devicePixelRatio, this.touch ? 1.15 : 1.5));
    };
    window.addEventListener('resize', resize);
    resize();
    this.view.renderer!.shadowMap.enabled = !this.touch;
    this.view.scene.add(new THREE.AmbientLight(0xfff5e6, 0.56));
    document.body.classList.toggle('touch', this.touch);
    this.setVolume(this.volume);
    window.addEventListener('pagehide', () => void this.game.save(true));
    document.addEventListener('visibilitychange', () => {
      this.last = 0;
      if (document.hidden && this.playing) {
        if (!this.paused) this.open({ modal: 'settings' });
        void this.game.save(true);
      }
    });
    void this.loadTitle();
    requestAnimationFrame(this.frame);
  }
  private async loadTitle(savedTab = false) {
    await this.storage.recoverPending();
    const worlds = await this.storage.listWorlds();
    if (this.playing) return;
    showTitle(
      el('title'),
      this.content,
      worlds,
      (o, s) => this.start(o, s),
      async (ids) => {
        await this.storage.deleteWorlds(ids);
        await this.loadTitle(true);
      },
      savedTab
    );
  }
  async title() {
    await this.game.save();
    this.playing = false;
    this.close();
    this.game.dispose();
    this.game = new GameApp(this.content, initial, this.storage, undefined, this.view, true);
    this.hud.root.hidden = true;
    this.hud.clearNotices();
    await this.loadTitle();
  }
  start(o: StartOptions, save?: WorldSaveSnapshot) {
    if (this.playing) return;
    this.audio.unlock();
    this.game.dispose();
    // Landing already unlocks achievements. Hold those notices until the control tip has been read.
    const held: (() => void)[] = [];
    let landed = false;
    const notice = (text: string, tone?: NoticeTone) => {
      const show = () => this.hud.notify(text, tone);
      if (landed) show();
      else held.push(show);
    };
    const g = (this.game = new GameApp(this.content, o, this.storage, save, this.view, false, (bus) => {
      bus.on('sound:play', (e) => this.audio.play(e.kind, e.pitch, e.noteIndex));
      bus.on('ui:open_modal', (m) => this.open(m));
      bus.on('toast:show', (e) => notice(e.text, e.tone === 'success' || e.tone === 'epic' ? e.tone : 'info'));
      bus.on('badge:unlocked', (e) => notice(e.title, 'badge'));
    }));
    landed = true;
    if (!save && innerWidth < 600) g.player.cameraMode = 'first_person';
    this.playing = true;
    el('title').hidden = true;
    el('title').replaceChildren();
    this.hud.root.hidden = false;
    this.hud.notify(
      this.touch
        ? '왼쪽 스틱으로 이동 · 오른쪽을 밀어 시점 회전'
        : '화면 클릭으로 시점 조작 · Tab으로 마우스 해제'
    );
    if (held.length)
      setTimeout(() => {
        if (this.game === g && this.playing) held.forEach((show) => show());
      }, 2500);
    this.last = 0;
    this.hudTime = 0;
    void g.save();
  }
  open(m: Modal) {
    if (!this.playing) return;
    this.controls.reset();
    this.hud.clearNotices();
    this.modals.open(m);
    this.hud.root.hidden = true;
    if (document.pointerLockElement) document.exitPointerLock();
    void this.game.save();
  }
  close() {
    this.modals.close();
    this.game.resetCamera();
    this.hud.root.hidden = !this.playing;
    this.controls.reset();
    this.last = 0;
    this.hudTime = 0;
  }
  toggleTouch() {
    this.touch = !this.touch;
    document.body.classList.toggle('touch', this.touch);
  }
  setVolume(v: number) {
    this.volume = v;
    this.audio.setVolume(v);
  }
  private frame = (now: number) => {
    const elapsed = this.last ? Math.max(0, (now - this.last) * 0.001) : 1 / 60;
    const dt = Math.min(0.05, elapsed);
    this.last = now;
    if (!document.hidden) {
      if (!this.fps) this.fps = Math.round(1 / Math.max(dt, 0.001));
      this.frames++;
      if (now - this.stamp >= 1000) {
        this.fps = Math.round((1000 * this.frames) / (now - this.stamp));
        this.stamp = now;
        this.frames = 0;
      }
      let tickAim: ReturnType<GameApp['tick']>;
      if (this.playing) {
        if (!this.paused) {
          const { input, attack, attackTap } = this.controls.sample();
          tickAim = this.game.tick(elapsed, input, attack, attackTap);
          this.hud.updateMining(this.game.progress);
          if (now > this.hudTime) {
            this.hud.update(this.game, this.fps);
            this.hudTime = now + 75;
          }
        } else if (this.modals.current?.modal === 'furnace') {
          this.game.farm.smelting.update(dt);
          this.modals.refresh();
        }
        this.game.autoSave();
      }
      if (!this.paused || this.game.busy) {
        const aim = this.game.render(dt, tickAim);
        if (this.playing && !this.paused) this.hud.updateAim(this.game, this.touch, aim);
      }
    }
    requestAnimationFrame(this.frame);
  };
  debug() {
    const g = () => this.game;
    const mobs = () =>
      g()
        .mobs.listInDimension(g().player.dimension)
        .map(({ id, type, x, y, z, hp, aiState, mesh }) => ({
          id,
          type,
          x,
          y,
          z,
          hp,
          aiState,
          visible: mesh?.visible
        }));
    return {
      aim: () => {
        const { hit, mob } = g().aim();
        return {
          hit,
          hitBlock: hit.hit ? hit.blockId : null,
          mob: mob?.type ?? null,
          mobType: mob?.type ?? null,
          mobId: mob?.id ?? null,
          mobHp: mob?.hp ?? null,
          progress: g().progress
        };
      },
      get progress() {
        return g().progress;
      },
      state: () => ({
        playing: this.playing,
        modelVisible: g().model.root.visible,
        cameraDist: this.view.camera.position.distanceTo(g().controller.getEyePosition()),
        modal: this.modals.current?.modal,
        player: structuredClone(g().player),
        biome: g().biome.id,
        dimension: g().world.dimension,
        boss: g().boss && { ...g().boss },
        held: g().held,
        progress: g().progress,
        preset: g().player.playPreset,
        weather: g().effectiveWeather,
        achievements: g().achievements.getSummary().unlocked,
        slotId: g().slotId,
        hotbar: structuredClone(g().inv.hotbar),
        bag: structuredClone(g().inv.bag),
        chunks: g().world.chunks.size,
        stars: g().mobs.starSeedsCollected.size,
        rings: g().rings.size,
        fps: this.fps,
        touch: this.touch
      }),
      start: (options: Partial<StartOptions> = {}) => this.start({ ...initial, ...presetDefaults[options.preset ?? 'survival'], ...options }),
      biomes: () =>
        explorer(this.content).flatMap((d) =>
          d.biomes.map(({ id, name, dimension }) => ({ id, name, dimension }))
        ),
      warp: (id: string) => g().warp(id),
      travel: (dim: string) => g().travel(dim),
      mobs,
      equip: (preset: 'gold' | 'full') => g().preset(preset === 'gold'),
      mode: (mode: GameMode) => (g().player.gameMode = mode),
      difficulty: (d: Difficulty) => (g().player.difficulty = d),
      achievements: () => g().achievements.getSummary(),
      weather: () => g().effectiveWeather,
      setWeather: (w: WeatherKind) => {
        g().weather.setWeather(w);
        return g().effectiveWeather;
      },
      builder: () => g().builder,
      camera: (m: CameraMode) => (g().player.cameraMode = m),
      openModal: (modal: Modal['modal'], key?: string) => this.open({ modal, key }),
      closeModal: () => this.close(),
      save: () => g().save(),
      ready: async (quiet = false) => {
        const frame = () => new Promise(requestAnimationFrame);
        await frame();
        const end = performance.now() + 30000;
        while ((g().busy || (quiet && el('messages').childElementCount > 0)) && performance.now() < end)
          await frame();
        if (g().busy) throw new Error('청크 로드 시간 초과');
        for (let i = 0; i < 12; i++) await frame();
        return true;
      }
    };
  }
}
declare global {
  interface Window {
    __DK_MC__: ReturnType<Client['debug']>;
  }
}
try {
  window.__DK_MC__ = new Client().debug();
} catch (error) {
  el('title').textContent = '3D 화면을 열 수 없다. WebGL 2를 지원하는 브라우저에서 다시 실행한다.';
  console.error(error);
}
