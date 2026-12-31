import { SceneManager } from '../src/engine/sceneManager';
import { raycastVoxel } from '../src/engine/raycaster';
import { it, expect, afterEach, vi } from 'vitest';
import { Controls } from '../src/ui/controls';
import type { Hud } from '../src/ui/hud';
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
function boot(dimension = 'overworld') {
  const g = new GameApp(new GameContent(), { ...start, dimension });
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
it('derives all explorer tabs from discovery and includes a tenth plugin', () => {
  const c = new GameContent();
  const list = () => explorer(c).flatMap((d) => d.biomes);
  expect(list()).toHaveLength(9);
  c.biomes.register({ ...list()[0], id: 'dk_test', name: '테스트 숲' });
  expect(list()).toHaveLength(10);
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
  expect(p.xp).toBe(10);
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
      if (n === 1 || n === 5) expect(g.model.root.visible).toBe(false);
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
