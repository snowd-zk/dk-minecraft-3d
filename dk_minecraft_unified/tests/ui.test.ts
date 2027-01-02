// @vitest-environment happy-dom
import { it, expect, vi, afterEach } from 'vitest';
import { GameApp, GameContent, type StartOptions } from '../src/game/gameApp';
import { Hud, showTitle } from '../src/ui/hud';
import { Modals, launcherUrl } from '../src/ui/modals';
import { Controls } from '../src/ui/controls';

function game(preset: StartOptions['preset'] = 'survival') {
  return new GameApp(new GameContent(), {
    name: '테스트',
    preset,
    seed: 2027,
    mode: 'survival',
    dimension: 'overworld',
    difficulty: 'easy'
  });
}
afterEach(() => {
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});
const get = (selector: string) => document.querySelector<HTMLInputElement>(selector)!;

it('selects and confirms specific saves, preserves the saved tab and clears to an empty list', async () => {
  const g = game();
  const root = document.createElement('div');
  document.body.append(root);
  const confirm = vi.fn(() => true);
  vi.stubGlobal('confirm', confirm);
  const start = vi.fn();
  let worlds = ['a', 'b', 'c', 'd'].map((slotId) => ({ ...g.snapshot(), slotId, name: slotId }));
  const removed: string[][] = [];
  function render(saved = false) {
    showTitle(
      root,
      g.content,
      worlds,
      start,
      async (ids) => {
        removed.push(ids);
        worlds = worlds.filter((w) => !ids.includes(w.slotId));
        render(true);
      },
      saved
    );
  }
  render();
  get('[data-tab=saved]').click();
  expect(get('[data-batch=selected]').disabled).toBe(true);
  get('#select-all').click();
  expect(get('[data-batch=selected]').textContent).toBe('선택 삭제 (4)');
  get('[data-check="1"]').click();
  get('[data-check="3"]').click();
  expect(get('#select-all').indeterminate).toBe(true);
  expect(get('[data-batch=selected]').textContent).toBe('선택 삭제 (2)');
  confirm.mockReturnValueOnce(false);
  get('[data-batch=selected]').click();
  expect(removed).toHaveLength(0);
  get('[data-batch=selected]').click();
  await Promise.resolve();
  expect(removed).toEqual([['a', 'c']]);
  expect(get('[data-tab=saved]').textContent).toBe('저장한 월드 · 2');
  expect(get('.saves').hidden).toBe(false);
  expect(start).not.toHaveBeenCalled();
  get('[data-load="1"]').click();
  expect(start).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ slotId: 'd' }));
  get('[data-del="0"]').click();
  await Promise.resolve();
  expect(get('[data-tab=saved]').classList.contains('active')).toBe(true);
  get('[data-batch=all]').click();
  await Promise.resolve();
  expect(removed).toEqual([['a', 'c'], ['b'], ['d']]);
  expect(get('[data-tab=saved]').textContent).toBe('저장한 월드 · 0');
  expect(get('.saves p').textContent).toBe('저장한 월드가 없다.');
  expect(get('.saves').hidden).toBe(false);
  g.dispose();
});

it('opens and closes the guide via G, mission and quick buttons and links the workbench', () => {
  const g = game();
  document.body.innerHTML = '<canvas></canvas><div id="hud"></div><div id="modal"></div>';
  const hud = new Hud(get('#hud'));
  const modals = new Modals(get('#modal'), {
    game: g,
    touch: false,
    volume: 1,
    close: () => modals.close(),
    toggleTouch: vi.fn(),
    title: vi.fn(),
    setVolume: vi.fn()
  });
  new Controls(
    {
      game: g,
      hud,
      playing: true,
      touch: false,
      get paused() {
        return !!modals.current;
      },
      get guideOpen() {
        return modals.current?.modal === 'guide';
      },
      open: (m) => modals.open(m),
      close: () => modals.close()
    },
    document.querySelector('canvas')!
  );
  const key = (code = 'KeyG') => window.dispatchEvent(new KeyboardEvent('keydown', { code }));
  key('KeyB');
  expect(document.querySelectorAll('.biomes [data-act^="warp:"]')).toHaveLength(14);
  for (const biome of g.content.biomes.listAll())
    expect(get('[data-act="warp:' + biome.id + '"]')).toBeTruthy();
  get('[data-act="tab:end"]').click();
  expect(get('[data-act=dragon]')).toBeTruthy();
  key('Escape');
  key();
  expect(document.querySelectorAll('.guide .tabs button')).toHaveLength(5);
  expect(document.querySelectorAll('.chapters li')).toHaveLength(24);
  expect(document.querySelectorAll('.chapters article')).toHaveLength(7);
  get('[data-act="tab:field"]').click();
  expect(get('.guide').textContent).toContain('가스트 화염구 반사');
  get('[data-act="tab:controls"]').click();
  expect(get('.guide').textContent).toContain('Z로 마지막 건축');
  key();
  expect(modals.current).toBeUndefined();
  get('#quest-fold').click();
  expect(get('#quest-pill').hidden).toBe(true);
  get('#quest-fold').click();
  get('#quest-pill').click();
  expect(get('.chapters .current').textContent).toContain('원목');
  key();
  get('#quick [data-key=G]').click();
  const warp = vi.spyOn(g, 'warp').mockReturnValue(true);
  get('[data-act="warp:plains_sky"]').click();
  expect(warp).toHaveBeenCalledWith('plains_sky');
  modals.open({ modal: 'crafting' });
  get('[data-act=craft-guide]').click();
  expect(get('.fuels').textContent).toContain('석탄');
  expect(get('.guide').textContent).toContain('네더라이트');
  expect(get('.guide').textContent).toContain('수중 호흡 물약');
  get('[data-act=back-table]').click();
  expect(modals.current?.modal).toBe('crafting');
  g.dispose();
});

it('returns to the launcher from both Pages entry points and from offline dist', () => {
  const site = 'https://sample.github.io/dk/';
  const path = 'dk_minecraft_unified/dist/';
  for (const entry of ['', 'index.html', path, path + 'index.html'])
    expect(launcherUrl(new URL(site + entry))).toBe(site + 'launcher.html');
  expect(launcherUrl(new URL('file:///dk/' + path + 'index.html'))).toBe('file:///dk/index.html');
});

it('only lists usable fuels and registered item icons in the crafting guide', () => {
  const g = game();
  const root = document.createElement('div');
  const modals = new Modals(root, {
    game: g, touch: false, volume: 1, close: vi.fn(), toggleTouch: vi.fn(), title: vi.fn(), setVolume: vi.fn()
  });
  modals.open({ modal: 'crafting' });
  root.querySelector<HTMLButtonElement>('[data-act=craft-guide]')!.click();
  const icons = (selector: string) => [...root.querySelectorAll<HTMLElement>(selector)].map(c=>c.dataset.icon);
  const fuels = icons('.fuels [data-icon]');
  expect(fuels).toContain('coal');
  expect(fuels).not.toContain('oak_door_top');
  expect(fuels).toEqual(g.inv.getCreativeCatalog().filter(i=>i.fuelSeconds).map(i=>i.id));
  for (const id of icons('[data-icon]')) expect(g.content.items.get(id!)).toBeDefined();
  g.dispose();
});

it('submits each mode card with its destination, difficulty and inventory choice', () => {
  const root = document.createElement('div');
  document.body.append(root);
  const start = vi.fn();
  showTitle(root, new GameContent(), [], start, vi.fn());
  expect(document.querySelectorAll('[data-preset]')).toHaveLength(4);
  expect(get('.footnote').textContent).toMatch(/3개 차원.*14개 바이옴.*28종 성취도.*15초/);
  expect([...document.querySelectorAll('#difficulty option')].map(o => o.textContent))
    .toEqual(['평화로움', '쉬움', '보통', '어려움']);
  expect(get('#keep').checked).toBe(true);
  get('#keep').click();
  for (const [preset, dimension, mode, difficulty] of [
    ['survival', 'overworld', 'survival', 'easy'],
    ['ocean', 'overworld', 'survival', 'easy'],
    ['builder', 'overworld', 'creative', 'peaceful'],
    ['boss_rush', 'end', 'survival', 'normal']
  ]) {
    get('[data-preset=' + preset + ']').click();
    expect(get('[data-preset].active').dataset.preset).toBe(preset);
    expect(get('[data-dim].active').dataset.dim).toBe(dimension);
    get('form .primary').click();
    expect(start).toHaveBeenLastCalledWith(expect.objectContaining({
      preset, dimension, mode, difficulty, keepInventory: false,
      biomeId: preset === 'ocean' ? 'warm_coral_ocean' : undefined
    }), undefined);
  }
  expect(get('[data-dim=overworld]').disabled).toBe(true);
  get('[data-dim=nether]').click();
  get('#difficulty').value = 'hard';
  get('form .primary').click();
  expect(start).toHaveBeenLastCalledWith(expect.objectContaining({
    preset: 'boss_rush', dimension: 'nether', difficulty: 'hard'
  }), undefined);
});

it('filters the four achievement tiers without changing overall rank or progress', () => {
  const g = game('ocean');
  document.body.innerHTML = '<div id="modal"></div>';
  const modals = new Modals(get('#modal'), {
    game: g, touch: false, volume: 1, close: vi.fn(), toggleTouch: vi.fn(), title: vi.fn(), setVolume: vi.fn()
  });
  modals.open({ modal: 'guide' });
  get('[data-act="tab:achievements"]').click();
  expect(document.querySelectorAll('.achievement')).toHaveLength(28);
  expect(document.querySelectorAll('.achievement.done')).toHaveLength(2);
  for (const tier of ['bronze', 'silver', 'gold', 'legendary'])
    expect(get('.achievement.' + tier + ' .tier')).toBeTruthy();
  for (const [category, count] of Object.entries({ ocean: 5, combat: 7, builder: 5, explore: 6, master: 5, all: 28 })) {
    get('[data-act="achievement:' + category + '"]').click();
    expect(document.querySelectorAll('.achievement')).toHaveLength(count);
    expect(get('.rank-badge').textContent).toBe(g.achievements.getRankTitle());
    expect(get('.quest-summary progress').getAttribute('value')).toBe('2');
    expect(get('.quest-summary progress').getAttribute('max')).toBe('28');
    if (category === 'ocean') expect(get('.achievements').textContent).toContain('신전의 비밀');
  }
  g.dispose();
});

it('changes hard difficulty, weather and keep inventory in the current preset', () => {
  const g = game('ocean');
  document.body.innerHTML = '<div id="modal"></div>';
  const modals = new Modals(get('#modal'), {
    game: g, touch: false, volume: 1, close: vi.fn(), toggleTouch: vi.fn(), title: vi.fn(), setVolume: vi.fn()
  });
  modals.open({ modal: 'settings' });
  expect(get('.settings').textContent).toContain('바다 탐험');
  expect(document.querySelectorAll('#difficultySetting option')).toHaveLength(4);
  get('#difficultySetting').value = 'hard';
  get('#difficultySetting').dispatchEvent(new Event('input', { bubbles: true }));
  for (const weather of ['rain', 'snow', 'storm', 'clear']) {
    get('[data-act="weather:' + weather + '"]').click();
    expect(g.effectiveWeather).toBe(weather);
  }
  get('[data-act=keep]').click();
  expect(get('[data-act=keep]').getAttribute('aria-pressed')).toBe('false');
  expect(g.snapshot().player).toMatchObject({ difficulty: 'hard', keepInventory: false });
  g.dispose();
});

it('renders ten air bubbles, all six buffs and the local weather, then clears them on surfacing', () => {
  const g = game('ocean');
  document.body.innerHTML = '<div id="hud"></div>';
  const hud = new Hud(get('#hud'));
  g.weather.setWeather('storm');
  const original = { ...g.player };
  Object.assign(g.player, {
    submerged: true, oxygen: 9, inBoat: true, regenTimer: 12,
    waterBreathingTimer: 90, fireResistanceTimer: 90, nightVisionTimer: 90, speedTimer: 60
  });
  hud.update(g, 60);
  expect(get('#oxygen').hidden).toBe(false);
  expect(document.querySelectorAll('#oxygen > svg')).toHaveLength(10);
  expect(get('#oxygen').getAttribute('aria-label')).toBe('산소 4.5/10');
  expect(document.querySelectorAll('#buffs .buff')).toHaveLength(6);
  expect(get('#location').textContent).toContain('⛈️');
  expect(get('#builder-bar').hidden).toBe(true);
  Object.assign(g.player, original, {
    inBoat: false, submerged: false, regenTimer: 0, waterBreathingTimer: 0, fireResistanceTimer: 0,
    nightVisionTimer: 0, speedTimer: 0
  });
  hud.update(g, 60);
  expect(get('#oxygen').hidden).toBe(true);
  expect(get('#buffs').hidden).toBe(true);
  g.dispose();
});

it('selects brushes and blueprints, stamps with Shift and undoes with Z or the toolbar', () => {
  const g = game('builder');
  document.body.innerHTML = '<canvas></canvas><div id="hud"></div>';
  const hud = new Hud(get('#hud'));
  const canvas = document.querySelector('canvas')!;
  new Controls({ game: g, hud, playing: true, paused: false, touch: false, open: vi.fn(), close: vi.fn() }, canvas);
  hud.update(g, 60);
  expect(get('#builder-bar').hidden).toBe(false);
  expect(document.querySelectorAll('[data-brush]')).toHaveLength(3);
  expect(document.querySelectorAll('[data-blueprint]')).toHaveLength(4);
  get('[data-brush=wall_3x3]').click();
  get('[data-blueprint=tower]').click();
  expect(g.builder).toMatchObject({ brush: 'wall_3x3', blueprint: 'tower' });
  const stamp = vi.spyOn(g, 'stampSelectedBlueprint');
  const use = vi.spyOn(g, 'use');
  const undo = vi.spyOn(g, 'undoBuild');
  get('[data-build=stamp]').click();
  expect(stamp).toHaveBeenCalledOnce();
  canvas.dispatchEvent(new MouseEvent('mousedown', { button: 2, bubbles: true, shiftKey: true }));
  expect(use).toHaveBeenCalledWith(true);
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyZ' }));
  get('[data-build=undo]').click();
  expect(undo).toHaveBeenCalledTimes(2);
  g.dispose();
});

it('keeps all saved worlds on cancellation and deletes every slot only after confirmation', async () => {
  const g = game();
  const root = document.createElement('div');
  document.body.append(root);
  const worlds = ['first', 'second', 'third'].map(slotId => ({ ...g.snapshot(), slotId }));
  const del = vi.fn().mockResolvedValue(undefined);
  const confirm = vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true);
  vi.stubGlobal('confirm', confirm);
  showTitle(root, g.content, worlds, vi.fn(), del, true);
  get('[data-check="1"]').click();
  get('[data-batch=all]').click();
  expect(del).not.toHaveBeenCalled();
  expect(get('[data-check="1"]').checked).toBe(true);
  get('[data-batch=all]').click();
  await Promise.resolve();
  expect(confirm).toHaveBeenCalledWith(expect.stringContaining('전체 월드 3개'));
  expect(del).toHaveBeenCalledOnce();
  expect(del).toHaveBeenCalledWith(['first', 'second', 'third']);
  g.dispose();
});

it('keeps the mission counter outside the title that can be truncated on small screens', () => {
  const g = game('builder');
  document.body.innerHTML = '<div id="hud"></div>';
  const hud = new Hud(get('#hud'));
  hud.update(g, 60);
  const pill = get('#quest-pill');
  expect(pill.title).toBe(pill.textContent);
  expect(pill.lastChild?.textContent?.trim()).toBe('0/3');
  g.dispose();
});
