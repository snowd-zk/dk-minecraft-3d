import type { DimensionId, MobTypeId, Vec3 } from '../core/contracts';
import type { MobData, MobDefinition, MobFactory } from './mobTypes';
import { PassiveAnimal, animals } from './mobs/passiveAnimals';
import { Villager } from './mobs/villager';
import { Piglin } from './mobs/piglin';
import { MagmaCube } from './mobs/magmaCube';
import { Enderman } from './mobs/enderman';
import { EndCrystalEntity, EnderDragonEntity } from './mobs/enderDragon';
import { LanternTail, NightMonster } from './mobs/hostileOverworld';
import { TropicalFish, Squid, Guardian, PolarBear, SnowGolem, Bee, Ghast } from './mobs/biomeMobs';

export class MobRegistry {
  private entries = new Map<MobTypeId, MobDefinition>();
  register(def: MobDefinition) {
    if (this.entries.has(def.type)) throw new Error('Duplicate mob: ' + def.type);
    this.entries.set(def.type, def);
  }
  get(type: MobTypeId) {
    return this.entries.get(type);
  }
  listAll() {
    return Array.from(this.entries.values());
  }
  create(type: MobTypeId, pos: Vec3, dimension: DimensionId, data?: MobData) {
    const def = this.get(type);
    if (!def) throw new Error('Unknown mob: ' + type);
    return def.create(pos, dimension, data);
  }
}
export function registerDefaultMobs(registry: MobRegistry) {
  function add(type: string, name: string, hostile: boolean, create: MobFactory, spawnInPeaceful = !hostile) {
    registry.register({ type, name, hostile, spawnInPeaceful, create });
  }
  for (const type of Object.keys(animals) as (keyof typeof animals)[])
    add(type, animals[type].name, false, (p, d, data) => new PassiveAnimal(type, p, d, data));
  add('villager', '마을 주민', false, (p, d, data) => new Villager(p, d, data));
  add('piglin', '피글린', true, (p, d, data) => new Piglin(p, d, data));
  add('magma_cube', '마그마 큐브', true, (p, d, data) => new MagmaCube(p, d, data));
  add('enderman', '엔더맨', true, (p, d) => new Enderman(p, d));
  add('end_crystal', '엔드 수정', false, (p, d) => new EndCrystalEntity(p, d));
  add('ender_dragon', '엔더드래곤', true, (p, d, data) => new EnderDragonEntity(p, d, data), true);
  add('lanterntail', '등불꼬리', false, (p, d) => new LanternTail(p, d));
  add('zombie', '좀비', true, (p, d) => new NightMonster('zombie', p, d));
  add('skeleton', '스켈레톤', true, (p, d) => new NightMonster('skeleton', p, d));
  add('creeper', '크리퍼', true, (p, d) => new NightMonster('creeper', p, d));
  add('tropical_fish', '열대어', false, (p, d) => new TropicalFish(p, d));
  add('squid', '오징어', false, (p, d) => new Squid(p, d));
  add('guardian', '가디언', true, (p, d) => new Guardian(p, d));
  add('polar_bear', '북극곰', false, (p, d, data) => new PolarBear(p, d, data));
  add('snow_golem', '스노우 골렘', false, (p, d) => new SnowGolem(p, d));
  add('bee', '꿀벌', false, (p, d) => new Bee(p, d));
  add('ghast', '가스트', true, (p, d) => new Ghast(p, d));
  return registry;
}
