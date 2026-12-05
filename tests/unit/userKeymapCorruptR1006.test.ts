/**
 * R1006：损坏的用户键位覆盖不得炸壳——单条未知修饰键（Control+Alt+N）在档里，
 * palette/键帽格式化会 parseAccelerator 抛出、整座工作台落错误边界。读档按条过滤，
 * 坏条目回落到默认键；合规覆盖照常生效。
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { readUserKeymap, USER_KEYMAP_KEY, resetUserKeymapCacheForTest } from '../../src/app/userKeymap';
import { registerCommands, resetCommandsForTest, type CommandContext } from '../../src/app/commands/registry';
import { toPaletteItems, commandAcceleratorLabel } from '../../src/app/commands';

const makeStorage = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
    setItem: (k: string, v: string) => { m.set(k, String(v)); },
    removeItem: (k: string) => { m.delete(k); },
    _map: m,
  };
};
let saved: unknown;
beforeEach(() => {
  saved = (globalThis as Record<string, unknown>).localStorage;
  (globalThis as Record<string, unknown>).localStorage = makeStorage();
  resetUserKeymapCacheForTest();
  resetCommandsForTest();
});
afterEach(() => {
  if (saved === undefined) delete (globalThis as Record<string, unknown>).localStorage;
  else (globalThis as Record<string, unknown>).localStorage = saved;
  resetUserKeymapCacheForTest();
  resetCommandsForTest();
});

describe('R1006：坏键位覆盖按条过滤', () => {
  it('未知修饰键/空键条目被丢弃，合规覆盖保留', () => {
    (globalThis as Record<string, unknown>).localStorage = makeStorage();
    const storage = (globalThis as Record<string, unknown>).localStorage as unknown as { _map: Map<string, string> };
    storage._map.set(USER_KEYMAP_KEY, JSON.stringify({
      'x.bad': 'Control+Alt+N',
      'x.empty': 'Mod+',
      'x.good': 'Mod+Shift+K',
      'x.number': 42,
    }));
    resetUserKeymapCacheForTest();
    expect(readUserKeymap()).toEqual({ 'x.good': 'Mod+Shift+K' });
  });

  it('palette 与键帽格式化不抛：坏条目回落默认键，合规覆盖照常显示', () => {
    registerCommands([
      { id: 'x.one', title: () => '一', category: () => 'c', keybinding: { base: 'Mod+F1' }, run: () => { /* noop */ } },
      { id: 'x.two', title: () => '二', category: () => 'c', keybinding: { base: 'Mod+F2' }, run: () => { /* noop */ } },
    ]);
    const storage = (globalThis as Record<string, unknown>).localStorage as unknown as { _map: Map<string, string> };
    storage._map.set(USER_KEYMAP_KEY, JSON.stringify({
      'x.one': 'Control+Alt+N',
      'x.two': 'Mod+Shift+K',
    }));
    resetUserKeymapCacheForTest();
    const items = toPaletteItems({} as CommandContext, 'win32');
    expect(items.find((i) => i.id === 'x.one')?.keybinding).toBe('Ctrl+F1');
    expect(items.find((i) => i.id === 'x.two')?.keybinding).toBe('Ctrl+Shift+K');
    expect(commandAcceleratorLabel('x.one', 'win32')).toBe('Ctrl+F1');
    expect(commandAcceleratorLabel('x.two', 'win32')).toBe('Ctrl+Shift+K');
  });
});
