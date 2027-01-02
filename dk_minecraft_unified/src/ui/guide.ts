import type { GameApp } from '../game/gameApp';
import { QUESTS, STORY_CHAPTERS } from '../systems/questSystem';
import { ACHIEVEMENTS, type AchievementCategory, type AchievementTier } from '../systems/achievementSystem';
import { escapeText as esc, icon } from './common';

const tabs = {
  story: '스토리·미션',
  achievements: `성취도 (${ACHIEVEMENTS.length})`,
  craft: '제작·제련',
  field: '기믹·몬스터',
  controls: '조작법'
};
const tiers: Record<AchievementTier, string> = {
  bronze: '브론즈',
  silver: '실버',
  gold: '골드',
  legendary: '전설'
};
export const achievementFilters: Record<'all' | AchievementCategory, string> = {
  all: '전체',
  explore: '탐험',
  ocean: '바다',
  combat: '전투',
  builder: '건축·공학',
  master: '마스터'
};

function achievements(g: GameApp, filter: string) {
  const { unlocked, total, percent, achievements: list } = g.achievements.getSummary();
  const cards = list
    .filter((a) => filter === 'all' || a.category === filter)
    .map(
      (a) => `<article class="achievement ${a.tier}${a.unlocked ? ' done' : ''}">
      <h3>${a.unlocked ? '✓ ' : ''}${a.title}</h3><p>${a.description}</p>
      <div class="achievement-meta"><b class="tier">${tiers[a.tier]}</b><em>+${a.xp} XP</em>
      <span>${a.unlocked ? '달성' : a.count + '/' + a.goal}</span></div></article>`
    )
    .join('');
  return `<div class="quest-summary"><b>성취도</b><progress value="${unlocked}" max="${total}"></progress>
    <strong>${unlocked}/${total} · ${percent}%</strong></div>
    <div class="rank">현재 칭호<b class="rank-badge">${g.achievements.getRankTitle()}</b></div>
    <div class="filters">${Object.entries(achievementFilters)
      .map(
        ([key, label]) =>
          `<button data-act="achievement:${key}" class="${key === filter ? 'active' : ''}" aria-pressed="${key === filter}">${label}</button>`
      )
      .join('')}</div>
    <div class="achievements">${cards}</div>`;
}

function story(g: GameApp) {
  const { current, count, completed, total, percent, completedQuests } = g.quests.getProgressSummary();
  return `<div class="quest-summary"><b>별 지도의 비밀</b><progress value="${completed}" max="${total}"></progress>
    <strong>${completed}/${total} · ${percent}%</strong></div>
    <p>${current ? '번호 순서대로 도전한다. 7장에서는 물약을 만든 뒤 네더로 이동한다.' : '별 지도를 완성했다! 귀환문을 지나 새 모험을 시작한다.'}</p>
    ${current ? `<div class="guide-next">진행 중 · ${current.chapter}장　${current.title}　${count}/${current.goal}</div>` : ''}
    <div class="chapters">${STORY_CHAPTERS.map((chapter, i) => {
      const dimensions = new Set(chapter.biomes.map(id => g.content.biomes.get(id)!.dimension));
    const places = [...dimensions].map(id => esc(g.content.dimensions.get(id)!.name)).join(' · ');
      const quests = QUESTS.map((q, j) => {
        if (q.chapter !== i + 1) return '';
        const done = completedQuests.includes(q.id);
        const active = current === q;
        const status = done ? '✓ 완료' : active ? '진행' : '대기';
        const hint =
          active && count === 1 && (q.id === 'bed' || q.id === 'dragon')
            ? q.id === 'bed'
              ? '침대를 설치하고 밤에 사용한다.'
              : '분수대에 착륙한 드래곤을 공격한다.'
            : '';
        return `<li class="${done ? 'done' : active ? 'current' : ''}"><b>${status}</b>
          <span>${j + 1}. ${q.title}${hint ? '<small>' + hint + '</small>' : ''}</span>
          <span>${done ? q.goal : active ? count : 0}/${q.goal}</span><em>+${q.xp} XP</em></li>`;
      }).join('');
      return `<article><h3>${i + 1}장. ${chapter.title} <small>${places}</small></h3>
        <p>${chapter.story}</p><ol>${quests}</ol><div class="actions">${chapter.biomes
          .map((id) => `<button data-act="warp:${id}">${esc(g.content.biomes.get(id)!.name)} 워프</button>`)
          .join('')}</div></article>`;
    }).join('')}</div>`;
}

function craft(g: GameApp) {
  const name = (id: string) => esc(g.content.items.get(id)?.name ?? id);
  const item = (id: string) => icon(id) + name(id);
  const line = (r: { id: string; result: { count: number }; ingredients: { itemId: string; count: number }[]; requiresTable: boolean }) =>
    `<div class="guide-line">${icon(r.id)}<span>${name(r.id)} ×${r.result.count}
    <small>${r.ingredients.map((s) => name(s.itemId) + ' ×' + s.count).join(' · ')}</small></span>
    <em>${r.requiresTable ? '3×3' : '2×2'}</em></div>`;
  const expedition = new Set([
    'trident',
    'turtle_helmet',
    'oak_boat',
    'sponge',
    'sea_lantern',
    'water_breathing_potion',
    'fire_resistance_potion',
    'night_vision_potion',
    'swiftness_potion',
    'builder_wand'
  ]);
  const keyRecipes = new Set([
    'oak_planks',
    'birch_planks',
    'stick',
    'crafting_table',
    'wood_pickaxe',
    'iron_pickaxe',
    'shears',
    'bed_item',
    'furnace',
    'torch',
    'red_brick',
    'netherite_ingot',
    'golden_apple',
    'flint_and_steel',
    'firework_rocket',
    'lever',
    'pressure_plate',
    'note_block',
    'redstone_lamp',
    'soul_lantern',
    'golden_helmet'
  ]);
  const all = g.crafting.listRecipes(true);
  const recipes = all
    .filter((r) => keyRecipes.has(r.id))
    .map(line)
    .join('');
  const gear = all
    .filter((r) => expedition.has(r.id))
    .map(line)
    .join('');
  const fuels = g.inv
    .getCreativeCatalog()
    .filter((i) => i.fuelSeconds)
    .map((i) => `<span>${item(i.id)} · ${i.fuelSeconds}초</span>`)
    .join('');
  const smelts = g.farm.smelting.recipes
    .map(
      (r) => `<div class="guide-line">${item(r.input)} → ${item(r.output)}<em>${r.cookSeconds}초</em></div>`
    )
    .join('');
  return `<div class="cards">
    <article><h3>원목 → 판자 → 작업대 → 도구·침대</h3>
    <p>가방에서 원목 하나로 판자 네 개를 만든다. 2×2 칸을 판자로 채워 작업대를 제작한다. 설치한 작업대를 사용한다.</p>
    <p>작업대 목록에서 원하는 물건을 선택한다. 침대는 위쪽 줄에 양털 세 개, 그 바로 아래에 판자 세 개를 놓아도 만들 수 있다.</p>
    <p>참나무 판자 대신 자작나무·진홍빛 판자도 사용한다. 흰 양털 대신 빨간 양털도 사용한다.</p>
    ${recipes}</article>
    <article><h3>광석 → 화로 → 주괴 → 네더라이트</h3>
    <p>조약돌 여덟 개로 가운데를 비운 사각형을 만든다. 화로를 설치한다. 가방에서 재료와 연료를 골라 각 칸에 넣는다. 제련 후 결과 칸을 선택한다.</p>
    <p>점토로 벽돌을 굽고 모래로 유리를 만든다. 고대 잔해를 제련한 뒤 작업대에서 파편 네 개와 금 주괴 네 개를 조합한다.</p>
    <h3>제련표</h3>${smelts}<h3>연료 한 개의 연소 시간</h3><div class="fuels">${fuels}</div></article>
    <article><h3>바다 장비 · 물약 · 건축 지팡이</h3>
    <p>가디언은 ${name('prismarine_shard')}을 떨어뜨린다. 22% 확률로 ${name('heart_of_the_sea')}도 떨어뜨린다. 두 재료와 막대기로 ${name('trident')}을 만든다.</p>
    <p>물약은 2×2 칸에서 조합한다. 위쪽 줄에 재료 두 가지를 놓는다. 아래쪽 줄에 유리 두 개를 놓는다. 수중 호흡, 화염 저항, 야간 투시 물약은 90초간 지속한다. 신속 물약은 60초간 지속한다.</p>
    <p>${name('builder_wand')}는 ${name('diamond')}, ${name('gold_ingot')}, ${name('stick')}를 대각선으로 놓아 만든다.</p>
    ${gear}</article></div>`;
}

const field = [
  [
    '겉날개와 폭죽 로켓',
    '가방에서 겉날개가 켜져 있는지 확인한다. 점프 후 공중에서 다시 점프해 활공한다. 하늘 초원 벽돌 전망대에서 로켓으로 가속한 뒤 황금 링 안쪽을 통과한다.'
  ],
  [
    '흑요석 차원문',
    '가로 4칸, 세로 5칸의 흑요석 틀을 모서리까지 완성한다. 흑요석 틀의 안쪽 면에 부싯돌과 부시를 사용한다. 보라색 문 안에서 1.2초간 대기한다.'
  ],
  [
    '레드스톤 회로',
    '레버나 압력판에서 램프나 철문까지 레드스톤 가루를 최대 15칸 잇는다. 소리 블록은 직접 사용하거나 전원을 켤 때마다 다음 음을 연주한다.'
  ],
  [
    '마을 황금 종과 거래',
    '종을 울려 32블록 안의 주민을 광장으로 부른다. 주민을 선택해 거래한다. 농부에게 밀 세 개를 건네면 에메랄드 두 개를 획득한다.'
  ],
  [
    '양털과 농장',
    '가위로 다 자란 양의 털을 깎고 양털 세 개를 줍는다. 다 익은 밀이나 당근을 수확한다. 같은 종류의 어른 동물 두 마리에게 먹이를 준다. 양과 소는 밀, 돼지는 당근, 닭은 밀 씨앗을 사용한다.'
  ],
  [
    '후렴과와 황금 사과',
    '엔드 외곽 제도에서 후렴과를 수집한다. 먹으면 배고픔을 채우고 5~10블록 거리의 안전한 지면으로 이동한다. 황금 사과는 체력 8을 즉시 회복한다. 황금 보호막으로 12초간 피해를 절반으로 줄이고 매초 체력 1을 회복한다.'
  ],
  [
    '피글린과 불씨 지대',
    '난이도를 쉬움 이상으로 설정한다. 금 투구를 쓰고 중립 피글린에게 금 주괴를 건넨다. 공격이나 금 채굴은 무리를 자극한다. 피글린은 영혼 랜턴과 영혼 모래를 피한다. 불씨 지대 등불 위에서 별 씨앗을 수집한다.'
  ],
  ['마그마 큐브', '대형 → 중형 → 소형의 3단계로 분열한다. 착지 지점을 피하고 작은 개체부터 공격한다.'],
  [
    '좀비·스켈레톤·크리퍼',
    '좀비와 스켈레톤은 낮에 햇빛 아래에서 불탄다. 횃불로 블록 밝기를 8 이상으로 유지해 새 몬스터의 출현을 막는다. 크리퍼가 부풀면 즉시 후퇴한다.'
  ],
  [
    '엔더맨',
    '눈을 마주치면 공격하므로 시선을 낮춘다. 화살을 순간이동으로 피하므로 검을 사용한다. 물에 닿으면 피해를 입으므로 물 양동이를 활용한다.'
  ],
  [
    '엔더드래곤 · 3페이즈',
    '① 상공 선회 중에는 첨탑의 엔드 수정을 활로 파괴해 회복을 막는다. ② 숨결 공격 중에는 옆으로 이동해 구름을 피한다. ③ 분수대에 착륙하면 검으로 공격한다. 쓰러뜨릴 때까지 반복한다. 재도전은 바이옴 워프의 엔드 탭에서 재소환을 선택한다.'
  ],
  [
    '수중 산소와 거북 등딱지 투구',
    '눈높이까지 물에 잠기면 공기 방울 10칸이 20초에 걸쳐 줄어든다. 방울이 모두 사라지면 1초마다 체력 2를 잃는다. 물 밖에서는 2.5초 안에 방울을 모두 채운다. 거북 등딱지 투구는 산소 소모를 3분의 1로 줄인다. 수중 호흡 물약은 90초간 산소 소모를 막는다.'
  ],
  [
    '삼지창 던지기와 급류 돌진',
    '땅에서 사용하면 삼지창을 던진다. 던진 삼지창은 피해 9를 주고 되돌아온다. 물속에 있거나 비 또는 뇌우가 내릴 때 사용하면 바라보는 방향으로 돌진한다. 돌진 경로의 몬스터는 피해 9를 입는다.'
  ],
  [
    '보트',
    '물 위에서 보트를 사용해 탑승한다. 보트는 헤엄의 2.4배 속도로 이동한다. 보트를 다시 사용하거나 점프 또는 웅크리기로 내린다. 물 밖으로 나가면 자동으로 내린다.'
  ],
  [
    '스펀지',
    '스펀지를 설치하거나 사용하면 반경 3블록 안의 물을 흡수한다. 해저 신전 안에 숨 쉴 공간을 만들 때 쓴다. 산호초 바다의 산호 위에서 찾는다. 다시마 다섯 개와 하얀 양털 네 개로도 제작한다.'
  ],
  [
    '얼음과 영혼 모래',
    '얼음 위에서는 미끄러지므로 방향을 바꾸기 전에 멈춘다. 영혼 모래 위에서는 이동 속도가 62%로 줄어든다. 네더라이트 부츠를 신으면 95%를 유지한다.'
  ],
  [
    '날씨',
    '맑음과 비가 번갈아 나타난다. 비는 40% 확률로 뇌우로 바뀐다. 추운 바이옴에서는 비 대신 눈이 내린다. 네더, 엔드, 사막에는 비와 눈이 내리지 않는다. 미니맵 아래의 아이콘으로 현재 날씨를 확인한다. 설정에서 날씨를 직접 바꾼다.'
  ],
  [
    '열대어와 오징어',
    '산호초 바다에서 열대어와 오징어를 찾는다. 열대어는 수중 호흡 물약에, 오징어의 먹물 주머니는 야간 투시 물약에 쓴다.'
  ],
  [
    '가디언 레이저',
    '가디언은 13블록 안에서 1.8초간 레이저를 조준한 뒤 기본 피해 6을 준다. 조준 중에 블록 뒤로 숨으면 레이저가 끊긴다. 다음 조준까지 2.5초가 걸린다. 그 사이에 접근해 공격한다.'
  ],
  [
    '가스트 화염구 반사',
    '가스트는 32블록 안에서 4초마다 화염구를 쏜다. 화염구가 4.5블록 안으로 다가오면 화염구를 바라보고 공격한다. 블록을 조준한 상태에서도 화염구를 먼저 반사한다. 반사한 화염구는 피해 30을 준다. 화염 저항 물약은 화염구, 용암, 마그마 블록의 피해를 막는다.'
  ],
  [
    '스노우 골렘 · 북극곰 · 꿀벌',
    '스노우 골렘은 14블록 안의 적대 몬스터에게 눈덩이를 던진다. 북극곰은 공격을 받거나 플레이어가 새끼의 5블록 안으로 다가오면 공격한다. 꿀벌은 공격을 받으면 8초간 쫓아온다. 꿀벌과 벌집은 벌집 조각을 준다.'
  ],
  [
    '난이도 4단계',
    '평화로움은 몬스터의 피해, 배고픔, 산소 소모를 없앤다. 쉬움은 받는 피해를 65%로 줄인다. 보통은 기본 피해를 적용한다. 어려움은 받는 피해를 145%로 늘리고 산소를 1.35배 빠르게 소모한다. 어려움에서는 밤에 몬스터가 5.5초마다 나타나고 처치 경험치를 1.5 더 준다.'
  ],
  [
    '건축 지팡이와 설계도',
    '크리에이티브 모드나 건축 모드에서 건축 지팡이를 사용한다. 브러시는 1×1, 3×3 바닥, 3×3 벽 중에서 고른다. 브러시는 핫바 왼쪽부터 찾은 첫 건축 블록을 설치한다. 설계도는 오두막, 등대, 망루, 다리 네 종류다. Shift를 누른 채 우클릭하거나 설계도 설치 버튼을 눌러 조준한 곳에 짓는다. Z로 최근 건축을 10회까지 되돌린다.'
  ]
];
const controls = [
  [
    'PC · 이동과 비행',
    'W A S D로 이동한다. 왼쪽 Ctrl로 달린다. Shift로 웅크리거나 하강한다. Space로 점프한다. 물에서는 길게 눌러 상승한다. 크리에이티브 모드에서 빠르게 두 번 눌러 비행을 전환한다. 공중에서 다시 눌러 활공한다. F로 로켓을 사용한다.'
  ],
  [
    'PC · 마우스와 핫바',
    '화면을 클릭하고 마우스로 시점을 돌린다. Tab으로 포인터를 해제한다. 왼쪽 버튼으로 공격하고 길게 눌러 채굴한다. 오른쪽 버튼으로 사용·설치·거래한다. 숫자 1~9 또는 휠로 핫바 칸을 선택한다. Q로 한 개를 버린다.'
  ],
  [
    'PC · 메뉴',
    'E로 가방, B로 바이옴 워프, G로 가이드를 연다. V로 뒤·1인칭·앞 시점을 전환한다. F3으로 좌표와 밝기를 확인한다. Esc로 설정을 열거나 창을 닫는다.'
  ],
  [
    'PC · 바다 장비와 건축',
    '삼지창, 눈덩이, 물약, 보트는 오른쪽 버튼으로 사용한다. 건축 지팡이를 들고 오른쪽 버튼으로 브러시를 사용한다. Shift를 누른 채 오른쪽 버튼으로 설계도를 설치한다. R로 브러시를, T로 설계도를 바꾼다. Z로 마지막 건축을 되돌린다.'
  ],
  [
    '태블릿·모바일 · 이동',
    '설정에서 터치 조작을 켠다. 왼쪽 스틱을 밀어 이동하고 화면 오른쪽 빈 곳을 밀어 시점을 돌린다. 점프를 누른 뒤 공중에서 한 번 더 눌러 활공한다. 로켓을 짧게 눌러 가속하고 길게 눌러 시점을 바꾼다.'
  ],
  [
    '태블릿·모바일 · 행동',
    '핫바 칸을 누르고 조준점을 대상에 맞춘다. 공격을 짧게 눌러 공격하고 길게 눌러 채굴한다. 사용을 눌러 설치·먹기·거래·발사를 실행한다. 상단 버튼으로 메뉴를 연다. 별표로 미션을 펼치고 미션 이름으로 가이드를 연다.'
  ],
  [
    '태블릿·모바일 · 건축 도구',
    '건축 지팡이를 들면 핫바 위에 건축 도구가 나타난다. 브러시 버튼과 설계도 버튼을 누를 때마다 다음 종류로 바뀐다. 사용으로 브러시를 쓰고 설치로 설계도를 짓는다. 되돌리기로 마지막 건축을 취소한다.'
  ],
  [
    '가방과 저장',
    '가방에서 두 칸을 차례로 눌러 물건을 바꾼다. 장비를 선택한 뒤 장착할 칸을 누른다. 설정에서 난이도, 시간, 날씨, 아이템 보존을 바꾸거나 즉시 저장한다. 타이틀에서 저장한 월드를 선택해 이어서 플레이한다.'
  ]
];
export function renderGuide(g: GameApp, tab: string, filter = 'all') {
  const nav = Object.entries(tabs)
    .map(
      ([key, label]) =>
        `<button data-act="tab:${key}" class="${key === tab ? 'active' : ''}" aria-pressed="${key === tab}">${label}</button>`
    )
    .join('');
  const body =
    tab === 'story'
      ? story(g)
      : tab === 'achievements'
        ? achievements(g, filter)
        : tab === 'craft'
          ? craft(g)
          : `<div class="cards">${(tab === 'field' ? field : controls)
            .map(([title, text]) => `<article><h3>${title}</h3><p>${text}</p></article>`)
            .join('')}</div>`;
  return `<nav class="tabs">${nav}</nav>${body}`;
}
