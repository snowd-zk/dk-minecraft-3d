import type { GameContent, GameApp } from '../game/gameApp';
import type { InventoryStack, GameEventMap, PlayPreset } from '../core/contracts';
export type Modal = GameEventMap['ui:open_modal'];
export const playPresets: { id: PlayPreset; icon: string; name: string; detail: string }[] = [
  { id: 'survival', icon: '⛏️', name: '생존 모드', detail: '채집·제작·몬스터 전투' },
  { id: 'ocean', icon: '🔱', name: '바다 탐험', detail: '해저 신전·삼지창·보트' },
  { id: 'builder', icon: '🧱', name: '건축 모드', detail: '무한 블록·브러시·설계도' },
  { id: 'boss_rush', icon: '🐉', name: '보스 도전', detail: '네더·엔드 전투 장비 지급' }
];
export const modes = { survival: '서바이벌', creative: '크리에이티브' };
export const difficulties = { peaceful: '평화로움', easy: '쉬움', normal: '보통', hard: '어려움' };
export const cameras = { third_back: '뒤에서 보기', first_person: '1인칭', third_front: '앞에서 보기' };
export const escapeText = (value: string) =>
  value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
export function explorer({ biomes, dimensions }: GameContent) {
  const all = biomes.listAll();
  return dimensions.listAll().map((d) => ({ ...d, biomes: all.filter((b) => b.dimension === d.id) }));
}
export const options = (labels: Record<string, string>, current: string) =>
  Object.entries(labels)
    .map(([id, label]) => `<option value="${id}" ${id === current ? 'selected' : ''}>${label}</option>`)
    .join('');
export const icon = (id: string) => `<canvas width="48" height="48" data-icon="${escapeText(id)}"></canvas>`;
export function paint(el: HTMLElement, { atlas, items, blocks }: GameContent) {
  for (const c of el.querySelectorAll<HTMLCanvasElement>('canvas[data-icon]'))
    atlas.renderItemIcon(c, c.dataset.icon!, items, blocks);
}
export function slot(g: GameApp, s: InventoryStack | null, action: string, selected = false, label = '') {
  const name = escapeText(
    (label ? label + ' ' : '') + (s ? (g.content.items.get(s.itemId)?.name ?? s.itemId) : '빈칸')
  );
  return `<button class="slot ${selected ? 'selected' : ''}" title="${name}" aria-label="${name}" data-act="${action}">${s ? icon(s.itemId) : ''}${s && s.count > 1 ? '<b>' + s.count + '</b>' : ''}</button>`;
}
