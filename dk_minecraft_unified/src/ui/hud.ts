import { presetDefaults, type GameApp, type GameContent, type StartOptions } from '../game/gameApp';
import type { Difficulty, GameMode, PlayPreset, WeatherKind, WorldSaveSnapshot } from '../core/contracts';
import { ACHIEVEMENTS } from '../systems/achievementSystem';
import { BLUEPRINTS, type BlueprintId, type BrushMode } from '../systems/builderSystem';
import { playPresets, modes, difficulties, escapeText as esc, options, slot, paint } from './common';

export const brushLabels: Record<BrushMode, string> = {
  single: '1×1',
  floor_3x3: '3×3 바닥',
  wall_3x3: '3×3 벽'
};
export const blueprintLabels: Record<BlueprintId, string> = {
  cabin: '오두막',
  lighthouse: '등대',
  tower: '망루',
  bridge: '다리'
};
export const weatherIcons: Record<WeatherKind, string> = { clear: '☀️', rain: '🌧️', snow: '❄️', storm: '⛈️' };

const glyphs: Record<string, string> = {
  D: '1e11111111111e',
  K: '11121418141211',
  M: '111b1515111111',
  I: '1f04040404041f',
  N: '11191915131311',
  E: '1f10101e10101f',
  C: '0f10101010100f',
  R: '1e11111e141211',
  A: '0e11111f111111',
  F: '1f10101e101010',
  T: '1f040404040404',
  '3': '1e01010e01011e'
};
function logo() {
  let left = 0;
  const paths = Array.from('DK MINECRAFT 3D', (ch) => {
    if (ch === ' ') {
      left += 3;
      return '';
    }
    let d = '';
    for (let i = 0; i < 7; i++)
      for (let j = 0; j < 5; j++)
        if (parseInt(glyphs[ch].slice(i * 2, i * 2 + 2), 16) & (16 >> j)) d += `M${left + j} ${i}h1v1h-1Z`;
    left += 6;
    return `<path d="${d}" fill="${left < 13 ? '#ffda63' : left > 70 ? '#98ef70' : '#fffef1'}"/>`;
  }).join('');
  return `<svg role="img" aria-label="DK MINECRAFT 3D" viewBox="-1 -1 ${left + 1} 10" shape-rendering="crispEdges"><g id="letters">${paths}</g><use href="#letters" y="0.8" opacity=".38"/><use href="#letters"/></svg>`;
}
export function showTitle(
  root: HTMLElement,
  c: GameContent,
  worlds: WorldSaveSnapshot[],
  start: (o: StartOptions, save?: WorldSaveSnapshot) => void,
  del: (ids: string[]) => Promise<void>,
  savedTab = false
) {
  root.hidden = false;
  const dims = c.dimensions.listAll();
  root.innerHTML = `<section class="launch"><div class="kicker"><i></i> DK ADVENTURES　/　통합 완전판 v2.0</div>
 <h1>${logo()}</h1>
 <div class="panel">
 ${worlds.length ? `<button class="primary resume">이어하기　▶　${esc(worlds[0].name)}</button>` : ''}
 <div class="tabs"><button data-tab="new" class="active">새 월드</button><button data-tab="saved">저장한 월드 · ${worlds.length}</button></div>
 <form><div><h3>플레이 모드</h3><div class="presets">${playPresets
   .map(
     (p, i) =>
       `<button type="button" data-preset="${p.id}" class="${i ? '' : 'active'}" aria-pressed="${!i}"><b><i>${p.icon}</i>${p.name}</b><small>${p.detail}</small></button>`
   )
   .join('')}</div>
 <h3>출발 지점</h3><div class="destinations">${dims
   .map((d, i) => {
     const b = c.biomes.get(d.defaultBiomeId)!;
     return `<button type="button" data-dim="${esc(d.id)}" class="${i ? '' : 'active'}" style="--land:${b.previewColor};--sky:${b.atmosphere.skyColor}"><span></span>${esc(d.name)}<small></small></button>`;
   })
   .join('')}</div>
 </div><div><div class="pair"><label>게임 모드<select id="mode">${options(modes, 'survival')}</select></label><label>난이도<select id="difficulty">${options(difficulties, 'easy')}</select></label></div>
 <label class="check"><input type="checkbox" id="keep" checked>사망 시 아이템 보존</label>
 <div class="pair"><label>월드 이름<input id="name" maxlength="28" placeholder="DK의 모험 ${worlds.length + 1}"></label><label>시드<input id="seed" type="number" min="-2147483648" max="2147483647" placeholder="무작위"></label></div>
 <button class="primary">모험 시작　▶</button></div></form>
 <div class="saves" hidden>
 ${
   worlds.length
     ? `<div class="save-tools">
 <label><input type="checkbox" id="select-all">전체 선택</label>
 <button data-batch="selected" disabled>선택 삭제 (0)</button>
 <button data-batch="all">전체 삭제</button></div>`
     : ''
 }
 ${worlds.map((s, i) => `<div class="save"><label><input type="checkbox" data-check="${i}" aria-label="${esc(s.name)} 선택"></label><button data-load="${i}">${esc(s.name)}<small>${esc(c.dimensions.get(s.player.dimension)?.name ?? '')} · ${s.dayNumber}일째 · 시드 ${s.seed} · ${new Date(s.updatedAt).toLocaleString('ko-KR')}</small></button><button data-del="${i}">삭제</button></div>`).join('') || '<p>저장한 월드가 없다.</p>'}</div></div>
 <div class="footnote">${dims.length}개 차원　·　${c.biomes.listAll().length}개 바이옴　·　${ACHIEVEMENTS.length}종 성취도　·　15초마다 자동 저장</div></section>`;
  let dimension = dims[0].id;
  let preset: PlayPreset = 'survival';
  const form = root.querySelector('form')!;
  const field = (id: string) => root.querySelector<HTMLInputElement>('#' + id)!;
  // Keep the selectable destinations in sync with the preset spawn rules.
  const landing = (dim: string) => {
    const id = presetDefaults[preset].biomeId;
    return id && c.biomes.get(id)?.dimension === dim ? id : undefined;
  };
  const sync = () => {
    for (const t of root.querySelectorAll<HTMLElement>('[data-preset]')) {
      t.classList.toggle('active', t.dataset.preset === preset);
      t.setAttribute('aria-pressed', String(t.dataset.preset === preset));
    }
    field('mode').disabled = preset === 'builder' || preset === 'ocean';
    field('difficulty').disabled = preset === 'builder';
    for (const t of root.querySelectorAll<HTMLButtonElement>('[data-dim]')) {
      const d = c.dimensions.get(t.dataset.dim!)!;
      t.disabled = (preset === 'ocean' && d.id !== 'overworld') ||
        (preset === 'boss_rush' && d.id !== 'end' && d.id !== 'nether');
      t.classList.toggle('active', d.id === dimension);
      t.querySelector('small')!.textContent =
        d.id === 'end' ? '드래곤 전투' : c.biomes.get(landing(d.id) ?? d.defaultBiomeId)!.name;
    }
  };
  const choose = (id: PlayPreset) => {
    preset = id;
    const defaults = presetDefaults[id];
    if (c.dimensions.has(defaults.dimension)) dimension = defaults.dimension;
    field('mode').value = defaults.mode;
    field('difficulty').value = defaults.difficulty;
    sync();
  };
  sync();
  const checks = [...root.querySelectorAll<HTMLInputElement>('[data-check]')];
  const selected = () => checks.filter((c) => c.checked).map((c) => worlds[Number(c.dataset.check)]);
  const all = root.querySelector<HTMLInputElement>('#select-all');
  const remove = root.querySelector<HTMLButtonElement>('[data-batch="selected"]');
  root.onchange = (e) => {
    if (!all || !remove) return;
    if (e.target === all) checks.forEach((c) => (c.checked = all.checked));
    const n = selected().length;
    all.checked = n === worlds.length;
    all.indeterminate = n > 0 && !all.checked;
    remove.disabled = n === 0;
    remove.textContent = '선택 삭제 (' + n + ')';
  };
  const value = (k: string) => field(k).value;
  const play = (save?: WorldSaveSnapshot) =>
    start(
      {
        name: value('name').trim() || 'DK의 모험 ' + (worlds.length + 1),
        seed: value('seed') === '' ? Math.floor(Math.random() * 2147483647) : Number(value('seed')),
        dimension,
        mode: value('mode') as GameMode,
        difficulty: value('difficulty') as Difficulty,
        preset,
        biomeId: landing(dimension),
        keepInventory: field('keep').checked
      },
      save
    );
  form.onsubmit = (e) => {
    e.preventDefault();
    play();
  };
  const selectTab = (tab: string) => {
    form.hidden = tab !== 'new';
    root.querySelector<HTMLElement>('.saves')!.hidden = !form.hidden;
    root
      .querySelectorAll<HTMLElement>('[data-tab]')
      .forEach((t) => t.classList.toggle('active', t.dataset.tab === tab));
  };
  root.onclick = async (e) => {
    if (root.inert) return;
    const b = (e.target as Element).closest('button');
    if (!b) return;
    const { tab, dim, load, del: index } = b.dataset;
    if (tab) selectTab(tab);
    if (b.dataset.preset) choose(b.dataset.preset as PlayPreset);
    if (dim) {
      dimension = dim;
      sync();
    }
    if (load !== undefined || b.classList.contains('resume')) play(worlds[Number(load ?? 0)]);
    if (index !== undefined || b.dataset.batch) {
      const targets =
        index !== undefined ? [worlds[Number(index)]] : b.dataset.batch === 'all' ? worlds : selected();
      const label =
        targets.length === 1
          ? '「' + targets[0].name + '」 월드'
          : (b.dataset.batch === 'all' ? '전체' : '선택한') + ' 월드 ' + targets.length + '개';
      if (!targets.length || !confirm(label + '를 삭제할까요? 삭제한 월드는 복구할 수 없습니다.')) return;
      root.inert = true;
      try {
        await del(targets.map((s) => s.slotId));
      } finally {
        root.inert = false;
      }
    }
  };
  if (savedTab) selectTab('saved');
}
const symbols = [
  ['#ff5857', 'M1 2h3v1h2V2h3v1h1v3H9v1H8v1H7v1H6v1H4V9H3V8H2V7H1V6H0V3h1Z', 'M1 3h2v1H1z'],
  ['#cfdef4', 'M2 1h1v2h4V1h1v1h2v4H8v4H2V6H0V2h2Z', 'M2 4h2v1H2z'],
  ['#ffa662', 'M4 1h5v1h1v4H9v1H6v1H4v1H3v1H0V7h2V5h1V3h1Z', 'M5 2h2v1H5z'],
  ['#59c6ff', 'M3 0h4v1h2v2h1v4H9v2H7v1H3V9H1V7H0V3h1V1h2Z', 'M3 2h2v1H3zM2 3h1v2H2z']
];
function meter(n: number, k: number) {
  const [color, path, shine] = symbols[k];
  return Array.from(
    { length: 10 },
    (_, i) =>
      `<svg viewBox="-1 -1 12 12" shape-rendering="crispEdges"><path d="${path}" fill="#352e34" stroke="#100f14" stroke-width="1.6"/><svg width="${Math.max(0, Math.min(10, (n - 2 * i) * 5))}" height="11"><path d="${path}" fill="${color}"/><path fill="#fff" opacity=".8" d="${shine}"/></svg></svg>`
  ).join('');
}
export type NoticeTone = 'info' | 'success' | 'badge' | 'epic';
export class Hud {
  debug = false;
  private stats = '';
  private hot = '';
  private air = '';
  private buffs = '';
  private tools = '';
  private mapTime = -Infinity;
  private mineBar: HTMLElement;
  private awards: string[] = [];
  private awardShown = false;
  private read = (id: string) => document.getElementById(id)!;
  constructor(readonly root: HTMLElement) {
    root.innerHTML = `<nav id="quick">${[
      ['가방', 'E'],
      ['<span>바이옴 </span>워프', 'B'],
      ['시점', 'V'],
      ['가이드', 'G'],
      ['설정', 'Esc'],
      ['정보', 'F3']
    ]
      .map(([label, key]) => `<button data-key="${key}">${label}<kbd>${key}</kbd></button>`)
      .join('')}</nav>
   <div id="quest-row"><button id="quest-pill" data-key="G"></button>
   <button id="quest-fold" aria-controls="quest-pill" aria-expanded="true" aria-label="미션 접기">−</button>
   <div id="buffs" hidden></div></div>
   <div id="boss" hidden></div><aside id="map"><canvas id="radar" width="128" height="128"></canvas><div id="location"></div></aside>
   <pre id="debug" hidden></pre><div id="cross"></div>
   <div id="mine-bar" role="progressbar" aria-label="채굴" hidden><i></i></div>
   <div id="hint" hidden></div><div id="flight" hidden></div>
   <section id="belt"><div id="belt-top"><div id="builder-bar" role="toolbar" aria-label="건축 도구" hidden>
   <div class="tool-row"><span class="cap">브러시<kbd>R</kbd></span>${Object.entries(brushLabels)
     .map(([id, label]) => `<button data-brush="${id}">${label}</button>`)
     .join('')}<button data-build="undo">되돌리기<kbd>Z</kbd></button></div>
   <div class="tool-row"><span class="cap">설계도<kbd>T</kbd></span>${BLUEPRINTS.map(
     (b) => `<button data-blueprint="${b.id}" title="${b.name} · ${b.size}">${blueprintLabels[b.id]}</button>`
   ).join('')}<button data-build="stamp"><span>설계도 </span>설치</button></div></div>
   <div id="held"></div><div id="oxygen" hidden></div></div><div id="stats"></div><div id="hot"></div></section>
   <div id="pad"><div id="stick"><i></i></div><div id="thumbs">
   <button data-touch="attack">공격<small>채굴</small></button><button data-touch="use">사용<small>설치</small></button>
   <button data-touch="jump">점프<small>활공</small></button><button data-touch="rocket">로켓<small>길게 시점</small></button></div></div>`;
    this.mineBar = root.querySelector<HTMLElement>('#mine-bar')!;
  }
  updateMining(progress: number) {
    if (progress <= 0) {
      if (!this.mineBar.hidden) this.mineBar.hidden = true;
      return;
    }
    this.mineBar.hidden = false;
    const percent = Math.max(1, Math.round(progress * 100));
    this.mineBar.setAttribute('aria-valuenow', String(percent));
    this.mineBar.style.setProperty('--mined', percent + '%');
  }
  toggleQuest() {
    const pill = this.read('quest-pill');
    const button = this.read('quest-fold');
    pill.hidden = !pill.hidden;
    button.textContent = pill.hidden ? '★' : '−';
    button.setAttribute('aria-expanded', String(!pill.hidden));
    button.setAttribute('aria-label', pill.hidden ? '미션 펼치기' : '미션 접기');
  }
  notify(text: string, tone: NoticeTone = 'info') {
    if (tone === 'badge' || tone === 'epic') {
      // Awards arrive in bursts. Show one at a time.
      this.awards.push((tone === 'badge' ? '🏆  트로피 획득 · ' : '') + text);
      if (!this.awardShown) this.showAward();
      return;
    }
    const box = this.post(tone === 'success' ? 'quest-award' : 'toast', text);
    setTimeout(() => box.remove(), 2400);
  }
  private post(kind: string, text: string) {
    const box = document.createElement('div');
    box.className = kind;
    box.textContent = text;
    const el = this.read('messages');
    el.querySelector('.' + kind)?.remove();
    el.append(box);
    return box;
  }
  private showAward() {
    const awards = this.awards,
      text = awards.shift();
    this.awardShown = text !== undefined;
    if (text === undefined) return;
    const box = this.post('award', text);
    setTimeout(
      () => {
        box.remove();
        if (awards === this.awards) this.showAward();
      },
      awards.length ? 2200 : 4200
    );
  }
  clearNotices() {
    this.awards = [];
    this.awardShown = false;
    this.read('messages').replaceChildren();
  }
  updateAim(g: GameApp, touch: boolean, aim = g.aim()) {
    const { mob } = aim;
    const action = g.hint(aim);
    let target = '';
    if (mob) {
      const name = g.content.registry.get(mob.type)?.name ?? mob.type;
      target = (mob.isBurning ? '🔥 ' : '') + name + ' ' + Math.ceil(mob.hp) + '/' + mob.maxHp;
      if (mob.type === 'villager' && mob.aiState === 'flee') target += ' · 대피 중';
      if (mob.type === 'piglin' && mob.aiState === 'bartering') target += ' · 교환 중';
    }
    this.read('cross').classList.toggle('combat', !!mob);
    const hint = this.read('hint');
    const text = [target, action && (touch ? '사용' : '우클릭') + ' · ' + action].filter(Boolean).join('　');
    if (hint.hidden === Boolean(text)) hint.hidden = !text;
    if (hint.textContent !== text) hint.textContent = text;
  }
  update(g: GameApp, fps: number) {
    const p = g.player,
      inv = g.inv,
      w = g.world,
      b = g.biome,
      dim = g.content.dimensions.get(p.dimension)!,
      boss = g.boss;
    const { current, completed, total, count } = g.quests.getProgressSummary();
    const pill = this.read('quest-pill');
    const label = current
      ? '★ ' + (completed + 1) + ' · ' + current.title + ' ' + count + '/' + current.goal
      : '★ 모든 미션 완료 · ' + total + '/' + total;
    if (pill.title !== label) {
      pill.title = label;
      const title = document.createElement('span');
      title.textContent = current ? '★ ' + (completed + 1) + ' · ' + current.title : '★ 모든 미션 완료';
      pill.replaceChildren(title, ' ' + (current ? count + '/' + current.goal : total + '/' + total));
    }
    const effects: [mark: string, name: string, time: number][] = [
      ['🛡️', '황금 보호막', g.regenTimer],
      ['💧', '수중 호흡', p.waterBreathingTimer ?? 0],
      ['🔥', '화염 저항', p.fireResistanceTimer ?? 0],
      ['👁️', '야간 투시', p.nightVisionTimer ?? 0],
      ['⚡', '신속', p.speedTimer ?? 0]
    ];
    const badge = (mark: string, name: string, seconds?: number) => {
      const label = name + (seconds ? ' ' + seconds + '초' : '');
      return `<span class="buff" title="${label}" aria-label="${label}"><i>${mark}</i>${seconds ? `<b>${seconds}<small>초</small></b>` : ''}</span>`;
    };
    const buffs =
      effects
        .filter(([, , time]) => time > 0)
        .map(([mark, name, time]) => badge(mark, name, Math.ceil(time - 1e-8)))
        .join('') + (p.inBoat ? badge('⛵', '보트 항해') : '');
    if (this.buffs !== buffs) {
      this.buffs = buffs;
      const box = this.read('buffs');
      box.hidden = !buffs;
      box.innerHTML = buffs;
    }
    const maxAir = p.maxOxygen ?? 20,
      oxygen = p.oxygen ?? maxAir;
    // Ten bubbles, drawn in half steps like the hearts.
    const air = p.submerged || oxygen < maxAir ? String(Math.ceil((oxygen / maxAir) * 20 - 1e-8)) : '';
    if (this.air !== air) {
      this.air = air;
      const box = this.read('oxygen');
      box.hidden = !air;
      box.setAttribute('aria-label', '산소 ' + Number(air) / 2 + '/10');
      box.innerHTML = air ? meter(Number(air), 3) : '';
    }
    const building = g.held === 'builder_wand' || p.playPreset === 'builder';
    const tools = building ? g.builder.brush + ',' + g.builder.blueprint : '';
    if (this.tools !== tools) {
      this.tools = tools;
      const bar = this.read('builder-bar');
      bar.hidden = !building;
      this.root.classList.toggle('building', building);
      for (const t of bar.querySelectorAll<HTMLElement>('[data-brush],[data-blueprint]')) {
        const on = t.dataset.brush === g.builder.brush || t.dataset.blueprint === g.builder.blueprint;
        t.classList.toggle('active', on);
        t.setAttribute('aria-pressed', String(on));
      }
    }
    const bar = this.read('boss');
    bar.hidden = !boss?.visible;
    if (boss?.visible)
      bar.innerHTML = `${esc(boss.title)}${boss.subtitle ? ' · ' + esc(boss.subtitle) : ''}　${Math.ceil(boss.hp)} / ${boss.maxHp}<div class="track"><i style="width:${(100 * boss.hp) / boss.maxHp}%"></i></div>`;
    const hot = JSON.stringify([inv.selectedSlot, inv.hotbar]);
    if (hot !== this.hot) {
      this.hot = hot;
      this.read('hot').innerHTML = inv.hotbar
        .map((s, i) => slot(g, s, 'hot:' + i, i === inv.selectedSlot, String(i + 1)))
        .join('');
      paint(this.read('hot'), g.content);
      this.read('held').textContent = g.content.items.get(g.held ?? '')?.name ?? '빈손';
    }
    const armor = inv.getTotalArmorDefense();
    const stats = [p.hp, armor, p.hunger, p.xp].join();
    if (this.stats !== stats) {
      this.stats = stats;
      this.read('stats').innerHTML =
        `<div aria-label="체력 ${p.hp}">${meter(p.hp, 0)}</div><div aria-label="갑옷 ${armor}">${meter(armor, 1)}</div><div aria-label="배고픔 ${p.hunger}">${meter(p.hunger, 2)}</div><div class="track"><i style="width:${p.xp % 100}%"></i><b>${p.level}</b></div>`;
    }
    const flight = this.read('flight');
    flight.hidden = !(p.isFlying || p.isGliding);
    if (!flight.hidden)
      flight.textContent = `고도 ${Math.round(p.y)} m　${Math.round(Math.hypot(p.vx, p.vy, p.vz))} m/s　로켓 ${inv.countItem('firework_rocket')}`;
    const debug = this.read('debug');
    debug.hidden = !this.debug;
    if (this.debug) {
      const l = w.getLight(p.x, p.y + 1, p.z);
      debug.textContent = [
        fps + ' FPS　XYZ ' + [p.x, p.y, p.z].map((n) => n.toFixed(1)).join(' '),
        '청크 ' + Math.floor(p.x / 16) + ', ' + Math.floor(p.z / 16) + ' · 로드 ' + w.chunks.size,
        dim.name + ' · ' + b.name,
        b.id,
        '하늘빛 ' + l.sky + ' · 블록 빛 ' + l.block,
        '활성 몹 ' + g.mobs.listInDimension(p.dimension).filter((m) => m.mesh?.visible).length,
        '방어력 ' + armor + ' · 겉날개 ' + (p.equipment.elytraEquipped ? 'ON' : 'OFF'),
        ...Object.values(p.equipment)
          .filter((v) => typeof v === 'string')
          .map((id) => g.content.items.get(String(id))?.name)
      ].join('\n');
    }
    if (performance.now() - this.mapTime > 320) {
      this.drawMap(g);
      this.mapTime = performance.now();
    }
  }
  private drawMap(g: GameApp) {
    const p = g.player,
      w = g.world,
      time = g.farm.time;
    const minutes = Math.floor(((time.dayClock + 0.25) % 1) * 1440);
    const dim = g.content.dimensions.get(p.dimension);
    // Sunless dimensions have no weather to report.
    const weather = dim?.hasDayNightCycle ? weatherIcons[g.effectiveWeather] + ' ' : '';
    const location = `${dim?.name} · ${g.biome.name}  ${weather}${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
    const el = this.read('location');
    if (el.textContent !== location) el.textContent = location;
    const ctx = (this.read('radar') as HTMLCanvasElement).getContext('2d');
    if (!ctx) return;
    for (let i = -16; i < 16; i++)
      for (let j = -16; j < 16; j++) {
        const x = Math.floor(p.x) + i * 2,
          z = Math.floor(p.z) + j * 2,
          b = w.getBiomeAt(x, z);
        ctx.fillStyle = b.previewColor;
        ctx.fillRect(64 + i * 4, 64 + j * 4, 4, 4);
        if (!w.getChunk(Math.floor(x / 16), Math.floor(z / 16))) continue;
        const y = w.getSurfaceY(x, z),
          top = w.getBlock(x, y + 1, z);
        ctx.fillStyle =
          y < 0 ? '#151126' : w.blocks.get(w.blocks.isLiquid(top) ? top : w.getBlock(x, y, z)).mapColor;
        ctx.globalAlpha = 0.72;
        ctx.fillRect(64 + i * 4, 64 + j * 4, 4, 4);
        ctx.globalAlpha = 1;
      }
    ctx.save();
    ctx.translate(64, 64);
    ctx.rotate(-p.yaw);
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.lineTo(7, 8);
    ctx.lineTo(0, 5);
    ctx.lineTo(-7, 8);
    ctx.closePath();
    ctx.strokeStyle = '#201926';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.fill();
    ctx.restore();
  }
}
