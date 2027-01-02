import { ACHIEVEMENTS } from '../src/systems/achievementSystem';
import { QUESTS, STORY_CHAPTERS } from '../src/systems/questSystem';
import * as THREE from 'three';
import { SceneManager } from '../src/engine/sceneManager';
import { raycastVoxel } from '../src/engine/raycaster';
import { it, expect, afterEach, vi } from 'vitest';
import { Controls } from '../src/ui/controls';
import { Hud } from '../src/ui/hud';
import { GameApp, GameContent, overlapsPlayer, type StartOptions } from '../src/game/gameApp';
import { explorer } from '../src/ui/common';
import { CORE_BLOCKS as B } from '../src/core/contracts';

const start: StartOptions = {
  name: 'DK',
  dimension: 'overworld',
  mode: 'survival',
  difficulty: 'easy',
  seed: 2027
};
const sessions: GameApp[] = [];
function boot(dimension = 'overworld', options: Partial<StartOptions> = {}) {
  const g = new GameApp(new GameContent(), { ...start, dimension, ...options });
  sessions.push(g);
  return g;
}
afterEach(() => {
  vi.unstubAllGlobals();
  for (const g of sessions.splice(0)) g.dispose();
});
function targetBlock(id: number) {
  const g = boot();
  Object.assign(g.player, { yaw: 0, pitch: 0 });
  g.world.setBlock(0, 55, -1, id);
  expect(g.aim().hit.blockId).toBe(id);
  return g;
}
it.each([
  [B.RED_BRICK, 0, 4, 'red_brick'],
  [B.STONE, 0, 4, 'cobblestone'],
  [B.COAL_ORE, 1, 3, 'coal']
] as const)('mines block %i with slot %i in %i short taps and collects %s', (block, slot, taps, drop) => {
  const g = targetBlock(block);
  g.inv.selectSlot(slot);
  const before = g.inv.countItem(drop);
  const debris = vi.spyOn(g.mobs.particles, 'spawnBlockDebris');
  const sounds: string[] = [];
  g.bus.on('sound:play', ({ kind }) => sounds.push(kind));
  for (let i = 1; i <= taps; i++) {
    g.tick(0.05, {}, true, true);
    if (i < taps) {
      const progress = g.progress;
      expect(progress).toBeGreaterThan(0);
      for (let j = 0; j < 5; j++) g.tick(0.05);
      expect(g.progress).toBe(progress);
      expect(g.world.getBlock(0, 55, -1)).toBe(block);
    }
  }
  expect(g.world.getBlock(0, 55, -1)).toBe(B.AIR);
  expect(g.progress).toBe(0);
  expect(g.mobs.drops.listInDimension('overworld').filter((d) => d.itemId === drop)).toHaveLength(1);
  expect(debris.mock.calls.filter(([, color, n]) => color === g.content.blocks.get(block).mapColor && n === 4))
    .toHaveLength(taps);
  expect(sounds.filter((kind) => kind === 'step_stone')).toHaveLength(taps);
  for (let i = 0; i < 20; i++) g.tick(0.05);
  expect(g.inv.countItem(drop)).toBe(before + 1);
  expect(sounds).toContain('break');
  expect(sounds).toContain('pickup');
});
it('keeps chips for 0.9 seconds only while aiming at the same block', () => {
  const g = targetBlock(B.RED_BRICK);
  const tap = () => g.tick(0.05, {}, true, true);
  tap();
  g.tick(0.89);
  expect(g.progress).toBeGreaterThan(0);
  g.tick(0.01);
  expect(g.progress).toBe(0);
  tap();
  g.tick(1);
  expect(g.progress).toBe(0);
  tap();
  g.world.setBlock(1, 55, 0, B.RED_BRICK);
  g.player.yaw = -Math.PI / 2;
  g.tick(0.01);
  expect(g.aim().hit.x).toBe(1);
  expect(g.progress).toBe(0);
  tap();
  g.player.pitch = 1.5;
  g.tick(0.01);
  expect(g.aim().hit.hit).toBe(false);
  expect(g.progress).toBe(0);
  g.player.pitch = 0;
  tap();
  g.mobs.spawnMob('villager', { x: 0.8, y: 54, z: 0.5 }, 'overworld');
  g.tick(0.01);
  expect(g.aim().mob).toBeDefined();
  expect(g.progress).toBe(0);
});
it('breaks on each creative tap without drops and rate-limits bedrock feedback', () => {
  const g = targetBlock(B.OBSIDIAN);
  g.player.gameMode = 'creative';
  const toast = vi.fn();
  g.bus.on('toast:show', toast);
  for (const id of [B.OBSIDIAN, B.STONE]) {
    g.world.setBlock(0, 55, -1, id);
    g.tick(0.016, {}, true, true);
    expect(g.world.getBlock(0, 55, -1)).toBe(B.AIR);
  }
  expect(g.mobs.drops.listInDimension('overworld')).toHaveLength(0);
  g.world.setBlock(0, 55, -1, B.BEDROCK);
  for (let i = 0; i < 30; i++) g.tick(0.05, {}, true, true);
  expect(toast).toHaveBeenCalledOnce();
  expect(toast).toHaveBeenCalledWith({ text: '기반암은 부술 수 없다.' });
  g.tick(0.05, {}, true, true);
  expect(toast).toHaveBeenCalledTimes(2);
  expect(g.world.getBlock(0, 55, -1)).toBe(B.BEDROCK);
  expect(g.progress).toBe(0);
});
function controlRig() {
  const game = targetBlock(B.OAK_LOG);
  const win = new EventTarget();
  const doc = Object.assign(new EventTarget(), { pointerLockElement: null as HTMLCanvasElement | null });
  vi.stubGlobal('window', win);
  vi.stubGlobal('document', doc);
  const root = { querySelector: () => ({ removeAttribute: vi.fn() }) } as unknown as HTMLElement;
  const hud = { root } as Hud;
  const canvas = { requestPointerLock: vi.fn() } as unknown as HTMLCanvasElement;
  const controls = new Controls(
    { game, hud, playing: true, paused: false, touch: false, open: vi.fn(), close: vi.fn() }, canvas
  );
  const fire = (type: string, buttons: number, id = 1) =>
    win.dispatchEvent(Object.assign(new Event(type), {
      pointerId: id, pointerType: id === 1 ? 'mouse' : 'touch', buttons, button: 0, movementX: 0, movementY: 0
    }));
  return { game, doc, canvas, root, controls, fire };
}
it('continues mining across pointercancel on lock entry and deduplicates mouse edges', () => {
  const { game, doc, canvas, controls, fire } = controlRig();
  game.inv.selectSlot(2);
  canvas.onpointerdown?.({ button: 0, buttons: 1, pointerId: 1, pointerType: 'mouse' } as PointerEvent);
  fire('pointercancel', 0);
  doc.pointerLockElement = canvas;
  doc.dispatchEvent(new Event('pointerlockchange'));
  fire('mousedown', 1);
  fire('pointercancel', 1);
  expect(canvas.requestPointerLock).toHaveBeenCalledOnce();
  for (let i = 0; i < 5; i++) {
    const { input, attack, attackTap } = controls.sample();
    expect(attack).toBe(true);
    expect(attackTap).toBe(i === 0);
    game.tick(0.05, input, attack, attackTap);
  }
  expect(game.world.getBlock(0, 55, -1)).toBe(B.AIR);
  fire('mouseup', 0);
  expect(controls.sample().attack).toBe(false);
  fire('mousemove', 1);
  expect(controls.sample().attack).toBe(true);
  fire('mousemove', 0);
  expect(controls.sample().attack).toBe(false);
  for (let i = 0; i < 2; i++) {
    fire('mousedown', 1);
    fire('mouseup', 0);
  }
  expect(controls.sample().attackTap).toBe(true);
  expect(controls.sample().attackTap).toBe(true);
  expect(controls.sample().attack).toBe(false);
});
it('tracks simultaneous nested touch buttons by id across retargeted releases', () => {
  const { controls, root, fire } = controlRig();
  const press = (touch: string, pointerId: number) => {
    const button = { dataset: { touch }, setPointerCapture: vi.fn() };
    const target = { closest: (selector: string) => selector === '[data-touch]' ? button : null };
    root.onpointerdown?.({ target, pointerId, preventDefault: vi.fn() } as unknown as PointerEvent);
    expect(button.setPointerCapture).toHaveBeenCalledWith(pointerId);
  };
  press('attack', 11);
  press('jump', 12);
  expect(controls.sample()).toMatchObject({ attackTap: true, attack: true, input: { jump: true } });
  fire('pointercancel', 0, 12);
  fire('pointerup', 0, 13);
  expect(controls.sample()).toMatchObject({ attackTap: false, attack: true, input: { jump: false } });
  fire('pointerup', 0, 11);
  expect(controls.sample().attack).toBe(false);
  press('attack', 14);
  fire('pointerup', 0, 14);
  expect(controls.sample()).toMatchObject({ attackTap: true, attack: true });
  expect(controls.sample().attack).toBe(false);
});
it.each(['overworld', 'nether', 'end'])('boots %s with starter gear on safe ground', (dim) => {
  const { player: p, world: w, held, inv, biome } = boot(dim);
  expect(w.dimension).toBe(dim);
  expect(biome.id).toBe(w.dimensions.get(dim)?.defaultBiomeId);
  expect(w.blocks.isSolid(w.getBlock(p.x, p.y - 1, p.z))).toBe(true);
  expect(w.getBlock(p.x, p.y, p.z)).toBe(0);
  expect(held).toBe('netherite_sword');
  expect(p.equipment).toBe(inv.equipment);
  expect(inv.hasGoldArmor() && p.equipment.elytraEquipped).toBe(true);
});
it('derives all explorer tabs from discovery and includes a fifteenth plugin', () => {
  const c = new GameContent();
  const list = () => explorer(c).flatMap((d) => d.biomes);
  expect(list()).toHaveLength(14);
  c.biomes.register({ ...list()[0], id: 'dk_test', name: '테스트 숲' });
  expect(list()).toHaveLength(15);
  expect(list().some((b) => b.id === 'dk_test')).toBe(true);
});
it('travels via event and warp, restores edits and synchronizes the boss', async () => {
  const g = boot();
  g.world.setBlock(1, 55, 1, B.GLASS);
  g.bus.emit('dimension:request_travel', { targetDimension: 'nether' });
  g.tick(0.02);
  expect(g.player.dimension).toBe('nether');
  g.warp(g.content.dimensions.get('end')!.defaultBiomeId);
  const mobs = g.mobs.listInDimension('end');
  expect(mobs.filter((m) => m.type === 'end_crystal')).toHaveLength(8);
  expect(mobs.filter((m) => m.type === 'ender_dragon')).toHaveLength(1);
  expect(g.boss?.visible).toBe(true);
  g.travel('overworld');
  expect(g.boss?.visible).toBe(false);
  expect(g.world.getBlock(1, 55, 1)).toBe(B.GLASS);
  await g.save();
});
it('mines a log, picks it up, crafts, smelts, powers a lamp and reloads the slot', async () => {
  const g = boot(),
    { world: w, inv, player: p, farm } = g;
  inv.removeItem('oak_log', 8);
  inv.selectSlot(2);
  w.setBlock(1, 54, 0, B.OAK_LOG);
  for (let i = 0; i < 80 && w.getBlock(1, 54, 0); i++) farm.updateMining(0.05, w, p, inv, 1, 54, 0);
  for (let i = 0; i < 20; i++) g.tick(0.05);
  expect(inv.countItem('oak_log')).toBe(1);
  expect(g.crafting.craft('oak_planks', inv, false)).toBe(true);
  const f = farm.smelting.getOrCreateFurnace('overworld:2,54,0');
  w.setBlock(2, 54, 0, B.FURNACE);
  expect(inv.removeItem('oak_planks')).toBe(true);
  f.fuel = { itemId: 'oak_planks', count: 1 };
  f.input = { itemId: 'sand', count: 1 };
  farm.smelting.update(10);
  expect(f.output?.itemId).toBe('glass');
  w.setBlock(3, 54, 0, B.LEVER);
  w.setBlock(4, 54, 0, B.REDSTONE_DUST);
  w.setBlock(5, 54, 0, B.REDSTONE_LAMP);
  farm.interactBlock(w, p, inv, 3, 54, 0);
  expect(w.getMeta(5, 54, 0)).toBe(1);
  await g.save();
  const saved = await g.storage.loadWorld(g.slotId);
  const next = new GameApp(g.content, start, g.storage, saved!);
  sessions.push(next);
  expect(next.world.getMeta(5, 54, 0)).toBe(1);
  expect(next.farm.smelting.getOrCreateFurnace(f.key).output?.itemId).toBe('glass');
  expect(next.inv.countItem('oak_planks')).toBe(3);
  await g.storage.deleteWorld(g.slotId);
  expect(await g.storage.loadWorld(g.slotId)).toBeNull();
});
it('blocks self-placement, clamps dt and keeps inventory across death', () => {
  const g = boot(),
    p = g.player;
  expect(overlapsPlayer(p, 0, 54, 0)).toBe(true);
  p.pitch = -1.54;
  g.inv.selectSlot(7);
  g.use();
  expect(g.world.getBlock(0, 54, 0)).toBe(B.AIR);
  const before = g.farm.time.dayClock;
  p.hp = 0;
  p.hunger = 0;
  g.tick(60);
  expect(g.farm.time.dayClock - before).toBeLessThan(0.051 / 480);
  expect(p.hp).toBe(p.maxHp);
  expect(p.hunger).toBe(p.maxHunger);
  expect(g.inv.countItem('red_brick')).toBe(64);
});
it('preserves equipment when changing presets', () => {
  const g = boot();
  for (let i = 0; i < 3; i++) {
    expect(g.preset(false)).toBe(true);
    expect(g.preset(true)).toBe(true);
  }
  expect(g.inv.countItem('golden_helmet')).toBe(0);
  expect(g.inv.countItem('netherite_helmet')).toBe(1);
});
it('lands in the selected biome for every registered card', async () => {
  const g = boot();
  for (const b of g.content.biomes.listAll()) {
    expect(g.warp(b.id)).toBe(true);
    expect(g.biome.id).toBe(b.id);
    const p = g.player;
    expect(g.world.getBlock(p.x, p.y, p.z)).toBe(0);
    expect(g.world.blocks.get(g.world.getBlock(p.x, p.y - 1, p.z)).contactDamage).toBeFalsy();
  }
  await g.save();
});
it('converts one tossed gold ingot into a neutral piglin barter', () => {
  const g = boot('nether'),
    p = g.player;
  p.yaw = 0;
  p.pitch = -0.26;
  const pig = g.mobs.spawnMob('piglin', { x: p.x, y: p.y, z: p.z - 2.2 }, p.dimension);
  g.inv.selectSlot(4);
  g.drop();
  g.tick(0.02);
  expect(pig.aiState).toBe('bartering');
  expect(g.inv.countItem('gold_ingot')).toBe(15);
  let reward = '';
  g.bus.on('piglin:bartered', (e) => (reward = e.rewardItem));
  for (let i = 0; i < 55; i++) g.tick(0.05);
  expect(reward).toBeTruthy();
});
it('awards a ring only once and counts marker pickups once', () => {
  const g = boot(),
    p = g.player;
  const initialXp = p.xp;
  const m = g.world.getMarkers('sky_ring')[0];
  Object.assign(p, {
    x: m.x + 0.5,
    y: m.y,
    z: m.z + 0.4,
    yaw: Math.PI,
    pitch: 0,
    isGliding: true,
    onGround: false,
    vz: 15
  });
  g.tick(0.03);
  expect(g.rings.size).toBe(1);
  expect(p.xp).toBe(initialXp + 10);
  Object.assign(p, { x: 0.5, y: 54, z: 0.5, vx: 0, vy: 0, vz: 0, isGliding: false });
  const seed = g.world.addMarker({ type: 'star_seed', x: 0, y: 54.6, z: 0 });
  g.tick(0.02);
  g.tick(0.02);
  expect(g.inv.countItem('star_seed')).toBe(1);
  expect(g.mobs.starSeedsCollected.has(seed.id)).toBe(true);
});
it('gives villagers priority and mines only after the target leaves', () => {
  const g = boot(),
    p = g.player;
  Object.assign(p, { yaw: 0, pitch: -0.1, gameMode: 'creative' });
  const v = g.mobs.spawnMob('villager', { x: p.x, y: p.y, z: p.z - 2 }, p.dimension);
  g.world.setBlock(0, 55, -3, B.STONE);
  let trade = false;
  g.bus.on('ui:open_modal', (e) => (trade = e.modal === 'trade'));
  g.use();
  expect(trade).toBe(true);
  g.tick(0.016, {}, true);
  expect(v.hp).toBeLessThan(v.maxHp);
  expect(g.world.getBlock(0, 55, -3)).toBe(B.STONE);
  v.alive = false;
  for (let i = 0; i < 8; i++) g.tick(0.05);
  g.tick(0.016, {}, true);
  expect(g.world.getBlock(0, 55, -3)).toBe(B.AIR);
});
it('launches from the ground while looking down and consumes a single rocket', () => {
  const g = boot();
  g.player.pitch = -0.9;
  g.rocket();
  for (let i = 0; i < 6; i++) g.tick(0.05);
  expect(g.player.isGliding).toBe(true);
  expect(g.player.y).toBeGreaterThan(54);
  expect(g.inv.countItem('firework_rocket')).toBe(31);
});
it('collapses unsupported chorus branches through the shared event bus', () => {
  const g = boot('end'),
    w = g.world;
  w.setBlock(1, 95, 20, B.END_STONE);
  w.setBlock(1, 96, 20, B.CHORUS_PLANT);
  w.setBlock(1, 97, 20, B.CHORUS_FLOWER);
  g.farm.breakBlock(w, g.player, g.inv, 1, 96, 20);
  expect(w.getBlock(1, 97, 20)).toBe(B.AIR);
  expect(g.mobs.drops.listInDimension('end').some((d) => d.itemId === 'chorus_flower')).toBe(true);
});
it('restores a cleared End, then respawns a single boss and all crystals', async () => {
  const g = boot('end');
  for (const m of g.mobs.listInDimension('end'))
    if (m.type === 'ender_dragon' || m.type === 'end_crystal') g.mobs.damageMob(m, 999);
  expect(g.mobs.dragonDefeated).toBe(true);
  await g.save();
  const next = new GameApp(g.content, start, g.storage, (await g.storage.loadWorld(g.slotId))!);
  sessions.push(next);
  expect(next.mobs.dragonDefeated).toBe(true);
  expect(next.resummon()).toBe(true);
  expect(next.resummon()).toBe(false);
  const list = next.mobs.listInDimension('end');
  expect(list.filter((m) => m.type === 'end_crystal')).toHaveLength(8);
  expect(list.filter((m) => m.type === 'ender_dragon')).toHaveLength(1);
  expect(next.boss?.visible).toBe(true);
});
it('keeps edits and equipment when respawning across dimensions', async () => {
  const g = boot();
  g.travel('nether');
  g.world.setBlock(-24, 50, 0, B.GLASS);
  g.player.hp = 0;
  g.tick(0.05);
  expect(g.player.dimension).toBe('overworld');
  expect(g.player.hp).toBe(20);
  expect(g.held).toBe('netherite_sword');
  expect(g.world.exportEdits().nether['-24,50,0'][0]).toBe(B.GLASS);
  await g.save();
});

it('clears cancelled mouse holds after denied lock, blur, missing mouseup or lock loss', () => {
  const { doc, canvas, controls, fire } = controlRig();
  const press = () => {
    canvas.onpointerdown?.({ button: 0, buttons: 1, pointerId: 1, pointerType: 'mouse' } as PointerEvent);
    expect(controls.sample().attackTap).toBe(true);
  };
  press();
  fire('pointercancel', 0);
  doc.dispatchEvent(new Event('pointerlockerror'));
  expect(controls.sample().attack).toBe(false);
  press();
  doc.pointerLockElement = canvas;
  doc.dispatchEvent(new Event('pointerlockchange'));
  fire('pointercancel', 0);
  expect(controls.sample().attack).toBe(true);
  fire('pointercancel', 0);
  expect(controls.sample().attack).toBe(false);
  press();
  fire('pointermove', 0);
  expect(controls.sample().attack).toBe(false);
  press();
  fire('blur', 0);
  expect(controls.sample().attack).toBe(false);
  press();
  fire('pointerup', 0);
  expect(controls.sample().attack).toBe(false);
  press();
  doc.pointerLockElement = null;
  doc.dispatchEvent(new Event('pointerlockchange'));
  expect(controls.sample().attack).toBe(false);
});

it('releases each attack finger independently on slide-out and lost capture', () => {
  const { controls, root, fire } = controlRig();
  const button = {
    dataset: { touch: 'attack' },
    setPointerCapture: vi.fn(),
    getBoundingClientRect: () => ({ left: 40, right: 100, top: 60, bottom: 120 })
  };
  for (const pointerId of [4, 5]) {
    root.onpointerdown?.({
      target: { closest: () => button }, pointerId, preventDefault: vi.fn()
    } as unknown as PointerEvent);
    expect(controls.sample().attackTap).toBe(true);
  }
  fire('lostpointercapture', 0, 4);
  expect(controls.sample().attack).toBe(true);
  const move = (clientX: number) => window.dispatchEvent(Object.assign(new Event('pointermove'), {
    pointerId: 5, pointerType: 'touch', clientX, clientY: 80, buttons: 1
  }));
  move(50);
  expect(controls.sample().attack).toBe(true);
  move(100);
  expect(controls.sample().attack).toBe(false);
  move(60);
  expect(controls.sample().attack).toBe(false);
});

it('keeps the center ray on the mined voxel at 1–5 cells even beside a wall', () => {
  const content = new GameContent();
  const view = new SceneManager(undefined, content.atlas);
  const g = new GameApp(content, start, undefined, undefined, view);
  sessions.push(g);
  const target = vi.spyOn(view, 'setTarget');
  Object.assign(g.player, { yaw: 0, pitch: 0 });
  view.resize(1280, 800, 1);
  for (const mode of ['third_back', 'first_person'] as const) {
    g.player.cameraMode = mode;
    for (let n = 1; n <= 5; n++) {
      g.world.setBlock(0, 55, -n, B.RED_BRICK);
      for (const y of [55, 56]) g.world.setBlock(1, y, 0, n === 5 ? B.STONE : B.AIR);
      g.render(0.016);
      const camera = view.camera;
      const ray = raycastVoxel(g.world, content.blocks, camera.position,
        camera.getWorldDirection(camera.position.clone()), 10);
      expect(ray).toMatchObject({ hit: true, x: 0, y: 55, z: -n, blockId: B.RED_BRICK });
      expect(g.aim().hit).toMatchObject({ hit: true, x: 0, y: 55, z: -n, blockId: B.RED_BRICK });
      expect(g.model.root.visible).toBe(mode === 'third_back');
      for (let i = 0; i < 4; i++) g.tick(0.016, {}, true, true);
      expect(g.world.getBlock(0, 55, -n)).toBe(B.AIR);
      expect(target.mock.lastCall?.[0]?.hit).toBe(false);
    }
  }
  view.dispose();
});

it.each(['piglin', 'sheep', 'magma_cube', 'end_crystal', 'ender_dragon'])(
  'routes mining taps to a nearby %s without damaging the block behind it',
  (type) => {
    const end = type === 'end_crystal' || type === 'ender_dragon';
    const g = boot(end ? 'end' : 'overworld');
    const y = end ? 90 : 54;
    Object.assign(g.player, { x: 0.5, y, z: 0.5, pitch: -0.32, yaw: 0 });
    g.world.setBlock(0, y - 1, 0, B.STONE);
    g.world.setBlock(0, y, -3, B.RED_BRICK);
    g.world.setBlock(0, y + 1, -3, B.RED_BRICK);
    const mob = g.mobs.spawnMob(type, { x: 0.5, y, z: -1.5 }, g.world.dimension);
    g.tick(0.01);
    expect(g.aim().mob?.id).toBe(mob.id);
    expect(g.aim().hit.blockId).toBe(B.RED_BRICK);
    g.tick(0.01, {}, true, true);
    expect(mob.hp).toBeLessThan(mob.maxHp);
    expect(g.progress).toBe(0);
    expect(g.world.getBlock(0, y, -3)).toBe(B.RED_BRICK);
  }
);

it('breaks stone while holding slot 8 and explains the missing tool without awarding stone', () => {
  const g = targetBlock(B.STONE);
  g.inv.selectSlot(7);
  expect(g.held).toBe('red_brick');
  const toast = vi.fn();
  g.bus.on('toast:show', toast);
  for (let i = 0; i < 40; i++) g.tick(0.05, {}, true, i === 0);
  expect(g.world.getBlock(0, 55, -1)).toBe(B.AIR);
  expect(g.mobs.drops.listInDimension('overworld')).toHaveLength(0);
  expect(toast).toHaveBeenCalledWith({ text: expect.stringContaining('곡괭이') });
});

function cameraRig(dimension = 'overworld') {
  const content = new GameContent();
  const view = new SceneManager(undefined, content.atlas);
  const g = new GameApp(content, { ...start, dimension }, undefined, undefined, view);
  sessions.push(g);
  // Keep the loaded chunks and use real camera, player model and targeting code.
  vi.spyOn(g, 'stream').mockImplementation(() => {});
  if (dimension === 'overworld') {
    Object.assign(g.player, { x: 0.5, y: 85, z: 0.5, pitch: 0, yaw: 0 });
    g.world.setBlock(0, 84, 0, B.STONE);
  }
  view.resize(1280, 800, 1);
  const camera = view.camera;
  const frame = () => {
    g.render(1 / 60);
    camera.updateMatrixWorld();
    const eye = g.controller.getEyePosition();
    const projected = eye.clone().project(camera);
    const pivot = g.model.root.children[0].getWorldPosition(new THREE.Vector3());
    const body = pivot.clone().project(camera);
    const label = JSON.stringify({
      mode: g.player.cameraMode,
      yaw: g.player.yaw,
      pitch: g.player.pitch,
      camera: camera.position,
      eye,
      projected,
      body,
      fov: camera.fov
    });
    expect(g.model.root.visible, label).toBe(true);
    expect(
      projected.toArray().every((v) => Math.abs(v) < 1),
      label
    ).toBe(true);
    expect(Math.max(Math.abs(body.x), Math.abs(body.y)), label).toBeLessThan(0.6);
    expect(Math.abs(body.z), label).toBeLessThan(1);
    const line = pivot.sub(camera.position);
    expect(
      raycastVoxel(g.world, content.blocks, camera.position, line, line.length(), {
        solidOnly: true
      }).hit,
      label
    ).toBe(false);
    const boom = camera.position.clone().sub(eye);
    expect(
      raycastVoxel(g.world, content.blocks, eye, boom, boom.length(), { solidOnly: true }).hit,
      label
    ).toBe(false);
    if (g.player.cameraMode === 'third_back') {
      const { origin, dir, mob, hit, limit } = g.aim();
      let distance = mob ? limit : hit.hit ? hit.distance : 8;
      if (!mob && !hit.hit) {
        // In empty space verify convergence on the eye ray, including when
        // the camera shortens its virtual focus to avoid severe distortion.
        const forward = camera.getWorldDirection(new THREE.Vector3());
        const normal = dir.clone().cross(forward);
        if (normal.lengthSq() > 1e-12) {
          distance = camera.position.clone().sub(origin).cross(forward).dot(normal) / normal.lengthSq();
          expect(distance, label).toBeGreaterThanOrEqual(0.5 - 1e-7);
          expect(distance, label).toBeLessThanOrEqual(8 + 1e-7);
        }
      }
      const focus = origin.addScaledVector(dir, distance);
      const sight = focus.clone().sub(camera.position);
      const obstruction = raycastVoxel(
        g.world,
        content.blocks,
        camera.position,
        sight,
        sight.length() - 1e-5,
        { solidOnly: true }
      );
      expect(obstruction.hit, label).toBe(false);
      const center = focus.project(camera);
      expect(Math.hypot(center.x, center.y), label).toBeLessThan(1e-7);
    }
    return boom.length();
  };
  const centerHit = () =>
    raycastVoxel(g.world, content.blocks, camera.position, camera.getWorldDirection(new THREE.Vector3()), 11);
  return { g, view, camera, frame, centerHit };
}

for (const mode of ['third_back', 'third_front'] as const) {
  it(`keeps a steady ${mode} arm through plants, crops, and torches then slides around a pillar`, () => {
    const { g, view, frame } = cameraRig();
    const p = g.player;
    p.cameraMode = mode;
    const distance = frame();
    const restingOffset = view.camera.position.clone().sub(g.controller.getEyePosition());
    for (const id of [B.TALL_GRASS, B.POPPY, B.WHEAT_CROP, B.CARROT_CROP, B.OAK_SAPLING, B.TORCH]) {
      const z = mode === 'third_back' ? 1 : -1;
      g.world.setBlock(0, 86, z, id, 3);
      g.world.setBlock(0, 86, -z, id, 3);
      for (let i = 0; i < 8; i++) {
        p.x = 0.5 + 0.15 * Math.sin(i);
        expect(frame()).toBeCloseTo(distance);
        expect(
          view.camera.position.clone().sub(g.controller.getEyePosition()).distanceTo(restingOffset)
        ).toBeLessThan(1e-6);
      }
      g.world.setBlock(0, 86, z, B.AIR);
      g.world.setBlock(0, 86, -z, B.AIR);
    }
    p.x = 0.5;
    for (let y = 85; y <= 89; y++) g.world.setBlock(1, y, 0, B.RED_BRICK);
    for (const pitch of [0, -0.75, -1.54, 0.75, 1.54]) {
      p.pitch = pitch;
      for (let i = 0; i <= 72; i++) {
        p.yaw = (i * Math.PI) / 36;
        frame();
      }
    }
    view.dispose();
  });

  it(`hides ${mode} only inside a sealed cell and recovers on the first free frame`, () => {
    const { g, view, camera, frame } = cameraRig();
    g.player.cameraMode = mode;
    frame();
    for (let x = -1; x <= 1; x++)
      for (let z = -1; z <= 1; z++)
        for (let y = 85; y <= 87; y++) if (x || z || y === 87) g.world.setBlock(x, y, z, B.STONE);
    g.render(1 / 60);
    expect(camera.position.distanceTo(g.controller.getEyePosition())).toBeLessThan(0.52);
    expect(g.model.root.visible).toBe(false);
    g.player.x = 3.5;
    expect(frame()).toBeGreaterThan(0.68);
    view.dispose();
  });
}

it('retains the previous visibility throughout the hysteresis band', () => {
  const { g, view } = cameraRig();
  const distances = [0.69, 0.53, 0.51, 0.53, 0.67, 0.69, 0.6];
  const visible = distances.map((distance) => {
    vi.spyOn(g.controller, 'updateCamera').mockImplementationOnce((camera) => {
      camera.position.copy(g.controller.getEyePosition()).z += distance;
    });
    g.render(1 / 60);
    return g.model.root.visible;
  });
  expect(visible).toEqual([true, true, false, false, false, true, true]);
  view.dispose();
});

it('keeps the crosshair over the floor and off the helmet when aiming down', () => {
  const { g, view, camera, frame, centerHit } = cameraRig();
  for (let z = 0; z >= -3; z--) g.world.setBlock(0, 84, z, B.GRASS);
  for (const pitch of [-1.54, -1.22, -0.9, -0.65]) {
    g.player.pitch = pitch;
    frame();
    const hit = g.aim().hit;
    expect(hit.distance).toBeLessThan(3);
    expect(centerHit()).toMatchObject({ x: hit.x, y: 84, z: hit.z, blockId: B.GRASS });
    g.model.root.updateMatrixWorld();
    const ray = new THREE.Raycaster(camera.position, camera.getWorldDirection(new THREE.Vector3()));
    // Looking straight down can intersect the boots on the targeted block.
    expect(ray.intersectObject(g.model.root).some((h) => h.point.y >= g.player.y + 1.3)).toBe(false);
  }
  view.dispose();
});

it('preserves the aimed voxel through 64 third-person tap and hold combinations', () => {
  const { g, view, camera, frame, centerHit } = cameraRig();
  for (const wall of [false, true]) {
    for (let y = 85; y <= 89; y++) g.world.setBlock(1, y, 0, wall ? B.RED_BRICK : B.AIR);
    for (const tap of [true, false])
      for (const id of [B.RED_BRICK, B.GRASS, B.OAK_LOG, B.STONE])
        for (const n of [1, 2, 3, 5]) {
          g.world.setBlock(0, 86, -n, id);
          for (let i = 0; i < 60 && g.world.getBlock(0, 86, -n) === id; i++) {
            frame();
            g.model.root.updateMatrixWorld();
            const ray = new THREE.Raycaster(camera.position, camera.getWorldDirection(new THREE.Vector3()));
            const helmet = ray
              .intersectObject(g.model.root)
              .filter(
                ({ object, point }) =>
                  object.visible && point.y >= g.player.y + 1.38 && Math.abs(point.x - g.player.x) < 0.31
              );
            expect(helmet).toHaveLength(0);
            const target = { hit: true, x: 0, y: 86, z: -n, blockId: id };
            expect(g.aim().hit).toMatchObject(target);
            expect(centerHit()).toMatchObject(target);
            g.tick(0.05, {}, true, tap || i === 0);
            if (tap) g.tick(0.05);
          }
          expect(g.world.getBlock(0, 86, -n)).toBe(B.AIR);
          g.tick(0.05);
        }
  }
  view.dispose();
});

it('stays visible through crimson vines and fungus and keeps the piglin targeted inside the bastion', () => {
  const { g, view, frame } = cameraRig('nether');
  const p = g.player;
  Object.assign(p, { x: -24.5, y: 46, z: 4.5, yaw: 0, pitch: 0 });
  expect(g.biome.id).toBe('crimson_forest');
  for (let z = 3; z <= 7; z++) {
    g.world.setBlock(-25, 46, z, B.CRIMSON_FUNGUS);
    g.world.setBlock(-25, 47, z, B.WEEPING_VINES);
  }
  for (const mode of ['third_front', 'third_back'] as const) {
    p.cameraMode = mode;
    for (let i = 0; i < 60; i++) {
      p.z = 4 + i / 30;
      p.yaw = (i * Math.PI) / 30;
      frame();
    }
  }
  g.warp('nether_wastes');
  Object.assign(p, { x: 56.5, y: 46, z: 20.5, yaw: 0, pitch: -0.25 });
  expect(g.world.getBlock(56, 45, 20)).toBe(B.BLACKSTONE);
  const mob = g.mobs.spawnMob('piglin', { x: p.x, y: p.y, z: p.z - 2 }, 'nether');
  frame();
  expect(g.aim().mob?.id).toBe(mob.id);
  g.tick(0.016, {}, true, true);
  expect(mob.hp).toBeLessThan(mob.maxHp);
  frame();
  view.dispose();
});

it('keeps both views on screen while turning in a one-block-wide tunnel', () => {
  const { g, view, frame } = cameraRig();
  view.resize(420, 860, 1);
  const p = g.player;
  for (let x = -3; x <= 3; x++)
    for (let y = 85; y <= 87; y++)
      for (let z = -4; z <= 4; z++) {
        if (x || y === 87) g.world.setBlock(x, y, z, B.STONE);
      }
  for (const mode of ['third_back', 'third_front'] as const) {
    p.cameraMode = mode;
    for (const pitch of [0, -1.54, 1.54, -0.75, 0.75]) {
      p.pitch = pitch;
      for (let i = 0; i < 72; i++) {
        p.yaw = (i * Math.PI) / 36;
        frame();
      }
    }
  }
  view.dispose();
});

it('frames the moving body at extreme pitch and close targets in portrait, tablet and landscape', () => {
  const { g, view, frame } = cameraRig();
  const p = g.player;
  for (let y = 85; y < 90; y++) g.world.setBlock(0, y, -1, B.RED_BRICK);
  for (const [width, height] of [
    [390, 844],
    [1024, 768],
    [1280, 800]
  ]) {
    view.resize(width, height, 1);
    for (const mode of ['third_back', 'third_front'] as const) {
      p.cameraMode = mode;
      for (const pose of ['walk', 'sneak', 'jump', 'swim', 'glide']) {
        Object.assign(p, {
          isGliding: pose === 'glide',
          isSneaking: pose === 'sneak',
          inWater: pose === 'swim',
          onGround: pose === 'walk' || pose === 'sneak',
          y: pose === 'jump' ? 86.25 : 85,
          vy: pose === 'jump' ? 4 : 0,
          vz: pose === 'glide' ? -21 : 3
        });
        for (const z of [0.3, 0.8, 1.1, 1.5]) {
          p.z = z;
          for (const pitch of [0, -1.35, 1.35, -1.54, 1.54]) {
            p.pitch = pitch;
            for (let i = 0; i < 12; i++) {
              p.yaw = (i * Math.PI) / 6;
              frame();
            }
          }
        }
      }
    }
  }
  view.dispose();
}, 15000);

it('resets the hidden band across camera switches, modal return, travel and respawn', () => {
  const { g, view } = cameraRig();
  const renderAt = (distance: number) => {
    vi.spyOn(g.controller, 'updateCamera').mockImplementationOnce((camera) => {
      camera.position.copy(g.controller.getEyePosition()).z += distance;
    });
    g.render(1 / 60);
    return g.model.root.visible;
  };
  expect(renderAt(0.5)).toBe(false);
  expect(g.controller.cycleCamera()).toBe('first_person');
  expect(renderAt(0)).toBe(false);
  expect(g.controller.cycleCamera()).toBe('third_front');
  expect(renderAt(0.6)).toBe(true);
  expect(renderAt(0.5)).toBe(false);
  expect(g.controller.cycleCamera()).toBe('third_back');
  expect(renderAt(0.6)).toBe(true);
  expect(renderAt(0.5)).toBe(false);
  g.resetCamera();
  expect(renderAt(0.6)).toBe(true);
  expect(renderAt(0.5)).toBe(false);
  g.travel('nether');
  expect(renderAt(0.6)).toBe(true);
  expect(renderAt(0.5)).toBe(false);
  g.player.hp = 0;
  g.tick(0.016);
  expect(g.player.dimension).toBe('overworld');
  expect(renderAt(0.6)).toBe(true);
  view.dispose();
});

it('does not lose the player against a bastion wall when the next wall is outside mining reach', () => {
  const { g, view, camera, frame } = cameraRig('nether');
  view.resize(1024, 768, 1);
  g.warp('nether_wastes');
  Object.assign(g.player, { x: 56.69, y: 46, z: 20.508, pitch: 0, yaw: 0 });
  expect(g.aim().hit.hit).toBe(false);
  for (let i = 0; i <= 36; i++) {
    g.player.yaw = (i * Math.PI) / 18;
    g.player.pitch = 0.55 * Math.sin(g.player.yaw);
    frame();
    if (i === 9) expect(camera.fov).toBeLessThan(120);
  }
  view.dispose();
});

it('keeps the torso sight line away from a piglin between the camera and player', () => {
  const { g, view, camera, frame } = cameraRig('nether');
  view.resize(1024, 768, 1);
  Object.assign(g.player, { x: -25.061, y: 46, z: 4.306, yaw: (5 * Math.PI) / 6, pitch: 0.1 });
  const mob = g.mobs.spawnMob('piglin', { x: -24.903, y: 46, z: 1.926 }, 'nether');
  const box = new THREE.Box3(
    new THREE.Vector3(mob.x - mob.radius, mob.y, mob.z - mob.radius),
    new THREE.Vector3(mob.x + mob.radius, mob.y + mob.height, mob.z + mob.radius)
  );
  frame();
  const pivot = g.model.root.children[0].getWorldPosition(new THREE.Vector3());
  const ray = new THREE.Ray(pivot, camera.position.clone().sub(pivot).normalize());
  const hit = ray.intersectBox(box, new THREE.Vector3());
  expect(hit && hit.distanceTo(pivot) < camera.position.distanceTo(pivot)).toBeFalsy();
  view.dispose();
});

it('keeps a view in a blind alley with only the opposite end open', () => {
  const { g, view, camera } = cameraRig();
  for (let x = -1; x <= 1; x++)
    for (let y = 85; y <= 87; y++)
      for (let z = -4; z <= 1; z++) if (x || y === 87 || z === 1) g.world.setBlock(x, y, z, B.STONE);
  for (const mode of ['third_back', 'third_front'] as const) {
    g.player.cameraMode = mode;
    for (let i = 0; i < 36; i++) {
      g.player.yaw = (i * Math.PI) / 18;
      g.render(1 / 60);
      camera.updateMatrixWorld();
      const pivot = g.model.root.children[0].getWorldPosition(new THREE.Vector3());
      expect(g.model.root.visible, mode + i).toBe(true);
      expect(
        pivot
          .project(camera)
          .toArray()
          .every((v) => Math.abs(v) < 1)
      ).toBe(true);
    }
  }
  view.dispose();
});

it('hits both close Endermen under the rear shoulder camera without mining the End stone', () => {
  const { g, view, camera, frame } = cameraRig('end');
  const p = g.player;
  Object.assign(p, { cameraMode: 'third_back', x: 0.5, y: 85, z: 0.5, pitch: 0, yaw: 0 });
  expect(g.held).toBe('netherite_sword');
  for (let x = -2; x <= 2; x++) for (let z = -3; z <= 0; z++) g.world.setBlock(x, 84, z, B.END_STONE);
  g.world.setBlock(0, 86, -5, B.END_STONE);
  frame();
  // Place the right torso exactly on the rendered center line, clear of the eye ray.
  const forward = camera.getWorldDirection(new THREE.Vector3());
  const body = camera.position.clone().addScaledVector(forward, (p.z - 1 - camera.position.z) / forward.z);
  expect(body.x - p.x).toBeGreaterThan(0.57);
  expect(body.y - p.y).toBeGreaterThan(1.5);
  expect(body.y - p.y).toBeLessThan(2.43);
  const left = g.mobs.spawnMob('enderman', { x: p.x - 0.8, y: p.y, z: p.z - 0.8 }, p.dimension);
  const right = g.mobs.spawnMob('enderman', { x: body.x, y: p.y, z: body.z }, p.dimension);
  frame();
  expect(Math.hypot(right.x - p.x, right.z - p.z)).toBeLessThanOrEqual(1.4);
  expect(g.aim().hit.blockId).toBe(B.END_STONE);
  expect(g.aim().mob?.id).toBe(right.id);
  const mine = vi.spyOn(g.farm, 'updateMining');
  g.tick(0, {}, true, true);
  expect(mine).not.toHaveBeenCalled();
  expect(g.progress).toBe(0);
  expect(g.world.getBlock(0, 86, -5)).toBe(B.END_STONE);
  for (const mob of [left, right]) {
    expect(mob.hp).toBe(32);
    expect(mob.vz).toBeLessThan(0);
    expect(mob.vy).toBeGreaterThan(0);
  }
  expect(left.vx).toBeLessThan(0);
  expect(right.vx).toBeGreaterThan(0);
  g.tick(0.05);
  expect(right.z).toBeLessThan(body.z);
  expect(left.z).toBeLessThan(p.z - 0.8);
  view.dispose();
});

it('reserves off-axis assist for the sword when a block is targeted', () => {
  const g = targetBlock(B.AIR);
  g.player.cameraMode = 'first_person';
  g.world.setBlock(0, 55, -4, B.STONE);
  const p = g.player;
  const m = g.mobs.spawnMob('piglin', { x: p.x + 1.5, y: p.y, z: p.z - 0.5 }, p.dimension);
  g.inv.hotbar[3] = { itemId: 'netherite_shovel', count: 1 };
  for (const slot of [1, 2, 3, 7]) {
    g.inv.selectSlot(slot);
    expect(g.aim().mob).toBeUndefined();
    g.tick(0, {}, true, true);
    expect(g.progress).toBeGreaterThan(0);
    expect(m.hp).toBe(m.maxHp);
    g.cancelAttack();
  }
  g.inv.selectSlot(0);
  expect(g.aim().mob?.id).toBe(m.id);
  for (let i = 0; i < 5; i++) g.tick(0.05);
  g.tick(0, {}, true, true);
  expect(m.hp).toBe(8);
  expect(g.progress).toBe(0);
});

it.each(['first_person', 'third_back', 'third_front'] as const)(
  'hits a centered mob at 4.2 m and at contact in %s',
  (mode) => {
    const { g, view } = cameraRig();
    const p = g.player;
    p.cameraMode = mode;
    const m = g.mobs.spawnMob('enderman', { x: p.x, y: p.y, z: p.z - 4.2 }, p.dimension);
    g.render(0.016);
    expect(g.aim().mob?.id).toBe(m.id);
    g.tick(0, {}, true, true);
    expect(m.hp).toBe(32);
    for (let i = 0; i < 5; i++) g.tick(0.05);
    m.z = p.z - 0.3;
    g.render(0.016);
    expect(g.aim().mob?.id).toBe(m.id);
    g.tick(0, {}, true, true);
    expect(m.hp).toBe(32);
    g.tick(0.011, {}, true, true);
    expect(m.hp).toBe(24);
    view.dispose();
  }
);

it.each(['villager', 'sheep', 'piglin'])('uses the rear crosshair to interact with a %s', (type) => {
  const { g, camera, view } = cameraRig();
  const p = g.player;
  p.cameraMode = 'third_back';
  const mob = g.mobs.spawnMob(type, { x: p.x + 1, y: p.y, z: p.z - 2 }, p.dimension);
  camera.position.set(mob.x, p.y + 2, p.z + 3);
  camera.lookAt(mob.x, p.y + mob.height * 0.65, mob.z);
  g.inv.hotbar[0] = { itemId: type === 'sheep' ? 'shears' : 'gold_ingot', count: 1 };
  expect(g.aim().mob?.id).toBe(mob.id);
  const trade = vi.fn();
  g.bus.on('villager:open_trade', trade);
  g.use();
  if (type === 'villager') expect(trade).toHaveBeenCalledTimes(1);
  if (type === 'sheep')
    expect(g.mobs.drops.listInDimension(p.dimension).some((d) => d.itemId === 'wool_white')).toBe(true);
  if (type === 'piglin') expect(mob.aiState).toBe('bartering');
  expect(mob.hp).toBe(mob.maxHp);
  view.dispose();
});

it('keeps the shoulder camera and its camera-only target stable for 60 frames', () => {
  const { g, view, camera, frame } = cameraRig('end');
  const p = g.player;
  Object.assign(p, { cameraMode: 'third_back', x: 0.5, y: 85, z: 0.5, pitch: 0, yaw: 0 });
  g.world.setBlock(0, 86, -5, B.END_STONE);
  frame();
  const dir = camera.getWorldDirection(new THREE.Vector3());
  const body = camera.position.clone().addScaledVector(dir, (p.z - 1 - camera.position.z) / dir.z);
  const mob = g.mobs.spawnMob('enderman', { x: body.x, y: p.y, z: body.z }, p.dimension);
  const position = camera.position.clone();
  for (let i = 0; i < 60; i++) {
    frame();
    expect(g.aim(true).mob).toBeUndefined();
    expect(g.aim().mob?.id).toBe(mob.id);
    expect(camera.position.distanceTo(position)).toBeLessThan(1e-9);
    expect(camera.getWorldDirection(new THREE.Vector3()).distanceTo(dir)).toBeLessThan(1e-9);
  }
  view.dispose();
});

it.each([1, 2, 7])('protects block targeting from a shoulder-only villager with slot %i', (slot) => {
  const { g, view, camera, frame } = cameraRig();
  const p = g.player;
  p.cameraMode = 'third_back';
  g.inv.selectSlot(slot);
  p.pitch = -0.26;
  g.world.setBlock(0, 85, -5, B.RED_BRICK);
  frame();
  const dir = camera.getWorldDirection(new THREE.Vector3());
  const body = camera.position.clone().addScaledVector(dir, (p.z - 0.7 - camera.position.z) / dir.z);
  const m = g.mobs.spawnMob('villager', { x: body.x, y: p.y, z: body.z }, p.dimension);
  frame();
  const { origin, dir: look } = g.aim();
  const cameraRay = { origin: camera.position, dir: camera.getWorldDirection(new THREE.Vector3()) };
  expect(g.mobs.combat.targetRays(origin, look, 4.2, cameraRay, false).mob?.id).toBe(m.id);
  expect(g.aim().hit.blockId).toBe(B.RED_BRICK);
  expect(g.aim().mob?.id).toBeUndefined();
  const trade = vi.fn();
  g.bus.on('villager:open_trade', trade);
  g.use();
  expect(trade).not.toHaveBeenCalled();
  g.tick(0, {}, true, true);
  expect(g.progress).toBeGreaterThan(0);
  expect(m.hp).toBe(m.maxHp);
  view.dispose();
});

it('follows up a sword sweep after knockback and never mines through a held attack', () => {
  const { g, view, frame } = cameraRig('end');
  const p = g.player;
  Object.assign(p, { cameraMode: 'third_back', x: 0.5, y: 85, z: 0.5, pitch: 0, yaw: 0 });
  for (let x = -5; x <= 5; x++) for (let z = -6; z <= 0; z++) g.world.setBlock(x, 84, z, B.END_STONE);
  g.world.setBlock(0, 86, -5, B.END_STONE);
  const mobs = [-0.78, 0.7].map((x) =>
    g.mobs.spawnMob('enderman', { x: p.x + x, y: p.y, z: p.z - 1 }, p.dimension)
  );
  frame();
  const mine = vi.spyOn(g.farm, 'updateMining');
  g.tick(0, {}, true, true);
  for (let i = 0; i < 5; i++) g.tick(0.05);
  g.tick(0.011, {}, true, true);
  expect(mobs.map((m) => m.hp)).toEqual([24, 24]);
  for (let i = 0; i < 60; i++) {
    g.tick(0.05, {}, true);
    g.render(0.05);
  }
  expect(mobs.every((m) => !m.alive)).toBe(true);
  expect(mine).not.toHaveBeenCalled();
  expect(g.world.getBlock(0, 86, -5)).toBe(B.END_STONE);
  g.tick(0.05);
  g.tick(0.05, {}, true, true);
  expect(mine).toHaveBeenCalledOnce();
  view.dispose();
});

it('does not turn a held pickaxe into an attack after a block breaks', () => {
  const g = targetBlock(B.RED_BRICK);
  const p = g.player;
  p.cameraMode = 'first_person';
  g.inv.selectSlot(1);
  const villager = g.mobs.spawnMob('villager', { x: p.x, y: p.y, z: p.z - 2 }, p.dimension);
  vi.spyOn(villager, 'update').mockImplementation(() => {});
  for (let i = 0; i < 30; i++) g.tick(0.05, {}, true, i === 0);
  expect(g.world.getBlock(0, 55, -1)).toBe(B.AIR);
  expect(g.aim().mob?.id).toBe(villager.id);
  expect(villager.hp).toBe(villager.maxHp);
  g.tick(0.05);
  g.tick(0.05, {}, true, true);
  expect(villager.hp).toBeLessThan(villager.maxHp);
});

it('refreshes combat HP and clears the HUD on the hit frame without a second trace', () => {
  const g = boot('end');
  const p = g.player;
  Object.assign(p, { x: 0.5, y: 85, z: 0.5, pitch: 0, yaw: 0, cameraMode: 'first_person' });
  const m = g.mobs.spawnMob('enderman', { x: p.x, y: p.y, z: p.z - 1 }, p.dimension);
  const hint = { hidden: true, textContent: '' };
  const toggle = vi.fn();
  vi.stubGlobal('document', {
    getElementById: (id: string) => (id === 'cross' ? { classList: { toggle } } : hint)
  });
  const hud = new Hud({ querySelector: () => ({}) } as unknown as HTMLElement);
  const trace = vi.spyOn(g, 'aim');
  hud.updateAim(g, false, g.tick(0, {}, true, true));
  expect(trace).toHaveBeenCalledOnce();
  expect(hint).toEqual({ hidden: false, textContent: '엔더맨 32/40' });
  expect(toggle).toHaveBeenLastCalledWith('combat', true);
  m.hp = 8;
  for (let i = 0; i < 6; i++) g.tick(0.05);
  hud.updateAim(g, true, g.tick(0, {}, true, true));
  expect(m.alive).toBe(false);
  expect(hint.hidden).toBe(true);
  expect(toggle).toHaveBeenLastCalledWith('combat', false);
});

it('reports the new shoulder crosshair to the HUD after the camera moves', () => {
  const { g, view, camera, frame } = cameraRig('end');
  const p = g.player;
  Object.assign(p, { cameraMode: 'third_back', x: 0.5, y: 85, z: 0.5, pitch: 0, yaw: 0 });
  g.world.setBlock(0, 86, -5, B.END_STONE);
  frame();
  const dir = camera.getWorldDirection(new THREE.Vector3());
  const body = camera.position.clone().addScaledVector(dir, (p.z - 1 - camera.position.z) / dir.z);
  const m = g.mobs.spawnMob('enderman', { x: body.x, y: p.y, z: body.z }, p.dimension);
  g.inv.hotbar[0] = { itemId: 'shears', count: 1 };
  camera.lookAt(p.x - 4, p.y, p.z);
  const before = g.tick(0);
  expect(before?.mob).toBeUndefined();
  const rendered = g.render(1 / 60, before);
  expect(rendered?.mob?.id).toBe(m.id);
  expect(rendered?.mob?.id).toBe(g.aim().mob?.id);
  view.dispose();
});

it('uses current torch light across a chunk seam before meshes rebuild', () => {
  const g = boot();
  const { world, mobs, player } = g;
  const x = 16,
    y = 92,
    z = 3;
  world.setBlock(x, y - 1, z, B.STONE);
  world.setBlock(x - 1, y, z, B.TORCH);
  world.addMarker({ type: 'mob_pack', x, y, z, data: { mobType: 'zombie' } });
  const atMarker = () => mobs.getMobsInRadius({ x: x + 0.5, y, z: z + 0.5 }, 0.1, 'overworld');
  expect(world.getLight(x, y, z).block).toBeGreaterThan(7);
  mobs.update(0, world, world.blocks, player, true);
  expect(atMarker()).toHaveLength(0);
  world.setBlock(x - 1, y, z, B.AIR);
  mobs.update(0, world, world.blocks, player, false);
  expect(atMarker()).toHaveLength(0);
  mobs.update(0, world, world.blocks, player, true);
  expect(atMarker().map((m) => m.type)).toEqual(['zombie']);
});

it('uses the bed interaction to skip to dawn, clear outdoor mobs and keep sheltered mobs', () => {
  const g = boot();
  const { world, player, mobs, farm, inv } = g;
  farm.time.setTimePreset('midnight');
  g.tick(0);
  const p = { x: 3.5, y: 75, z: 0.5 };
  const outside = ['zombie', 'skeleton', 'creeper'].map((type) => mobs.spawnMob(type, p, 'overworld'));
  const sheltered = mobs.spawnMob('skeleton', { ...p, x: 4.5 }, 'overworld');
  world.setBlock(4, 79, 0, B.STONE);
  world.setBlock(1, 54, 0, B.BED_FOOT);
  const slept = vi.fn();
  g.bus.on('player:slept', slept);
  expect(farm.interactBlock(world, player, inv, 1, 54, 0)).toBe(true);
  expect(slept).toHaveBeenCalledOnce();
  expect(farm.time.isNight()).toBe(false);
  expect(outside.every((m) => !m.alive)).toBe(true);
  expect(sheltered.alive).toBe(true);
});

it('shows current fire, evacuation and barter status in the aim hint', () => {
  const g = boot();
  const hint = { hidden: true, textContent: '' };
  vi.stubGlobal('document', {
    getElementById: (id: string) => (id === 'cross' ? { classList: { toggle: vi.fn() } } : hint)
  });
  const hud = new Hud({ querySelector: () => ({}) } as unknown as HTMLElement);
  const { mobs, world, player } = g;
  const pos = { x: 2.5, y: 64, z: 0.5 };
  world.setBlock(2, 63, 0, B.STONE);
  const zombie = mobs.spawnMob('zombie', pos, 'overworld');
  const villager = mobs.spawnMob('villager', pos, 'overworld');
  const piglin = mobs.spawnMob('piglin', { ...pos, x: 19.5 }, 'overworld');
  mobs.update(1.2, world, world.blocks, player, false);
  piglin.onInteract?.({ ...mobs.context(), heldItemId: 'gold_ingot', consumeItem: () => true });
  const aim = g.aim();
  hud.updateAim(g, false, { ...aim, mob: zombie });
  expect(hint.textContent).toContain('🔥 좀비 16/20');
  hud.updateAim(g, false, { ...aim, mob: villager });
  expect(hint.textContent).toContain('대피 중');
  expect(hint.textContent).not.toContain('거래');
  hud.updateAim(g, false, { ...aim, mob: piglin });
  expect(hint.textContent).toContain('교환 중');
});

it.each(['egg', 'rotten_flesh'])('renders a registered tile and round-trips a dropped %s', async (id) => {
  const g = boot();
  const { atlas } = g.content;
  expect(atlas.getTileUV(id)).not.toEqual(atlas.getTileUV('missing'));
  g.inv.selectSlot(0);
  g.inv.hotbar[0] = { itemId: id, count: 2 };
  g.drop();
  expect(g.inv.countItem(id)).toBe(1);
  const drop = g.mobs.drops.listInDimension('overworld').find((d) => d.itemId === id)!;
  expect(drop.count).toBe(1);
  Object.assign(g.player, { x: drop.x, z: drop.z });
  for (let i = 0; i < 20; i++) g.tick(0.05);
  expect(g.inv.countItem(id)).toBe(2);
  await g.save();
  const saved = await g.storage.loadWorld(g.slotId);
  const next = new GameApp(g.content, start, g.storage, saved!);
  sessions.push(next);
  expect(next.inv.countItem(id)).toBe(2);
  await g.storage.deleteWorld(g.slotId);
});

it('eats one piece of rotten flesh for a small hunger refill', () => {
  const g = boot();
  g.inv.selectSlot(0);
  g.inv.hotbar[0] = { itemId: 'rotten_flesh', count: 2 };
  g.player.hunger = 10;
  g.use();
  expect(g.player.hunger).toBe(12);
  expect(g.inv.countItem('rotten_flesh')).toBe(1);
});

it('reopens a world with mining progress and counts wool only when collected from sheep', async () => {
  const g = boot();
  const chop = (x: number) => {
    g.world.setBlock(x, 80, 0, B.OAK_LOG);
    g.farm.breakBlock(g.world, g.player, g.inv, x, 80, 0);
  };
  chop(1);
  chop(2);
  await g.save();
  const saved = await g.storage.loadWorld(g.slotId);
  const next = new GameApp(g.content, start, g.storage, saved!);
  sessions.push(next);
  expect(next.quests.getProgressSummary().count).toBe(2);
  const { world, farm, player, inv, mobs } = next;
  world.setBlock(3, 80, 0, B.BIRCH_LOG);
  farm.breakBlock(world, player, inv, 3, 80, 0);
  expect(player.xp).toBe(saved!.player.xp + 25);
  inv.selectSlot(0);
  inv.hotbar[0] = { itemId: 'crafting_table', count: 1 };
  expect(farm.placeBlock(world, player, inv, 2, 54, 0)).toBe(true);
  expect(next.quests.getCurrentQuest()?.id).toBe('wool');
  const sheep = mobs.spawnMob('sheep', { x: player.x, y: player.y, z: player.z }, 'overworld');
  sheep.onInteract?.({ ...mobs.context(), heldItemId: 'shears', consumeItem: () => true });
  for (let i = 0; i < 20; i++) next.tick(0.05);
  expect(next.snapshot().completedQuests).toEqual(['logs', 'table', 'wool']);
  expect(next.quests.getCurrentQuest()?.id).toBe('bed');
  await g.storage.deleteWorld(g.slotId);
});

it('rings the bell for villagers within 32 blocks in this dimension only', () => {
  const g = boot();
  const { world, farm, player, inv, mobs } = g;
  const villager = (x: number, dim = 'overworld') => mobs.spawnMob('villager', { x, y: 54, z: 1.5 }, dim);
  const near = villager(6.5),
    far = villager(34.5),
    other = villager(6.5, 'nether');
  const gold = vi.spyOn(mobs.particles, 'spawnBlockDebris');
  const messages: string[] = [];
  g.bus.on('toast:show', (e) => messages.push(e.text));
  world.setBlock(1, 54, 1, B.BELL);
  farm.interactBlock(world, player, inv, 1, 54, 1);
  for (let i = 0; i < 40; i++) g.tick(0.05);
  expect(near.aiState).toBe('gather');
  expect(near.x).toBeLessThan(3.1);
  expect(far.aiState).not.toBe('gather');
  expect(other.aiState).not.toBe('gather');
  expect(messages).toContain('마을 종이 울려 주민들이 광장으로 모였다.');
  expect(gold).toHaveBeenCalledWith(expect.objectContaining({ x: 1.5 }), '#ffda46', 30);
});

it('finds a safe chorus destination and retains the fruit if only hazards or blocked cells exist', () => {
  const g = boot();
  const { world, inv, player: p } = g;
  Object.assign(p, { x: 0.5, y: 105, z: 0.5, hunger: 11, vy: -5 });
  inv.hotbar[0] = { itemId: 'chorus_fruit', count: 1 };
  world.setBlock(5, 104, 0, B.MAGMA_BLOCK);
  world.setBlock(6, 104, 0, B.STONE);
  world.setBlock(6, 106, 0, B.LAVA);
  world.setBlock(4, 104, 0, B.STONE);
  world.setBlock(11, 104, 0, B.STONE);
  g.use();
  expect(p.x).toBe(0.5);
  expect(inv.countItem('chorus_fruit')).toBe(1);
  const effects = vi.spyOn(g.mobs.particles, 'spawnBlockDebris');
  const sounds: string[] = [];
  g.bus.on('sound:play', (e) => sounds.push(e.kind));
  world.setBlock(9, 104, 0, B.STONE);
  g.use();
  expect(p).toMatchObject({ x: 9.5, y: 105, z: 0.5, vy: 0, hunger: 15, onGround: true });
  expect(inv.countItem('chorus_fruit')).toBe(0);
  expect(effects).toHaveBeenCalledTimes(2);
  expect(sounds).toContain('enderman_teleport');
});

it('applies immediate healing, half damage and twelve seconds of regeneration across reload', () => {
  const g = boot();
  g.inv.selectSlot(5);
  g.player.hp = 2;
  g.use();
  expect(g.player.hp).toBe(10);
  expect(g.regenTimer).toBe(12);
  for (let i = 0; i < 20; i++) g.tick(0.05);
  expect(g.player.hp).toBe(11);
  const next = new GameApp(g.content, start, g.storage, g.snapshot());
  sessions.push(next);
  expect(next.regenTimer).toBeCloseTo(11);
  const p = next.player;
  next.mobs.context().damagePlayer(4, 'test');
  const protectedDamage = 11 - p.hp;
  expect(protectedDamage).toBeGreaterThan(0);
  for (let i = 0; i < 220; i++) next.tick(0.05);
  expect(next.regenTimer).toBe(0);
  expect(p.hp).toBe(p.maxHp);
  next.mobs.context().damagePlayer(4, 'test');
  expect(p.maxHp - p.hp).toBeCloseTo(protectedDamage * 2);
  const after = p.hp;
  for (let i = 0; i < 30; i++) next.tick(0.05);
  expect(p.hp).toBe(after);
});

it('matches note particles and names to eight pitches from manual and powered notes', () => {
  const g = boot();
  const { world, farm, inv, player } = g;
  const notes = vi.spyOn(g.mobs.particles, 'spawnNote');
  const labels: string[] = [];
  g.bus.on('toast:show', (e) => labels.push(e.text));
  world.setBlock(1, 54, 1, B.NOTE_BLOCK);
  world.setBlock(1, 54, 2, B.LEVER);
  farm.interactBlock(world, player, inv, 1, 54, 2);
  for (let i = 0; i < 7; i++) farm.interactBlock(world, player, inv, 1, 54, 1);
  expect(labels.filter((text) => text.includes('신호를 보내요'))).toHaveLength(1);
  expect(labels.filter((text) => text.startsWith('♪ '))).toEqual(['도', '레', '미', '파', '솔', '라', '시', '높은 도'].map((n) => '♪ ' + n));
  expect(new Set(notes.mock.calls.map((call) => call[1])).size).toBe(8);
});

it('credits a rocket flight through a previously cleared ring without duplicating the ring bonus', () => {
  const first = boot();
  const save = first.snapshot();
  const ring = first.world.getMarkers('sky_ring')[0];
  save.completedQuests = QUESTS.slice(0, 8).map((q) => q.id);
  save.rings = [ring.id];
  const g = new GameApp(first.content, start, first.storage, save);
  sessions.push(g);
  Object.assign(g.player, {
    x: ring.x + 0.5,
    y: ring.y,
    z: ring.z + 0.4,
    yaw: Math.PI,
    pitch: 0,
    onGround: false,
    vz: 15
  });
  g.rocket();
  g.tick(0.03);
  expect(g.quests.getCurrentQuest()?.id).toBe('circuit');
  expect(g.player.xp).toBe(save.player.xp + QUESTS[8].xp);
  expect(g.rings.size).toBe(1);
});

it('continues from the dragon through the ocean and expedition to the final fireball', async () => {
  const first = boot('nether');
  const save = first.snapshot();
  save.completedQuests = QUESTS.slice(0, 13).map((q) => q.id);
  const g = new GameApp(first.content, start, first.storage, save);
  sessions.push(g);
  const { x, y, z } = g.player;
  g.world.addMarker({ type: 'star_seed', x, y: y + 0.65, z });
  g.tick(0.02);
  expect(g.quests.getCurrentQuest()?.id).toBe('dragon');
  g.warp('end_central_island');
  const mobs = g.mobs.listInDimension('end');
  const crystal = mobs.find((m) => m.type === 'end_crystal')!;
  g.mobs.damageMob(crystal, 10, 'arrow');
  expect(g.quests.getProgressSummary().count).toBe(1);
  g.mobs.damageMob(
    mobs.find((m) => m.type === 'ender_dragon')!,
    1000
  );
  expect(STORY_CHAPTERS).toHaveLength(7);
  expect(g.quests.getProgressSummary()).toMatchObject({ completed: 15, total: 24 });
  expect(g.quests.getCurrentQuest()?.id).toBe('ocean_visit');
  g.warp('warm_coral_ocean');
  Object.assign(g.player, { y: 37, z: -130.5 });
  g.tick(0.05);
  expect(g.quests.getCurrentQuest()?.id).toBe('guardian_slay');
  const guardian = g.mobs.listInDimension('overworld').find(m => m.type === 'guardian')!;
  g.mobs.damageMob(guardian, 100);
  for (const id of ['frozen_peaks', 'desert_pyramid', 'cherry_grove']) g.warp(id);
  expect(g.quests.getCurrentQuest()?.id).toBe('potion_craft');
  g.inv.addItem('ink_sac');
  g.inv.addItem('glass', 2);
  expect(g.crafting.craft('night_vision_potion', g.inv, false)).toBe(true);
  g.warp('soul_sand_valley');
  expect(g.quests.getCurrentQuest()?.id).toBe('ghast_deflect');
  reflectAtBlock(g);
  expect(g.quests.getProgressSummary()).toMatchObject({ completed: 24, total: 24, percent: 100 });
  await g.save();
  const stored = await g.storage.loadWorld(g.slotId);
  expect(stored?.completedQuests).toEqual(QUESTS.map((q) => q.id));
  expect(stored?.dragonDefeated).toBe(true);
  const restored = new GameApp(g.content, start, g.storage, stored!);
  sessions.push(restored);
  expect(restored.quests.getProgressSummary()).toEqual(g.quests.getProgressSummary());
  expect(restored.achievements.getSummary()).toEqual(g.achievements.getSummary());
  await g.storage.deleteWorld(g.slotId);
});

it('rejects chorus destinations below the End rescue limit and returns from the void between islands', () => {
  const g = boot();
  g.travel('end');
  const { player: p, inv, world: w } = g;
  const y = w.voidRescueY + 1;
  Object.assign(p, { x: 80.5, y, z: 0.5, pitch: 0, yaw: 0 });
  w.ensureChunksAround(p.x, p.z, 1);
  w.setBlock(80, y - 1, 0, B.END_STONE);
  w.setBlock(86, y - 3, 0, B.END_STONE);
  inv.hotbar[0] = { itemId: 'chorus_fruit', count: 1 };
  g.use();
  expect(inv.countItem('chorus_fruit')).toBe(1);
  expect(p.x).toBe(80.5);
  p.x = 83.5;
  p.y = y - 2;
  expect(w.getSurfaceY(p.x, p.z)).toBeLessThan(0);
  g.tick(0.02);
  expect(p.dimension).toBe('end');
  expect(Math.hypot(p.x, p.z)).toBeLessThan(52);
  expect(p.y).toBeGreaterThan(w.voidRescueY);
  expect(w.blocks.isSolid(w.getBlock(p.x, p.y - 1, p.z))).toBe(true);
  expect(w.getBlock(p.x, p.y, p.z)).toBe(B.AIR);
});

it('halves contact damage during the golden shield and ends protection on respawn', () => {
  const g = boot();
  const p = g.player;
  g.world.setBlock(p.x, p.y - 1, p.z, B.MAGMA_BLOCK);
  g.tick(0.05);
  const damage = p.maxHp - p.hp;
  expect(damage).toBeGreaterThan(0);
  g.inv.selectSlot(5);
  g.use();
  p.hurtCooldown = 0;
  g.tick(0.05);
  expect(p.maxHp - p.hp).toBeCloseTo(damage / 2);
  p.hp = 0;
  g.tick(0.05);
  expect(g.regenTimer).toBe(0);
});

function reflectAtBlock(g: GameApp) {
  const { player: p, world: w } = g;
  const x = Math.floor(p.x), z = Math.floor(p.z);
  Object.assign(p, { x: x + 0.5, y: 79, z: z + 0.5, yaw: 0, pitch: 0, vx: 0, vy: 0, vz: 0 });
  w.setBlock(x, 78, z, B.STONE);
  for (let i = 0; i < 4; i++) {
    w.setBlock(x, 79, z - i, B.AIR);
    w.setBlock(x, 80, z - i, B.AIR);
  }
  w.setBlock(x, 80, z - 4, B.STONE);
  g.inv.selectSlot(1);
  expect(g.aim().hit.blockId).toBe(B.STONE);
  // An attack already in progress must not delay reflection until the next swing.
  g.tick(0.02, {}, true, true);
  expect(g.progress).toBeGreaterThan(0);
  const { origin, dir } = g.aim();
  const reflected = vi.fn();
  g.bus.on('ghast:deflected', reflected);
  g.mobs.combat.shoot('fireball', origin.clone().addScaledVector(dir, 2), origin, 8, 'ghast');
  g.tick(0.02, {}, true);
  expect(reflected).toHaveBeenCalledOnce();
  expect(g.progress).toBe(0);
  expect(w.getBlock(x, 80, z - 4)).toBe(B.STONE);
}

it('starts on the pier, sails, dives on hard, drinks and dashes with the trident', async () => {
  const g = boot('end', { preset: 'ocean', difficulty: 'hard', keepInventory: false });
  const { player: p, inv, world } = g;
  expect(g.biome.id).toBe('warm_coral_ocean');
  expect(p).toMatchObject({ dimension: 'overworld', playPreset: 'ocean', difficulty: 'hard', y: 44 });
  expect(world.getBlock(p.x, p.y - 1, p.z)).toBe(B.OAK_PLANKS);
  expect(world.getMarkers('ocean_monument').length).toBeGreaterThan(0);
  expect(g.mobs.listInDimension('overworld').some(m => m.type === 'guardian')).toBe(true);
  expect(inv.countItem('sea_lantern')).toBe(16);
  expect(p.equipment.helmet).toBe('turtle_helmet');
  expect(g.held).toBe('trident');
  const thrown = vi.spyOn(g.mobs.combat, 'throwTrident');
  g.use();
  expect(thrown).toHaveBeenCalledOnce();
  const boat: boolean[] = [];
  g.bus.on('boat:toggled', e => boat.push(e.inBoat));
  Object.assign(p, { y: 42, z: -130.5 });
  g.tick(0.05);
  inv.selectSlot(1);
  g.use();
  g.tick(0.05);
  expect(p.inBoat).toBe(true);
  g.use();
  expect(boat).toEqual([true, false]);
  Object.assign(p, { y: 37, vy: 0 });
  g.tick(0.05);
  expect(p.submerged).toBe(true);
  expect(p.oxygen).toBeCloseTo(20 - 0.05 * 1.35 / 3, 6);
  const oxygen = p.oxygen;
  inv.selectSlot(2);
  const before = p.xp;
  const notices: string[] = [];
  g.bus.on('toast:show', e => { if (e.tone === 'epic') notices.push(e.text); });
  g.use();
  expect(p.waterBreathingTimer).toBe(90);
  expect(inv.countItem('water_breathing_potion')).toBe(5);
  expect(p.xp).toBe(before + 40);
  expect(notices[0]).toContain('물속의 숨');
  g.tick(0.05);
  expect(p.oxygen).toBe(oxygen);
  inv.selectSlot(3);
  g.use();
  expect(p.nightVisionTimer).toBe(90);
  inv.selectSlot(0);
  g.use();
  expect(p.vz).toBeLessThan(-30);
  expect(thrown).toHaveBeenCalledOnce();
  expect(g.snapshot().achievements).toEqual(expect.arrayContaining(['coral', 'sail', 'diver', 'riptide']));
  g.weather.setWeather('storm');
  await g.save();
  const reload = new GameApp(g.content, start, g.storage, (await g.storage.loadWorld(g.slotId))!);
  sessions.push(reload);
  expect(reload.player).toMatchObject({
    playPreset: 'ocean', keepInventory: false, difficulty: 'hard', oxygen, nightVisionTimer: 90, xp: p.xp
  });
  expect(reload.effectiveWeather).toBe('storm');
  expect(reload.achievements.getSummary()).toEqual(g.achievements.getSummary());
  reload.inv.selectSlot(2);
  reload.use();
  expect(reload.player.xp).toBe(p.xp);
  await g.storage.deleteWorld(g.slotId);
});

it('applies each brush and undoes both direct and Shift blueprint placement', () => {
  const g = boot('overworld', { preset: 'builder' });
  expect(g.player).toMatchObject({ gameMode: 'creative', difficulty: 'peaceful' });
  expect(g.held).toBe('builder_wand');
  Object.assign(g.player, { y: 80, yaw: 0, pitch: 0 });
  g.world.setBlock(0, 81, -5, B.STONE);
  for (const mode of ['single', 'floor_3x3', 'wall_3x3'] as const) {
    g.builder.brush = mode;
    expect(g.use()).toBe(mode === 'single' ? 1 : 9);
    expect(g.world.getBlock(0, 81, -4)).toBe(B.OAK_PLANKS);
    if (mode === 'floor_3x3') expect(g.world.getBlock(1, 81, -3)).toBe(B.OAK_PLANKS);
    if (mode === 'wall_3x3') expect(g.world.getBlock(-1, 83, -4)).toBe(B.OAK_PLANKS);
    expect(g.undoBuild()).toBe(true);
    expect(g.world.getBlock(0, 81, -4)).toBe(B.AIR);
  }
  g.builder.blueprint = 'lighthouse';
  g.use(true);
  expect(g.world.getBlock(0, 90, -4)).toBe(B.GLOWSTONE);
  expect(g.snapshot().achievements).toContain('lighthouse');
  expect(g.undoBuild()).toBe(true);
  expect(g.world.getBlock(0, 90, -4)).toBe(B.AIR);
  g.builder.blueprint = 'bridge';
  g.stampSelectedBlueprint();
  expect(g.world.getBlock(1, 82, -4)).toBe(B.OAK_FENCE);
  expect(g.undoBuild()).toBe(true);
  expect(g.undoBuild()).toBe(false);
});

it.each(['overworld', 'nether'])('equips boss rush when requested from %s', dimension => {
  const g = boot(dimension, { preset: 'boss_rush', difficulty: 'hard' });
  expect(g.player.dimension).toBe(dimension === 'nether' ? 'nether' : 'end');
  if (dimension !== 'nether') expect(g.boss?.visible).toBe(true);
  expect(g.held).toBe('netherite_sword');
  for (const slot of ['helmet', 'chestplate', 'leggings', 'boots'] as const)
    expect(g.player.equipment[slot]).toBe('netherite_' + slot);
  expect(g.inv.countItem('arrow')).toBe(64);
  g.inv.selectSlot(5);
  g.use();
  expect(g.player.fireResistanceTimer).toBe(90);
  g.inv.selectSlot(6);
  g.use();
  expect(g.player.speedTimer).toBe(60);
  g.player.keepInventory = false;
  g.player.hp = 0;
  g.tick(0.02);
  expect(g.inv.countItem('arrow')).toBe(0);
  expect(g.player.equipment.helmet).toBeNull();
  expect(g.mobs.drops.listInDimension(g.player.dimension).some(d => d.itemId === 'netherite_helmet')).toBe(true);
});

it('switches precipitation, dashes in rain and storms, and consumes a snowball', () => {
  const g = boot('overworld', { preset: 'ocean' });
  const changed: string[] = [];
  g.bus.on('weather:changed', ({ weather }) => changed.push(weather));
  const dash = vi.fn();
  g.bus.on('trident:riptide', dash);
  for (const weather of ['rain', 'storm', 'snow', 'clear'] as const) {
    g.weather.setWeather(weather);
    expect(g.effectiveWeather).toBe(weather);
    g.use();
  }
  expect(changed).toEqual(['rain', 'storm', 'snow', 'clear']);
  expect(dash).toHaveBeenCalledTimes(2);
  g.inv.hotbar[0] = { itemId: 'snowball', count: 2 };
  const snow = vi.spyOn(g.mobs.combat, 'throwSnowball');
  g.use();
  expect(snow).toHaveBeenCalledOnce();
  expect(g.inv.countItem('snowball')).toBe(1);
});

it('restores all 28 achievements after reflection with no duplicate XP on reload', async () => {
  const g = boot();
  const earned = ACHIEVEMENTS.filter(a => a.id !== 'deflect' && a.id !== 'all').map(a => a.id);
  g.achievements.restore({ achievements: earned });
  const xp = g.player.xp;
  reflectAtBlock(g);
  expect(g.player.xp).toBe(xp + 300);
  expect(g.achievements.getSummary()).toMatchObject({ total: 28, unlocked: 28, percent: 100 });
  await g.save();
  const reload = new GameApp(g.content, start, g.storage, (await g.storage.loadWorld(g.slotId))!);
  sessions.push(reload);
  reload.tick(0.02);
  expect(reload.achievements.getSummary()).toEqual(g.achievements.getSummary());
  expect(reload.player.xp).toBe(g.player.xp);
  await g.storage.deleteWorld(g.slotId);
});

it('passes local weather, immersion and night vision from simulation to the scene', () => {
  const { g, view } = cameraRig();
  const draw = vi.spyOn(view, 'update');
  const update = vi.spyOn(g.weather, 'update');
  g.weather.setWeather('rain');
  g.world.setBlock(0, 86, 0, B.WATER);
  g.inv.hotbar[0] = { itemId: 'night_vision_potion', count: 1 };
  g.use();
  g.render(0.02, g.tick(0.02));
  expect(update).toHaveBeenCalledWith(0.02, g.biome);
  expect(draw.mock.calls.at(-1)?.[4]).toEqual({ weather: 'rain', submerged: true, nightVision: true });
  g.world.setBlock(0, 86, 0, B.AIR);
  g.player.nightVisionTimer = 0.01;
  g.render(0.02, g.tick(0.02));
  expect(draw.mock.calls.at(-1)?.[4]).toEqual({ weather: 'rain', submerged: false, nightVision: false });
});

it('requires water before awarding the sailing achievement', () => {
  const g = boot('overworld', { preset: 'ocean' });
  g.inv.selectSlot(1);
  const toggle = vi.fn();
  g.bus.on('boat:toggled', toggle);
  g.use();
  expect(toggle).not.toHaveBeenCalled();
  expect(g.snapshot().achievements).not.toContain('sail');
  expect(g.player.inBoat).toBe(false);
});

it('does not grant XP for sunlight kills or kills in another dimension', () => {
  const g = boot('overworld', { difficulty: 'hard' });
  const xp = g.player.xp;
  const death = { mobType: 'sheep', x: 0, y: 55, z: 0, dimension: 'overworld' };
  g.bus.emit('mob:killed', { ...death, byPlayer: false });
  g.bus.emit('mob:killed', { ...death, dimension: 'nether', byPlayer: true });
  expect(g.player.xp).toBe(xp);
  g.bus.emit('mob:killed', { ...death, byPlayer: true });
  expect(g.player.xp).toBe(xp + 4.5);
});

it('faces the fossil arch on arrival in the soul sand valley', () => {
  const g = boot();
  g.warp('soul_sand_valley');
  const [arch] = g.world.getMarkers('soul_fossil');
  const sight = new THREE.Vector3(arch.x + 0.5, arch.y + 5, arch.z + 0.5)
    .sub(g.controller.getEyePosition()).normalize();
  expect(g.controller.getLookDirection().dot(sight)).toBeGreaterThan(0.98);
});

it('rejects a brush or blueprint that would trap the player without partial edits', () => {
  const g = boot('overworld', { preset: 'builder' });
  Object.assign(g.player, { y: 80, yaw: 0, pitch: 0 });
  g.world.setBlock(0, 81, -2, B.STONE);
  g.builder.brush = 'floor_3x3';
  g.use();
  expect(g.world.getBlock(0, 81, 0)).toBe(B.AIR);
  expect(g.world.getBlock(1, 81, -1)).toBe(B.AIR);
  g.stampSelectedBlueprint();
  expect(g.world.getBlock(0, 81, 0)).toBe(B.AIR);
  expect(g.undoBuild()).toBe(false);
});

it('applies cactus damage on side contact without entering the solid block', () => {
  const g = boot();
  const { player: p, world: w } = g;
  Object.assign(p, { x: 0.5, y: 80, z: 0.5, yaw: 0 });
  w.setBlock(0, 79, 0, B.SAND);
  w.setBlock(0, 80, -1, w.blocks.resolveId('cactus_block'));
  for (let i = 0; i < 20; i++) g.controller.update(1 / 60, { forward: 1 });
  expect(p.z).toBeCloseTo(0.295, 3);
  expect(p.hp).toBeLessThan(p.maxHp);
});

it('keeps the full bridge beyond the player and delays undo until its old cells are clear', () => {
  const g = boot('overworld', { preset: 'builder' });
  Object.assign(g.player, { y: 80, yaw: 0, pitch: 0 });
  g.world.setBlock(0, 81, -5, B.STONE);
  g.builder.blueprint = 'bridge';
  expect(g.stampSelectedBlueprint()).toBe(45);
  expect(g.world.getBlock(0, 81, 0)).toBe(B.AIR);
  for (let z = -9; z < 0; z++) expect(g.world.getBlock(0, 81, z)).toBe(B.OAK_PLANKS);
  g.world.setBlock(0, 81, -5, B.AIR);
  g.player.z = -4.5;
  expect(g.undoBuild()).toBe(false);
  g.player.z = 0.5;
  expect(g.undoBuild()).toBe(true);
  expect(g.world.getBlock(0, 81, -5)).toBe(B.STONE);
});

it('uses the landmark climate across the whole reef, oasis and ice field without changing terrain noise', () => {
  const g = boot('overworld', { preset: 'ocean' });
  const w = g.world;
  expect(w.getBiomeAt(-119.5, -135.5).id).toBe('warm_coral_ocean');
  expect(w.getBiomeAt(-103.5, -119.5).id).toBe('warm_coral_ocean');
  expect(w.getBiomeAt(197, -116).id).toBe('desert_pyramid');
  expect(w.getBiomeAt(-165, 135).id).toBe('frozen_peaks');
  expect(w.getBiomeAt(200, 105).id).toBe('cherry_grove');
  expect(g.content.biomes.pickBiomeAt('overworld', -119.5, -135.5, w.seed).id).toBe('oak_birch_forest');
  g.weather.setWeather('rain');
  expect(g.weather.getEffectiveWeather(w.getBiomeAt(-165, 135))).toBe('snow');
  expect(g.weather.getEffectiveWeather(w.getBiomeAt(197, -116))).toBe('clear');
});
