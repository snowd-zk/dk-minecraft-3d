import type { GameApp } from '../game/gameApp';
import { QUESTS, STORY_CHAPTERS } from '../systems/questSystem';
import { escapeText as esc, icon } from './common';

const tabs = {
  story: '스토리 & 미션',
  craft: '제작·제련 가이드',
  field: '기믹 & 몬스터 백과',
  controls: '조작법'
};

function story(g: GameApp) {
  const { current, count, completed, total, percent, completedQuests } = g.quests.getProgressSummary();
  return `<div class="quest-summary"><b>별 지도의 비밀</b><progress value="${completed}" max="${total}"></progress>
    <strong>${completed}/${total} · ${percent}%</strong></div>
    <p>${current ? '번호 순서대로 도전한다. 해당 장의 차원에서 진행 중인 미션만 기록된다.' : '별 지도를 완성했다! 귀환문을 지나 새 모험을 시작한다.'}</p>
    ${current ? `<div class="guide-next">진행 중 · ${current.chapter}장　${current.title}　${count}/${current.goal}</div>` : ''}
    <div class="chapters">${STORY_CHAPTERS.map((chapter, i) => {
      const dimension = g.content.dimensions.get(chapter.dimension)!;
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
      return `<article><h3>${i + 1}장. ${chapter.title} <small>${esc(dimension.name)}</small></h3>
        <p>${chapter.story}</p><ol>${quests}</ol><div class="actions">${chapter.biomes
          .map((id) => `<button data-act="warp:${id}">${esc(g.content.biomes.get(id)!.name)} 워프</button>`)
          .join('')}</div></article>`;
    }).join('')}</div>`;
}

function craft(g: GameApp) {
  const name = (id: string) => esc(g.content.items.get(id)?.name ?? id);
  const item = (id: string) => icon(id) + name(id);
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
  const recipes = g.crafting
    .listRecipes(true)
    .filter((r) => keyRecipes.has(r.id))
    .map(
      (r) =>
        `<div class="guide-line">${icon(r.id)}<span>${name(r.id)} ×${r.result.count}
    <small>${r.ingredients.map((s) => name(s.itemId) + ' ×' + s.count).join(' · ')}</small></span>
    <em>${r.requiresTable ? '3×3' : '2×2'}</em></div>`
    )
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
    <h3>제련표</h3>${smelts}<h3>연료 한 개의 연소 시간</h3><div class="fuels">${fuels}</div></article></div>`;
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
    '태블릿·모바일 · 이동',
    '설정에서 터치 조작을 켠다. 왼쪽 스틱을 밀어 이동하고 화면 오른쪽 빈 곳을 밀어 시점을 돌린다. 점프를 누른 뒤 공중에서 한 번 더 눌러 활공한다. 로켓을 짧게 눌러 가속하고 길게 눌러 시점을 바꾼다.'
  ],
  [
    '태블릿·모바일 · 행동',
    '핫바 칸을 누르고 조준점을 대상에 맞춘다. 공격을 짧게 눌러 공격하고 길게 눌러 채굴한다. 사용을 눌러 설치·먹기·거래·발사를 실행한다. 상단 버튼으로 메뉴를 연다. 별표로 미션을 펼치고 미션 이름으로 가이드를 연다.'
  ],
  [
    '가방과 저장',
    '가방에서 두 칸을 차례로 눌러 물건을 바꾼다. 장비를 선택한 뒤 장착할 칸을 누른다. 설정에서 시간을 바꾸거나 즉시 저장한다. 타이틀에서 저장한 월드를 선택해 이어서 플레이한다.'
  ]
];
export function renderGuide(g: GameApp, tab: string) {
  const nav = Object.entries(tabs)
    .map(
      ([key, label]) =>
        `<button data-act="tab:${key}" class="${key === tab ? 'active' : ''}" aria-pressed="${key === tab}">${label}</button>`
    )
    .join('');
  const body =
    tab === 'story'
      ? story(g)
      : tab === 'craft'
        ? craft(g)
        : `<div class="cards">${(tab === 'field' ? field : controls)
            .map(([title, text]) => `<article><h3>${title}</h3><p>${text}</p></article>`)
            .join('')}</div>`;
  return `<nav class="tabs">${nav}</nav>${body}`;
}
