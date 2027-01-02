import type {
  Difficulty,
  GameMode,
  InventoryStack,
  ArmorSlot,
  CraftingRecipe,
  WeatherKind
} from '../core/contracts';
import { renderGuide } from './guide';
import { armorSlots, type GameApp } from '../game/gameApp';
import {
  type Modal,
  explorer,
  playPresets,
  options,
  cameras,
  modes,
  difficulties,
  escapeText as esc,
  slot,
  paint,
  icon
} from './common';
// Pages publishes the game at both URLs and moves the original launcher.
export function launcherUrl(location: URL | Location) {
  const path = location.pathname;
  const nested = path.endsWith('/dk_minecraft_unified/dist/index.html') ||
    path.endsWith('/dk_minecraft_unified/dist/');
  const local = location.protocol === 'file:' || ['localhost', '127.0.0.1'].includes(location.hostname);
  if (nested) return new URL(local ? '../../index.html' : '../../launcher.html', location.href).href;
  return new URL(path.includes('/dk_minecraft_unified/') ? '../index.html' : './launcher.html', location.href).href;
}
const headings = {
  inventory: '가방과 장비',
  crafting: '작업대',
  furnace: '화로',
  chest: '상자',
  trade: '주민 거래',
  biomes: '바이옴 워프',
  guide: '모험 가이드',
  settings: '일시정지'
};
const category = {
  basic: '기본',
  tools: '도구',
  building: '건축',
  food: '음식',
  redstone: '레드스톤',
  combat: '전투',
  furniture: '가구'
};
const professions = { farmer: '농부', shepherd: '양치기', carpenter: '목수', weaponsmith: '무기 제작자' };
const times = { dawn: '새벽', noon: '정오', sunset: '노을', midnight: '밤' };
const weathers: Record<WeatherKind, string> = { clear: '맑음', rain: '비', snow: '눈', storm: '뇌우' };
const btn = (act: string, text: string, cls = '', disabled = false) =>
  `<button data-act="${esc(act)}" class="${cls}" ${disabled ? 'disabled' : ''}>${text}</button>`;
type Host = {
  game: GameApp;
  touch: boolean;
  volume: number;
  setVolume: (v: number) => void;
  toggleTouch: () => void;
  close: () => void;
  title: () => void;
};
export class Modals {
  current?: Modal;
  private fromTable = false;
  private selected = -1;
  private tab = '';
  private filter = 'all';
  private cat: CraftingRecipe['category'] = 'basic';
  private grid: (string | null)[][] = [];
  private search = '';
  private furnaceKey = '';
  private get g() {
    return this.host.game;
  }
  private get key() {
    return this.current?.key ?? this.g.world.dimension + ':preview';
  }
  private get stacks() {
    return [...this.g.inv.hotbar, ...this.g.inv.bag];
  }
  private name = (id: string) => esc(this.g.content.items.get(id)?.name ?? id);
  constructor(
    private root: HTMLElement,
    private host: Host
  ) {
    root.onclick = (e) => {
      if (e.target === root) return host.close();
      const b = (e.target as Element).closest<HTMLElement>('[data-act]');
      if (b?.dataset.act) this.act(b.dataset.act);
    };
    root.oninput = (e) => {
      const input = e.target as HTMLInputElement;
      const v = input.value,
        p = this.g.player;
      switch (input.id) {
        case 'filter':
          this.search = v;
          this.catalog();
          return;
        case 'volume':
          host.setVolume(Number(v));
          return;
        case 'distance':
          this.g.distance = Number(v);
          this.root.querySelector('output')!.textContent = v;
          return;
        case 'modeSetting':
          p.gameMode = v as GameMode;
          break;
        case 'difficultySetting':
          p.difficulty = v as Difficulty;
          break;
      }
    };
  }
  open(m: Modal) {
    this.current = m;
    this.fromTable = false;
    this.tab = m.modal === 'guide' ? 'story' : m.modal === 'biomes' ? 'all' : 'bag';
    this.filter = 'all';
    this.selected = -1;
    this.search = '';
    const n = m.modal === 'crafting' ? 3 : 2;
    this.grid = Array.from({ length: n }, () => Array(n).fill(null));
    this.root.hidden = false;
    this.render(true);
  }
  close() {
    this.root.hidden = true;
    this.root.replaceChildren();
    this.current = undefined;
  }
  private slots(list: (InventoryStack | null)[], offset = 0, act = 'bag') {
    return `<div class="slots">${list.map((s, i) => slot(this.g, s, act + ':' + (offset + i), act === 'bag' && this.selected === i + offset)).join('')}</div>`;
  }
  private bag() {
    const inv = this.g.inv,
      s = this.stacks[this.selected];
    return `<section><h3>가방　<em>${s ? this.name(s.itemId) + ' ×' + s.count : ''}</em></h3>${this.slots(inv.bag, 9)}<h3>핫바</h3>${this.slots(inv.hotbar)}</section>`;
  }
  private manual() {
    const recipe = this.g.crafting.matchGrid(this.grid);
    return `<section><h3>${this.grid.length} × ${this.grid.length} 조합</h3><div class="manual"><div class="matrix" style="--n:${this.grid.length}">${this.grid
      .flat()
      .map((id, i) => slot(this.g, id ? { itemId: id, count: 1 } : null, 'cell:' + i))
      .join(
        ''
      )}</div>→${btn('make', recipe ? icon(recipe.result.itemId) + esc(recipe.name) + ' ×' + recipe.result.count : '결과', 'result', !recipe)}</div>
   <p>가방에서 재료를 선택한 뒤 빈칸을 누른다. 재료를 빼려면 채운 칸을 누른다.</p>${btn('reset', '격자 비우기')}</section>`;
  }
  private inventory() {
    const inv = this.g.inv,
      eq = inv.equipment;
    const tabs =
      this.g.player.gameMode === 'creative'
        ? `<div class="tabs">${btn('tab:bag', '가방', this.tab === 'bag' ? 'active' : '')}${btn('tab:catalog', '아이템 목록', this.tab === 'catalog' ? 'active' : '')}</div>`
        : '';
    if (this.tab === 'catalog')
      return (
        tabs +
        `<input id="filter" autocomplete="off" placeholder="이름 또는 ID 검색" value="${esc(this.search)}"><p>아이템을 누르면 가방에 넣는다.</p><div class="catalog"></div>`
      );
    return (
      tabs +
      `<div class="split"><div><h3>장비</h3><div class="armor">${armorSlots.map((k, i) => `<label>${slot(this.g, eq[k] ? { itemId: eq[k], count: 1 } : null, 'armor:' + k)}${['투구', '흉갑', '레깅스', '부츠'][i]}</label>`).join('')}${btn('wings', '겉날개 ' + (eq.elytraEquipped ? 'ON' : 'OFF'), eq.elytraEquipped ? 'active' : '')}</div>
   <p>장비를 선택한 뒤 장착할 칸을 누른다. 장착한 칸만 누르면 벗는다.</p>
   <div class="actions">${btn('gold', '금 투구 + 네더라이트 + 겉날개')}${btn('full', '풀 네더라이트')}</div>${this.manual()}</div>
   <div>${this.bag()}<p>두 칸을 차례로 눌러 아이템을 바꾼다.</p></div></div>`
    );
  }
  private catalog() {
    const box = this.root.querySelector<HTMLElement>('.catalog')!;
    box.innerHTML =
      this.g.inv
        .getCreativeCatalog()
        .filter((i) => (i.name + ' ' + i.id).toLowerCase().includes(this.search.toLowerCase()))
        .map((i) => btn('get:' + i.id, icon(i.id) + esc(i.name)))
        .join('') || '<p>검색 결과가 없다.</p>';
    paint(box, this.g.content);
  }
  private guide() {
    return (this.fromTable ? btn('back-table', '작업대로 돌아가기') : '') + renderGuide(this.g, this.tab, this.filter);
  }
  private crafting() {
    const g = this.g;
    return `${btn('craft-guide', '제작 가이드 보기')}<div class="split"><div><div class="categories">${Object.entries(
      category
    )
      .map(([k, v]) => btn('cat:' + k, v, k === this.cat ? 'active' : ''))
      .join('')}</div><div class="recipes">${g.crafting
      .listRecipes(true)
      .filter((r) => r.category === this.cat)
      .map((r) => {
        const ok = g.crafting.canCraft(r.id, g.inv, true);
        return btn(
          'recipe:' + r.id,
          icon(r.result.itemId) +
            `<span>${esc(r.name)} ×${r.result.count}<small>${r.ingredients.map((s) => this.name(s.itemId) + ' ×' + s.count).join(' · ')}</small></span><em>${ok ? '제작' : '재료·공간 확인'}</em>`,
          'recipe',
          !ok
        );
      })
      .join('')}</div></div><div>${this.manual()}${this.bag()}</div></div>`;
  }
  private furnace() {
    const f = this.g.farm.smelting.getOrCreateFurnace(this.key);
    this.furnaceKey = JSON.stringify([f.input, f.fuel, f.output]);
    return `<div class="compact"><div class="smelt"><div>재료${slot(this.g, f.input, 'kiln:input')}</div><div>연료${slot(this.g, f.fuel, 'kiln:fuel')}</div><div>결과${slot(this.g, f.output, 'kiln:output')}</div></div>
   <div class="gauge"><span id="fire">🔥</span><progress id="burn" max="1"></progress>제련<progress id="cook" max="1"></progress></div>
   <p>재료나 연료를 선택한 뒤 화로 칸을 누른다. 화로 칸만 누르면 가방으로 옮긴다.</p>${this.bag()}</div>`;
  }
  refresh() {
    if (this.current?.modal !== 'furnace') return;
    const f = this.g.farm.smelting.getOrCreateFurnace(this.key);
    if (this.furnaceKey !== JSON.stringify([f.input, f.fuel, f.output])) return this.render();
    this.root.querySelector<HTMLProgressElement>('#burn')!.value = f.burnTime / (f.burnTimeMax || 1);
    this.root.querySelector<HTMLProgressElement>('#cook')!.value = f.cookProgress / f.cookTimeTotal;
    this.root.querySelector<HTMLElement>('#fire')!.style.opacity = f.burnTime ? '1' : '.25';
  }
  private chest() {
    return `<div class="compact"><p>아이템을 누르면 상자와 가방 사이에서 이동한다.</p>${this.slots(this.g.farm.getOrCreateChest(this.key).slots, 0, 'chest')}${this.bag()}</div>`;
  }
  private trade() {
    const job = this.current?.profession ?? 'farmer',
      g = this.g;
    return `<h3>${professions[job]}　·　에메랄드 ${g.inv.countItem('emerald')}개</h3><div class="cards">${g.trading
      .listOffers(job)
      .map((o) =>
        btn(
          'trade:' + o.id,
          icon(o.reward.itemId) + esc(o.label),
          'recipe',
          !g.inv.exchange([o.cost], [o.reward], true)
        )
      )
      .join('')}</div>`;
  }
  private biomes() {
    const c = this.g.content,
      all = explorer(c);
    return `<div class="tabs">${btn('tab:all', '전체', this.tab === 'all' ? 'active' : '')}${all.map((d) => btn('tab:' + d.id, esc(d.name), d.id === this.tab ? 'active' : '')).join('')}</div>
   <div class="cards">${all
     .filter((d) => this.tab === 'all' || d.id === this.tab)
     .flatMap((d) => d.biomes)
     .map(
       (b) =>
         `<article><div class="swatch" style="--land:${esc(b.previewColor)};--sky:${esc(b.atmosphere.skyColor)}"></div><h3>${esc(b.name)} <small>${esc(b.englishName)}</small></h3><p>${esc(b.description)}</p><p>몹　${[...new Set(b.spawns.map((r) => esc(c.registry.get(r.mobType)?.name ?? r.mobType)))].join(' · ') || '없음'}</p>${btn('warp:' + b.id, '바이옴으로 워프', 'primary')}</article>`
     )
     .join('')}</div>
   ${this.tab === 'end' ? btn('dragon', '엔더드래곤 재소환', 'dragon') : ''}`;
  }
  private settings() {
    const p = this.g.player;
    const preset = playPresets.find(({ id }) => id === p.playPreset) ?? playPresets[0];
    return `<div class="settings"><h3>플레이 모드 · ${preset.icon} ${preset.name}</h3><div class="pair"><label>게임 모드<select id="modeSetting">${options(modes, p.gameMode)}</select></label><label>난이도<select id="difficultySetting">${options(difficulties, p.difficulty)}</select></label></div>
   <div class="pair">${btn('camera', '시점 · ' + cameras[p.cameraMode])}${btn('touch', '터치 조작 ' + (this.host.touch ? 'ON' : 'OFF'))}</div>
   <div class="pair"><label>렌더 거리　<output>${this.g.distance}</output>청크<input id="distance" type="range" min="2" max="6" value="${this.g.distance}"></label><label>효과음 볼륨<input id="volume" type="range" min="0" max="1" step=".05" value="${this.host.volume}"></label></div>
   <button data-act="keep" aria-pressed="${p.keepInventory}" class="${p.keepInventory ? 'active' : ''}">사망 시 아이템 보존 · ${p.keepInventory ? '켜짐' : '꺼짐'}</button>
   <h3>시간</h3><div class="tabs">${Object.entries(times)
     .map(([k, v]) => btn('time:' + k, v))
     .join('')}</div>
   <h3>날씨</h3><div class="tabs">${Object.entries(weathers)
     .map(([k, v]) => btn('weather:' + k, v, k === this.g.weather.weather ? 'active' : ''))
     .join('')}</div>
   <p>네더, 엔드, 사막에는 비와 눈이 내리지 않는다. 추운 바이옴에서는 비 대신 눈이 내린다.</p>
   <p>WASD 이동 · Shift 웅크리기 또는 하강 · Space 점프 · 공중에서 다시 눌러 활공 · 크리에이티브에서 두 번 눌러 비행 · F 로켓 · Q 던지기 · 1~9 또는 휠로 선택</p>
   <p>왼쪽 버튼으로 공격하거나 길게 눌러 채굴한다. 오른쪽 버튼으로 사용한다. 터치 화면에서는 오른쪽을 밀어 시점을 돌린다.</p>
   ${btn('close', '계속하기', 'primary')}<div class="actions">${btn('save', '지금 저장')}${btn('title', '타이틀로 돌아가기')}${btn('launcher', '통합 런처로 돌아가기')}</div></div>`;
  }
  private render(reset = false) {
    const m = this.current!.modal;
    const old = reset ? 0 : (this.root.querySelector('.body')?.scrollTop ?? 0);
    const recipes = reset ? 0 : (this.root.querySelector('.recipes')?.scrollTop ?? 0);
    this.root.innerHTML = `<section role="dialog" aria-modal="true" aria-label="${headings[m]}" class="panel dialog ${m}"><header><h2>${headings[m]}</h2>${btn('close', '닫기 ×')}</header><div class="body">${this[m]()}</div></section>`;
    this.root.querySelector('.body')!.scrollTop = old;
    if (this.root.querySelector('.recipes')) this.root.querySelector('.recipes')!.scrollTop = recipes;
    paint(this.root, this.g.content);
    if (m === 'inventory' && this.tab === 'catalog') this.catalog();
    this.refresh();
  }
  private act(action: string) {
    const [a, ...args] = action.split(':'),
      k = args.join(':'),
      n = Number(k),
      g = this.g,
      inv = g.inv,
      s = this.stacks[this.selected];
    const full = () => g.toast('가방에 빈칸이 필요하다.');
    switch (a) {
      case 'close':
        return this.host.close();
      case 'craft-guide':
        this.fromTable = true;
        this.current = { modal: 'guide' };
        this.tab = 'craft';
        return this.render(true);
      case 'back-table':
        this.fromTable = false;
        this.current = { modal: 'crafting' };
        return this.render(true);
      case 'tab':
        this.tab = k;
        if (this.current?.modal === 'guide' || this.current?.modal === 'biomes') return this.render(true);
        this.selected = -1;
        break;
      case 'cat':
        this.cat = k as keyof typeof category;
        break;
      case 'achievement':
        this.filter = k;
        break;
      case 'weather':
        g.weather.setWeather(k as WeatherKind);
        g.toast('날씨 · ' + weathers[k as WeatherKind]);
        break;
      case 'keep':
        g.player.keepInventory = !g.player.keepInventory;
        break;
      case 'warp':
        this.host.close();
        g.warp(k);
        return;
      case 'dragon':
        this.host.close();
        g.resummon();
        return;
      case 'wings': {
        const was = inv.equipment.elytraEquipped;
        if (inv.toggleElytra() === was) g.toast('겉날개와 빈칸을 확인한다.');
        this.selected = -1;
        break;
      }
      case 'armor':
        if (!inv.equipArmor(k as ArmorSlot, s?.itemId ?? null)) g.toast('장비 종류와 빈칸을 확인한다.');
        this.selected = -1;
        break;
      case 'gold':
      case 'full':
        g.preset(a === 'gold');
        this.selected = -1;
        break;
      case 'get':
        if (!inv.addItem(k, g.content.items.get(k)!.maxStack)) full();
        else g.toast(this.name(k) + ' 획득');
        return;
      case 'recipe':
        g.crafting.craft(k, inv, true);
        this.selected = -1;
        break;
      case 'cell': {
        const size = this.grid.length,
          row = this.grid[Math.floor(n / size)];
        if (row[n % size]) row[n % size] = null;
        else if (s && this.grid.flat().filter((i) => i === s.itemId).length < inv.countItem(s.itemId))
          row[n % size] = s.itemId;
        else g.toast('가방에서 재료를 선택한다.');
        break;
      }
      case 'make':
        if (!g.crafting.craftGrid(this.grid, inv, this.current?.modal === 'crafting'))
          g.toast('재료와 빈칸을 확인한다.');
        this.grid.forEach((row) => row.fill(null));
        this.selected = -1;
        break;
      case 'reset':
        this.grid.forEach((row) => row.fill(null));
        this.selected = -1;
        break;
      case 'bag': {
        if (this.current?.modal === 'chest') {
          const source = n < 9 ? inv.hotbar : inv.bag,
            i = n < 9 ? n : n - 9,
            item = source[i];
          if (!item) return;
          const target = g.farm.getOrCreateChest(this.key).slots;
          const merge = target.find(
            (t) =>
              t?.itemId === item.itemId && t.count + item.count <= g.content.items.get(item.itemId)!.maxStack
          );
          if (merge) merge.count += item.count;
          else if (target.includes(null)) target[target.indexOf(null)] = item;
          else return g.toast('상자가 가득 찼다.');
          source[i] = null;
        } else if (s) {
          inv.moveSlot(this.selected, n);
          this.selected = -1;
        } else this.selected = this.stacks[n] ? n : -1;
        break;
      }
      case 'chest': {
        const list = g.farm.getOrCreateChest(this.key).slots,
          item = list[n];
        if (item && inv.addItem(item.itemId, item.count)) list[n] = null;
        else if (item) full();
        break;
      }
      case 'kiln': {
        const sm = g.farm.smelting,
          f = sm.getOrCreateFurnace(this.key),
          key = k as 'fuel' | 'input' | 'output',
          item = f[key];
        if (s && key !== 'output') {
          if (
            key === 'fuel'
              ? !g.content.items.get(s.itemId)?.fuelSeconds
              : !sm.recipes.some((r) => r.input === s.itemId)
          )
            return g.toast('이 칸에 맞는 아이템을 선택한다.');
          if (item && item.itemId !== s.itemId) return g.toast('먼저 화로 칸을 비운다.');
          const count = (item?.count ?? 0) + 1;
          if (count <= g.content.items.get(s.itemId)!.maxStack && inv.removeItem(s.itemId))
            f[key] = { itemId: s.itemId, count };
        } else if (item) {
          if (inv.addItem(item.itemId, item.count)) f[key] = null;
          else full();
        }
        this.selected = -1;
        break;
      }
      case 'trade':
        if (g.trading.executeTrade(k, inv)) g.bus.emit('sound:play', { kind: 'pickup' });
        break;
      case 'camera':
        g.controller.cycleCamera();
        break;
      case 'touch':
        this.host.toggleTouch();
        break;
      case 'time':
        g.farm.time.setTimePreset(k as keyof typeof times);
        g.toast(times[k as keyof typeof times] + ' 설정');
        break;
      case 'save':
        void g.save().then(() => g.toast('월드를 저장했다.'));
        return;
      case 'title':
        return this.host.title();
      case 'launcher':
        void g.save(true).then(() => location.assign(launcherUrl(location)));
        return;
    }
    this.render();
  }
}
