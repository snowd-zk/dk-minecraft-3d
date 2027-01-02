import type { GameApp } from '../game/gameApp';
import { BLUEPRINTS, type BlueprintId, type BrushMode } from '../systems/builderSystem';
import type { Modal } from './common';
import type { Hud } from './hud';
type Host = {
  game: GameApp;
  hud: Hud;
  touch: boolean;
  playing: boolean;
  paused: boolean;
  readonly guideOpen?: boolean;
  open: (m: Modal) => void;
  close: () => void;
};
const brushes: BrushMode[] = ['single', 'floor_3x3', 'wall_3x3'];
const after = <T>(list: readonly T[], current: T) => list[(list.indexOf(current) + 1) % list.length];
export class Controls {
  private keys = new Set<string>();
  private axis = { x: 0, y: 0 };
  private drag?: { id: number; x: number; y: number };
  private stick?: number;
  private rocket?: { id: number; at: number };
  private tap = false;
  private attackTaps = 0;
  private mouseAttacking = false;
  private attackPointers = new Map<number, HTMLElement>();
  private lockPhase?: 'pending' | 'entering';
  private cancelledOnEntry = false;
  private jumpPointerId?: number;
  private free = false;
  constructor(
    private host: Host,
    canvas: HTMLCanvasElement
  ) {
    const active = () => host.playing && !host.paused;
    const game = () => host.game;
    const builder = () => game().builder;
    const building = () => game().held === 'builder_wand' || game().player.playPreset === 'builder';
    const nextBrush = () => (builder().brush = after(brushes, builder().brush));
    const nextBlueprint = () =>
      (builder().blueprint = after(
        BLUEPRINTS.map((b) => b.id),
        builder().blueprint
      ));
    const sneaking = () => this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const command = (key: string) => {
      if (!host.playing) return;
      if (key === 'Esc' || key === 'Escape') {
        if (host.paused) host.close();
        else host.open({ modal: 'settings' });
        return;
      }
      if (key === 'G') {
        if (host.guideOpen) host.close();
        else host.open({ modal: 'guide' });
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
        case 'Z':
          game().undoBuild();
          break;
        case 'R':
          if (building()) nextBrush();
          break;
        case 'T':
          if (building()) nextBlueprint();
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
    const lockFailed = () => {
      this.lockPhase = undefined;
      if (this.cancelledOnEntry && document.pointerLockElement !== canvas) this.mouseAttacking = false;
      this.cancelledOnEntry = false;
    };
    document.addEventListener('pointerlockerror', lockFailed);
    document.addEventListener('pointerlockchange', () => {
      if (document.pointerLockElement === canvas) {
        this.lockPhase = this.mouseAttacking ? 'entering' : undefined;
        this.cancelledOnEntry = false;
        this.free = false;
        if (!active()) document.exitPointerLock();
        return;
      }
      this.reset();
      if (active() && !this.free) host.open({ modal: 'settings' });
      this.free = false;
    });
    // Pointer and compatibility mouse events describe the same press. Queue its edge
    // once, even if the button is released before the next animation frame.
    const pressMouse = () => {
      if (this.mouseAttacking) return;
      this.mouseAttacking = true;
      this.attackTaps++;
      this.cancelledOnEntry = false;
      if (!document.pointerLockElement && canvas.requestPointerLock && !this.lockPhase) {
        this.lockPhase = 'pending';
        canvas.requestPointerLock()?.catch(lockFailed);
      }
    };
    window.addEventListener('mousedown', (e) => {
      if (!active() || (document.pointerLockElement !== canvas && (e.target !== canvas || this.drag))) return;
      if (e.button === 0) pressMouse();
      // Mouse events also fire when the other button is already held.
      // Flight turns Shift into descent, so read the key itself for blueprints.
      if (e.button === 2) game().use(e.shiftKey || sneaking() || undefined);
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.mouseAttacking = false;
    });
    window.addEventListener('mousemove', (e) => {
      if (!active()) return;
      if (document.pointerLockElement === canvas) {
        if (e.buttons & 1) pressMouse();
        else this.mouseAttacking = false;
        game().controller.look(-e.movementX * 0.0023, -e.movementY * 0.0023);
      } else if (!(e.buttons & 1)) this.mouseAttacking = false;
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
      if (
        e.pointerType === 'touch' ||
        (host.touch && navigator.maxTouchPoints === 0 && !document.pointerLockElement)
      ) {
        e.preventDefault();
        this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
        canvas.setPointerCapture(e.pointerId);
        return;
      }
      if (e.pointerType === 'pen') {
        e.preventDefault();
        if (e.button === 2) game().use();
        if (e.button === 0) {
          canvas.setPointerCapture(e.pointerId);
          this.attackPointers.set(e.pointerId, canvas);
          this.attackTaps++;
        }
      } else if (e.button === 0) pressMouse();
    };
    window.addEventListener('pointerdown', (e) => {
      if (active() && e.pointerType === 'mouse' && e.button === 0 && document.pointerLockElement === canvas)
        pressMouse();
    });
    const hud = host.hud.root;
    hud.onclick = (e) => {
      const b = (e.target as Element).closest('button');
      if (!b || !active()) return;
      if (b.id === 'quest-fold') host.hud.toggleQuest();
      if (b.dataset.key) command(b.dataset.key);
      if (b.dataset.act) game().inv.selectSlot(+b.dataset.act.slice(4));
      // The compact bar shows only the current choice. Pressing it moves to the next one.
      const { brush, blueprint, build } = b.dataset;
      const compact = [...(b.parentElement?.children ?? [])].some(
        (el) => el !== b && el.matches('[data-brush],[data-blueprint]') && getComputedStyle(el).display === 'none'
      );
      if (brush) {
        if (compact) nextBrush();
        else builder().brush = brush as BrushMode;
      }
      if (blueprint) {
        if (compact) nextBlueprint();
        else builder().blueprint = blueprint as BlueprintId;
      }
      if (build === 'stamp') game().stampSelectedBlueprint();
      if (build === 'undo') game().undoBuild();
      b.blur();
    };
    const stick = hud.querySelector<HTMLElement>('#stick')!;
    const move = (e: PointerEvent) => {
      if (!active()) return;
      // Pointer capture keeps delivering moves to the button even outside its bounds.
      const button = this.attackPointers.get(e.pointerId);
      if (button) {
        const r = button.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX >= r.right || e.clientY < r.top || e.clientY >= r.bottom)
          this.attackPointers.delete(e.pointerId);
      }
      if (e.pointerType === 'mouse' && !(e.buttons & 1)) this.mouseAttacking = false;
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
    hud.onpointerdown = (e) => {
      if (!active()) return;
      const b = (e.target as Element).closest<HTMLButtonElement>('[data-touch]');
      if (!b) return;
      e.preventDefault();
      b.setPointerCapture(e.pointerId);
      switch (b.dataset.touch) {
        case 'attack':
          this.attackPointers.set(e.pointerId, b);
          this.attackTaps++;
          break;
        case 'jump':
          this.jumpPointerId = e.pointerId;
          this.tap = true;
          break;
        case 'use':
          game().use();
          break;
        case 'rocket':
          this.rocket = { id: e.pointerId, at: performance.now() };
          break;
      }
    };
    const release = (e: PointerEvent) => {
      if (this.drag?.id === e.pointerId) this.drag = undefined;
      if (e.pointerId === this.stick) this.clearStick();
      if (e.pointerType === 'mouse') {
        // Chrome may cancel the pointer stream while switching to locked mouse events.
        // A denied lock must not preserve that provisional hold.
        if (e.type === 'pointercancel') {
          if (this.lockPhase === 'pending') this.cancelledOnEntry = true;
          else if (this.lockPhase !== 'entering' && !(e.buttons & 1)) this.mouseAttacking = false;
        } else if (e.type === 'pointerup' && !(e.buttons & 1)) this.mouseAttacking = false;
      }
      this.attackPointers.delete(e.pointerId);
      if (e.pointerId === this.jumpPointerId) this.jumpPointerId = undefined;
      if (e.pointerId === this.rocket?.id) {
        if (active() && e.type === 'pointerup') {
          if (performance.now() - this.rocket.at > 470) game().controller.cycleCamera();
          else game().rocket();
        }
        this.rocket = undefined;
      }
    };
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
    window.addEventListener('lostpointercapture', release);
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
    this.rocket = undefined;
    this.attackPointers.clear();
    this.jumpPointerId = undefined;
    this.lockPhase = undefined;
    this.cancelledOnEntry = false;
    this.attackTaps = 0;
    this.tap = this.mouseAttacking = false;
    this.host.game.cancelAttack();
  }
  sample() {
    if (this.lockPhase === 'entering') this.lockPhase = undefined;
    const down = (key: string) => this.keys.has(key);
    const input = {
      forward: +down('KeyW') - +down('KeyS') - this.axis.y,
      right: +down('KeyD') - +down('KeyA') + this.axis.x,
      jump: this.tap || this.jumpPointerId !== undefined || down('Space'),
      sneak: down('ShiftLeft') || down('ShiftRight'),
      sprint: down('ControlLeft')
    };
    const attackTap = this.attackTaps > 0;
    if (attackTap) this.attackTaps--;
    const attack = attackTap || this.mouseAttacking || this.attackPointers.size > 0;
    this.tap = false;
    return { input, attack, attackTap };
  }
}
