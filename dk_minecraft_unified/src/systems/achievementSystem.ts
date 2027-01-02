import { CORE_BLOCKS as B, type EventBus, type PlayerState, type WorldSaveSnapshot } from '../core/contracts';

export type AchievementTier = 'bronze' | 'silver' | 'gold' | 'legendary';
export type AchievementCategory = 'explore' | 'ocean' | 'combat' | 'builder' | 'master';
const rewards: Record<AchievementTier, number> = { bronze: 20, silver: 40, gold: 75, legendary: 150 };
function achievement<T extends string>(
  id: T,
  category: AchievementCategory,
  tier: AchievementTier,
  title: string,
  description: string,
  goal = 1
) {
  return { id, category, tier, title, description, goal, xp: rewards[tier] };
}
export const ACHIEVEMENTS = [
  achievement('first_steps', 'explore', 'bronze', '지도 펼치기', '바이옴에 첫발을 디뎌 보세요.'),
  achievement('frozen', 'explore', 'silver', '눈길 탐험가', '눈 덮인 산에 도착하세요.'),
  achievement('desert', 'explore', 'silver', '모래의 길', '사막을 찾아가세요.'),
  achievement('cherry', 'explore', 'bronze', '분홍빛 봄', '벚꽃 숲을 방문하세요.'),
  achievement('nether', 'explore', 'silver', '불길 너머', '네더로 이동하세요.'),
  achievement('soul', 'explore', 'gold', '골짜기의 메아리', '영혼 모래 골짜기를 방문하세요.'),
  achievement('coral', 'ocean', 'bronze', '산호 정원', '산호초 바다를 찾아가세요.'),
  achievement('sail', 'ocean', 'bronze', '첫 항해', '보트에 탑승하세요.'),
  achievement('diver', 'ocean', 'silver', '물속의 숨', '수중 호흡 물약을 마시세요.'),
  achievement('riptide', 'ocean', 'gold', '파도 타기', '삼지창으로 급류 돌진을 하세요.'),
  achievement('guardian', 'ocean', 'gold', '신전의 비밀', '가디언을 처치하세요.'),
  achievement('zombie', 'combat', 'bronze', '밤의 파수꾼', '좀비를 처치하세요.'),
  achievement('skeleton', 'combat', 'silver', '화살을 피해서', '스켈레톤 3마리를 처치하세요.', 3),
  achievement('magma_cube', 'combat', 'silver', '불씨 사냥꾼', '마그마 큐브 3마리를 처치하세요.', 3),
  achievement('enderman', 'combat', 'gold', '순간 이동의 달인', '엔더맨을 처치하세요.'),
  achievement('ghast', 'combat', 'gold', '하늘의 수호자', '가스트를 처치하세요.'),
  achievement('deflect', 'combat', 'legendary', '되돌아간 불꽃', '다가오는 화염구를 반사하세요.'),
  achievement('dragon', 'combat', 'legendary', '별 지도의 영웅', '드래곤을 쓰러뜨리세요.'),
  achievement('foundation', 'builder', 'bronze', '첫 주춧돌', '블록을 설치하세요.'),
  achievement('architect', 'builder', 'gold', '마을 건축가', '블록 100개를 설치하세요.', 100),
  achievement('blueprint', 'builder', 'silver', '설계도 펼치기', '설계도로 건물을 지으세요.'),
  achievement('lighthouse', 'builder', 'gold', '뱃길을 밝히는 빛', '등대를 지으세요.'),
  achievement('engineer', 'builder', 'silver', '신호를 보내요', '장치를 5번 작동하세요.', 5),
  achievement('smith', 'master', 'silver', '대장장이', '화로에서 아이템 5개를 제련하세요.', 5),
  achievement('brewer', 'master', 'silver', '물약 연구가', '물약을 조합하세요.'),
  achievement('trident', 'master', 'gold', '바다의 무기', '삼지창을 제작하세요.'),
  achievement('pilot', 'master', 'gold', '별빛 비행사', '로켓으로 링을 3회 통과하세요.', 3),
  achievement('all', 'master', 'legendary', '일곱 장의 전설', '나머지 업적을 모두 달성하세요.', 27)
] as const;
type Id = (typeof ACHIEVEMENTS)[number]['id'];
type Save = Pick<WorldSaveSnapshot, 'achievements' | 'stats'>;
const titles = ['새싹 탐험가', '길잡이', '개척자', '원정대장', '별빛 영웅', '전설의 모험가'];
const killIds = new Set<string>(['zombie', 'skeleton', 'magma_cube', 'enderman', 'ghast', 'guardian']);
export class AchievementSystem {
  private earned = new Set<Id>();
  private progress: Partial<Record<Id, number>> = {};
  private bus?: EventBus;
  private off: (() => void)[] = [];
  constructor(private player?: Pick<PlayerState, 'xp' | 'level'>) {}
  private add(id: Id, n = 1) {
    if (this.earned.has(id) || !Number.isSafeInteger(n) || n <= 0) return;
    const def = ACHIEVEMENTS.find((a) => a.id === id)!;
    const count = Math.min(def.goal, (this.progress[id] ?? 0) + n);
    this.progress[id] = count;
    if (count < def.goal) return;
    this.earned.add(id);
    if (this.player) {
      this.player.xp += def.xp;
      this.player.level = Math.floor(this.player.xp / 100);
    }
    this.bus?.emit('achievement:unlocked', { id, title: def.title, tier: def.tier, xp: def.xp });
    if (id !== 'all') this.add('all');
  }
  bind(bus: EventBus) {
    this.dispose();
    this.bus = bus;
    this.off = [
      bus.on('biome:entered', ({ biome }) => {
        this.add('first_steps');
        const id = biome.id;
        if (/frozen|snow/.test(id)) this.add('frozen');
        if (id.includes('desert')) this.add('desert');
        if (id.includes('cherry')) this.add('cherry');
        if (id.includes('soul') && id.includes('valley')) this.add('soul');
        if (/coral|ocean/.test(id)) this.add('coral');
      }),
      bus.on('dimension:changed', ({ to }) => {
        if (to === 'nether') this.add('nether');
      }),
      bus.on('boat:toggled', ({ inBoat }) => {
        if (inBoat) this.add('sail');
      }),
      bus.on('potion:drank', ({ itemId }) => {
        if (itemId === 'water_breathing_potion') this.add('diver');
      }),
      bus.on('trident:riptide', () => this.add('riptide')),
      bus.on('mob:killed', ({ mobType, byPlayer }) => {
        if (byPlayer !== false && killIds.has(mobType)) this.add(mobType as Id);
      }),
      bus.on('ghast:deflected', () => this.add('deflect')),
      bus.on('dragon:defeated', () => this.add('dragon')),
      bus.on('block:placed', ({ blockId }) => {
        if (blockId === B.AIR) return;
        this.add('foundation');
        this.add('architect');
      }),
      bus.on('builder:stamped', ({ blueprint, blocks }) => {
        if (blocks <= 0) return;
        this.add('blueprint');
        if (blueprint === 'lighthouse') this.add('lighthouse');
        this.add('foundation');
        this.add('architect', blocks);
      }),
      bus.on('device:activated', () => this.add('engineer')),
      bus.on('item:smelted', ({ count }) => this.add('smith', count)),
      bus.on('item:crafted', ({ itemId }) => {
        if (itemId.endsWith('_potion')) this.add('brewer');
        if (itemId === 'trident') this.add('trident');
      }),
      bus.on('ring:passed', ({ rocket }) => {
        if (rocket) this.add('pilot');
      })
    ];
    return this;
  }
  getRankTitle() {
    return titles[[3, 8, 14, 21, 28].filter((n) => this.earned.size >= n).length];
  }
  getSummary() {
    const unlocked = this.earned.size,
      total = ACHIEVEMENTS.length;
    return {
      unlocked,
      total,
      percent: Math.round((unlocked * 100) / total),
      rank: this.getRankTitle(),
      achievements: ACHIEVEMENTS.map((a) => ({
        ...a,
        unlocked: this.earned.has(a.id),
        count: this.progress[a.id] ?? 0
      }))
    };
  }
  serialize() {
    return { achievements: [...this.earned], stats: { ...this.progress } };
  }
  restore(save: Save = {}) {
    this.earned.clear();
    this.progress = {};
    for (const { id, goal } of ACHIEVEMENTS) {
      const count = save.stats?.[id] ?? 0;
      if (save.achievements?.includes(id)) {
        this.earned.add(id);
        this.progress[id] = goal;
      } else if (Number.isSafeInteger(count) && count > 0) this.progress[id] = Math.min(goal - 1, count);
    }
    if (!this.earned.has('all')) this.progress.all = this.earned.size;
  }
  dispose() {
    this.off.forEach((off) => off());
    this.off = [];
    this.bus = undefined;
  }
}
