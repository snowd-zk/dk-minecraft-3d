import { CORE_BLOCKS as B, type EventBus, type PlayerState, type WorldSaveSnapshot } from '../core/contracts';

export const STORY_CHAPTERS = [
  {
    title: '숲의 첫날',
    dimension: 'overworld',
    biomes: ['oak_birch_forest'],
    story: '숲에서 낡은 별 지도를 발견한다. 첫날 밤을 보낼 작은 집을 짓고 지도를 펼친다.'
  },
  {
    title: '광산과 평화 마을',
    dimension: 'overworld',
    biomes: ['mountain_cavern', 'village_farmland'],
    story: '지도에 그려진 종탑을 찾아간다. 광산에서 도구를 마련하고 마을 사람들과 수확물을 나눈다.'
  },
  {
    title: '하늘과 레드스톤 공학',
    dimension: 'overworld',
    biomes: ['plains_sky'],
    story: '목수가 가리킨 황금 링을 따라 비행한다. 전망대에 돌아와 레드스톤으로 신호를 보낸다.'
  },
  {
    title: '진홍빛 네더의 시련',
    dimension: 'nether',
    biomes: ['crimson_forest', 'emberland_depths'],
    story: '신호에 답한 피글린에게 금을 건넨다. 불씨 등불 위에서 지도의 마지막 조각인 별 씨앗을 찾는다.'
  },
  {
    title: '엔드의 전설',
    dimension: 'end',
    biomes: ['end_central_island'],
    story: '별 씨앗이 비춘 본섬으로 향한다. 수정의 빛을 끊고 드래곤을 쓰러뜨려 고향으로 가는 문을 연다.'
  },
  {
    title: '산호초 바다와 해저 신전',
    dimension: 'overworld',
    biomes: ['warm_coral_ocean'],
    story:
      '귀환문을 지나자 별 지도의 뒷면에 산호 무늬가 나타난다. 물속에서 빛나는 신전을 찾아 수호자를 만난다.'
  },
  {
    title: '대륙 원정대와 영혼 모래 골짜기',
    dimension: 'overworld',
    biomes: ['frozen_peaks', 'desert_pyramid', 'cherry_grove', 'soul_sand_valley'],
    story:
      '설산과 사막을 지나 벚꽃 숲에 도착한다. 원정에 쓸 물약을 만들고 네더로 건너가 마지막 불꽃을 되돌려 보낸다.'
  }
] as const;

export const QUESTS = [
  { id: 'logs', chapter: 1, title: '참나무·자작나무 원목 벌목', goal: 3, xp: 25 },
  { id: 'table', chapter: 1, title: '3×3 작업대 설치', goal: 1, xp: 25 },
  { id: 'wool', chapter: 1, title: '가위질·사냥으로 양털 수집', goal: 3, xp: 25 },
  { id: 'bed', chapter: 1, title: '침대 제작 후 밤에 잠자기', goal: 2, xp: 40 },
  { id: 'ore', chapter: 2, title: '석탄·철·금·다이아 광석 채굴', goal: 3, xp: 35 },
  { id: 'smelt', chapter: 2, title: '화로 제련 완료', goal: 1, xp: 35 },
  { id: 'farm', chapter: 2, title: '작물 수확 또는 아기 동물 탄생', goal: 1, xp: 40 },
  { id: 'trade', chapter: 2, title: '주민과 에메랄드 거래', goal: 1, xp: 40 },
  { id: 'ring', chapter: 3, title: '겉날개·로켓으로 황금 링 통과', goal: 1, xp: 60 },
  { id: 'circuit', chapter: 3, title: '레버·압력판·소리 블록 작동', goal: 3, xp: 45 },
  { id: 'nether', chapter: 4, title: '차원문·워프로 네더 도착', goal: 1, xp: 50 },
  { id: 'barter', chapter: 4, title: '피글린과 금 주괴 교환', goal: 1, xp: 50 },
  { id: 'hunt', chapter: 4, title: '마그마 큐브·피글린 토벌', goal: 3, xp: 65 },
  { id: 'seed', chapter: 4, title: '불씨 지대 별 씨앗 수집', goal: 1, xp: 75 },
  { id: 'dragon', chapter: 5, title: '본섬 수정 파괴 후 드래곤 토벌', goal: 2, xp: 100 },
  { id: 'ocean_visit', chapter: 6, title: '따뜻한 산호초 바다 방문', goal: 1, xp: 45 },
  { id: 'ocean_dive', chapter: 6, title: '물속으로 잠수하거나 수중 호흡 물약 마시기', goal: 1, xp: 45 },
  { id: 'guardian_slay', chapter: 6, title: '해저 신전 가디언 처치', goal: 1, xp: 80 },
  { id: 'snow_visit', chapter: 7, title: '눈 덮인 봉우리 방문', goal: 1, xp: 45 },
  { id: 'desert_visit', chapter: 7, title: '사막 피라미드 지대 방문', goal: 1, xp: 45 },
  { id: 'cherry_visit', chapter: 7, title: '벚꽃 숲 방문', goal: 1, xp: 45 },
  { id: 'potion_craft', chapter: 7, title: '원정용 물약 한 병 조합', goal: 1, xp: 55 },
  { id: 'soul_valley', chapter: 7, title: '네더 영혼 모래 골짜기 방문', goal: 1, xp: 75 },
  { id: 'ghast_deflect', chapter: 7, title: '가스트의 화염구 반사', goal: 1, xp: 150 }
] as const;
type QuestId = (typeof QUESTS)[number]['id'];
const ores = new Set<number>([B.COAL_ORE, B.IRON_ORE, B.GOLD_ORE, B.DIAMOND_ORE]);

export class QuestSystem {
  private completed = new Set<QuestId>();
  private count = 0;
  private readonly legacy: boolean;
  private off: (() => void)[];
  constructor(
    private bus: EventBus,
    private player: PlayerState,
    save?: Partial<Pick<WorldSaveSnapshot, 'completedQuests' | 'questProgress' | 'version' | 'playPreset'>>
  ) {
    this.legacy = save?.version === 1 && !save.playPreset && !player.playPreset;
    // The v1 finale uses the full list as an end marker. Its explicit continuation
    // cursor is authoritative, so the nine expansion rewards remain unclaimed.
    const continuation =
      save?.questProgress?.id === 'ocean_visit' && save.completedQuests?.length === QUESTS.length;
    for (const q of QUESTS) {
      if (continuation && q.id === 'ocean_visit') break;
      if (save?.completedQuests?.includes(q.id)) this.completed.add(q.id);
    }
    const current = this.getCurrentQuest();
    const partial = save?.questProgress;
    if (
      current &&
      partial?.id === current.id &&
      Number.isInteger(partial.count) &&
      partial.count >= 0 &&
      partial.count < current.goal
    )
      this.count = partial.count;
    this.off = [
      bus.on('block:broken', ({ byPlayer, blockId, dimension, meta }) => {
        if (!byPlayer || dimension !== 'overworld') return;
        if (blockId === B.OAK_LOG || blockId === B.BIRCH_LOG) this.advance('logs');
        if (ores.has(blockId)) this.advance('ore');
        if ((blockId === B.WHEAT_CROP || blockId === B.CARROT_CROP) && (meta ?? 0) >= 3) this.advance('farm');
      }),
      bus.on('block:placed', (e) => {
        if (e.dimension === 'overworld' && e.blockId === B.CRAFTING_TABLE) this.advance('table');
      }),
      bus.on('item:picked', (e) => {
        if (e.source === 'villager') this.advance('trade');
        if (e.itemId === 'wool_white' && e.source === 'sheep') this.advance('wool', e.count);
        if (e.itemId === 'star_seed' && e.source === 'marker') this.advance('seed');
      }),
      bus.on('item:crafted', (e) => {
        if (e.itemId.endsWith('_potion')) this.advance('potion_craft');
        if (e.itemId === 'bed_item' && !this.count) this.advance('bed');
      }),
      bus.on('player:slept', () => {
        if (this.count === 1) this.advance('bed');
      }),
      bus.on('item:smelted', (e) => {
        if (!e.dimension || e.dimension === 'overworld') this.advance('smelt');
      }),
      bus.on('codex:unlocked', (e) => {
        if (e.key === 'underwater_dive') this.advance('ocean_dive');
        if (e.key === 'baby_animal') this.advance('farm');
      }),
      bus.on('ring:passed', (e) => {
        if (e.rocket) this.advance('ring');
      }),
      bus.on('device:activated', (e) => {
        if (e.dimension === 'overworld') this.advance('circuit');
      }),
      bus.on('dimension:changed', (e) => {
        if (e.to === 'nether') this.advance('nether');
      }),
      bus.on('biome:entered', ({ biome }) => {
        if (biome.dimension !== player.dimension) return;
        if (/ocean|coral/.test(biome.id)) this.advance('ocean_visit');
        else if (/frozen|snow/.test(biome.id)) this.advance('snow_visit');
        else if (biome.id.includes('desert')) this.advance('desert_visit');
        else if (biome.id.includes('cherry')) this.advance('cherry_visit');
        else if (biome.id.includes('soul') && biome.id.includes('valley')) this.advance('soul_valley');
      }),
      bus.on('potion:drank', ({ itemId }) => {
        if (itemId === 'water_breathing_potion') this.advance('ocean_dive');
      }),
      bus.on('ghast:deflected', () => this.advance('ghast_deflect')),
      bus.on('piglin:bartered', () => this.advance('barter')),
      bus.on('mob:killed', (e) => {
        if (e.byPlayer === false) return;
        if (e.dimension === 'overworld' && e.mobType === 'guardian') this.advance('guardian_slay');
        if (e.dimension === 'nether' && (e.mobType === 'magma_cube' || e.mobType === 'piglin'))
          this.advance('hunt');
        if (
          e.dimension === 'end' &&
          e.mobType === 'end_crystal' &&
          Math.hypot(e.x, e.z) <= 100 &&
          !this.count
        )
          this.advance('dragon');
      }),
      bus.on('dragon:defeated', (e) => {
        if (this.count === 1 && Math.hypot(e.x, e.z) <= 100) this.advance('dragon');
      })
    ];
  }
  private advance(id: QuestId, amount = 1) {
    const q = this.getCurrentQuest();
    if (!q || q.id !== id) return;
    const dimension =
      id === 'soul_valley' || id === 'ghast_deflect' ? 'nether' : STORY_CHAPTERS[q.chapter - 1].dimension;
    if (dimension !== this.player.dimension) return;
    this.count += amount;
    if (this.count < q.goal) return;
    this.completed.add(id);
    this.count = 0;
    this.player.xp += q.xp;
    this.player.level = Math.floor(this.player.xp / 100);
    this.bus.emit('sound:play', { kind: 'level_up' });
    this.bus.emit('toast:show', {
      tone: 'success',
      text: '★ 미션 완료 · ' + q.title + ' · +' + q.xp + ' XP'
    });
  }
  getCurrentQuest() {
    return QUESTS.find((q) => !this.completed.has(q.id));
  }
  private get legacyFinale() {
    return this.legacy && this.player.dimension === 'end' && this.getCurrentQuest()?.id === 'ocean_visit';
  }
  getProgressSummary() {
    const current = this.getCurrentQuest();
    const completed = this.completed.size;
    const total = this.legacyFinale ? completed : QUESTS.length;
    return {
      current,
      count: this.count,
      completed,
      total,
      percent: Math.round((100 * completed) / total),
      completedQuests: [...this.completed]
    };
  }
  snapshot() {
    const q = this.getCurrentQuest();
    return {
      completedQuests: this.legacyFinale ? QUESTS.map((q) => q.id) : [...this.completed],
      questProgress: q ? { id: q.id, count: this.count } : undefined
    };
  }
  dispose() {
    this.off.forEach((unsubscribe) => unsubscribe());
  }
}
