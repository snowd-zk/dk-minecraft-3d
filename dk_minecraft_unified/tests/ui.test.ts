// @vitest-environment happy-dom
import { it, expect, vi, afterEach } from 'vitest';
import { GameApp, GameContent } from '../src/game/gameApp';
import { Hud, showTitle } from '../src/ui/hud';
import { Modals, launcherUrl } from '../src/ui/modals';
import { Controls } from '../src/ui/controls';

function game() {
  return new GameApp(new GameContent(), {
    name: '테스트',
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
  const key = () => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyG' }));
  key();
  expect(document.querySelectorAll('.guide .tabs button')).toHaveLength(4);
  expect(document.querySelectorAll('.chapters li')).toHaveLength(15);
  expect(document.querySelectorAll('.chapters article')).toHaveLength(5);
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
