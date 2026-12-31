import type { GameApp } from '../game/gameApp';
import type { Modal } from './common';
import type { Hud } from './hud';
type Host = {
  game: GameApp;
  hud: Hud;
  touch: boolean;
  playing: boolean;
  paused: boolean;
  open: (m: Modal) => void;
  close: () => void;
};
export class Controls {
  private keys = new Set<string>();
  private axis = { x: 0, y: 0 };
  private drag?: { id: number; x: number; y: number };
  private stick?: number;
  private rocketAt = 0;
  private tap = false;
  private attackTap = false;
  private attacking = false;
  private free = false;
  constructor(
    private host: Host,
    canvas: HTMLCanvasElement
  ) {
    const active = () => host.playing && !host.paused;
    const game = () => host.game;
    const command = (key: string) => {
      if (!host.playing) return;
      if (key === 'Esc' || key === 'Escape') {
        if (host.paused) host.close();
        else host.open({ modal: 'settings' });
        return;
      }
      if (host.paused) {
        if ((key === 'E' || key === 'B') && !document.querySelector('input:focus')) host.close();
        return;
      }
      switch (key) {
        case 'E':
          host.open({ modal: 'inventory' });
          break;
        case 'B':
          host.open({ modal: 'biomes' });
          break;
        case 'V':
          game().controller.cycleCamera();
          break;
        case 'F3':
          host.hud.debug = !host.hud.debug;
          break;
        case 'Q':
          game().drop();
          break;
        case 'F':
          game().rocket();
          break;
        case 'Tab':
          this.free = true;
          document.exitPointerLock?.();
          break;
        case 'Space':
          this.tap = true;
          break;
        default:
          if (/^[1-9]$/.test(key)) game().inv.selectSlot(+key - 1);
      }
    };
    window.addEventListener('keydown', (e) => {
      if (!host.playing || e.metaKey || e.altKey) return;
      if (
        e.code !== 'Escape' &&
        (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement)
      )
        return;
      if (['Space', 'F3', 'Tab', 'Escape'].includes(e.code) && (!host.paused || e.code !== 'Tab'))
        e.preventDefault();
      if (e.repeat) return;
      if (active()) this.keys.add(e.code);
      command(e.code.replace(/^(Key|Digit)/, ''));
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.reset());
    document.addEventListener('pointerlockchange', () => {
      if (document.pointerLockElement) {
        this.free = false;
        if (!active()) document.exitPointerLock();
        return;
      }
      if (active() && !this.free) host.open({ modal: 'settings' });
      this.free = false;
    });
    document.addEventListener('mousemove', (e) => {
      if (active() && document.pointerLockElement === canvas)
        game().controller.look(-e.movementX * 0.0023, -e.movementY * 0.0023);
    });
    canvas.oncontextmenu = (e) => e.preventDefault();
    canvas.onwheel = (e) => {
      if (!active()) return;
      e.preventDefault();
      const inv = game().inv;
      inv.selectSlot((inv.selectedSlot + Math.sign(e.deltaY) + 9) % 9);
    };
    canvas.onpointerdown = (e) => {
      if (!active()) return;
      if (e.pointerType === 'touch' || (host.touch && navigator.maxTouchPoints === 0)) {
        this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
        canvas.setPointerCapture(e.pointerId);
        return;
      }
      if (!document.pointerLockElement && e.button === 0) {
        const lock = canvas.requestPointerLock?.();
        lock?.catch(() => {});
      }
      if (e.button === 0) this.attacking = this.attackTap = true;
      if (e.button === 2) game().use();
    };
    const hud = host.hud.root;
    hud.onclick = (e) => {
      const b = (e.target as Element).closest('button');
      if (!b || !active()) return;
      if (b.dataset.key) command(b.dataset.key);
      if (b.dataset.act) game().inv.selectSlot(+b.dataset.act.slice(4));
      b.blur();
    };
    const stick = hud.querySelector<HTMLElement>('#stick')!;
    const move = (e: PointerEvent) => {
      if (!active()) return;
      if (e.pointerId === this.drag?.id) {
        game().controller.look((this.drag.x - e.clientX) * 0.005, (this.drag.y - e.clientY) * 0.005);
        this.drag.x = e.clientX;
        this.drag.y = e.clientY;
      }
      if (e.pointerId !== this.stick) return;
      const r = stick.getBoundingClientRect(),
        x = e.clientX - r.left - r.width / 2,
        y = e.clientY - r.top - r.height / 2;
      const factor = Math.max(r.width * 0.32, Math.hypot(x, y));
      this.axis = { x: x / factor, y: y / factor };
      stick.style.setProperty('--dx', this.axis.x * 32 + 'px');
      stick.style.setProperty('--dy', this.axis.y * 32 + 'px');
    };
    stick.onpointerdown = (e) => {
      this.stick = e.pointerId;
      stick.setPointerCapture(e.pointerId);
      move(e);
    };
    window.addEventListener('pointermove', move);
    hud.querySelectorAll<HTMLButtonElement>('[data-touch]').forEach((b) => {
      b.onpointerdown = (e) => {
        if (!active()) return;
        b.setPointerCapture(e.pointerId);
        switch (b.dataset.touch) {
          case 'attack':
            this.attackTap = this.attacking = true;
            break;
          case 'jump':
            this.tap = true;
            this.keys.add('Space');
            break;
          case 'use':
            game().use();
            break;
          case 'rocket':
            this.rocketAt = performance.now();
            break;
        }
      };
    });
    const release = (e: PointerEvent) => {
      if (this.drag?.id === e.pointerId) this.drag = undefined;
      if (e.pointerId === this.stick) this.clearStick();
      const action = (e.target as HTMLElement)?.dataset?.touch;
      if (action === 'attack' || (e.pointerType === 'mouse' && e.button === 0)) this.attacking = false;
      if (action === 'jump') this.keys.delete('Space');
      if (action === 'rocket' && this.rocketAt && active() && e.type === 'pointerup') {
        if (performance.now() - this.rocketAt > 470) game().controller.cycleCamera();
        else game().rocket();
        this.rocketAt = 0;
      }
    };
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
  }
  private clearStick() {
    this.stick = undefined;
    this.axis = { x: 0, y: 0 };
    this.host.hud.root.querySelector('#stick')!.removeAttribute('style');
  }
  reset() {
    this.keys.clear();
    this.clearStick();
    this.drag = undefined;
    this.rocketAt = 0;
    this.tap = this.attackTap = this.attacking = false;
    this.host.game.cancelAttack();
  }
  sample() {
    const down = (key: string) => this.keys.has(key);
    const input = {
      forward: +down('KeyW') - +down('KeyS') - this.axis.y,
      right: +down('KeyD') - +down('KeyA') + this.axis.x,
      jump: this.tap || down('Space'),
      sneak: down('ShiftLeft') || down('ShiftRight'),
      sprint: down('ControlLeft')
    };
    const attack = this.attackTap || this.attacking;
    this.attackTap = this.tap = false;
    return { input, attack };
  }
}
