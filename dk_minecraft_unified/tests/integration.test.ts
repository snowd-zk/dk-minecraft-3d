import { it, expect, afterEach } from 'vitest';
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
  for (const g of sessions.splice(0)) g.dispose();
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
