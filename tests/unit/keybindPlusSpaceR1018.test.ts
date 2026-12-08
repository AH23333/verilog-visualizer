/**
 * R1018 闸：快捷键捕获 `+` / 空格生成非法加速器，落档后整页掉错误边界。
 *
 * 真窗（app，英文，快捷键页）：点任一行铅笔 → `Ctrl+Shift+=`（e.key '+'）→
 * localStorage 写入 `Mod+Shift++`，`projectKeybindings` 的 formatAccelerator 抛
 * 「未知修饰键「」」，整壳被错误边界接住；重载后该条又被 R1006 读档闸丢弃。
 * 空格同理生成结尾空键。
 *
 * 口径：`+` 在加速器串里是分隔符，捕获时编码成 `Plus`；解析时还原成键 `+` 供
 * matchesKeyEvent 对 e.key；展示仍写 `Plus` 以免出现 `Ctrl++` 这种 split 空节。
 * 空格编码成 `Space`，展示 Space，匹配时把事件 key ' ' 归一到 'space'。
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  acceleratorFromEvent, setKeybindingOverride, readUserKeymap, resetUserKeymapCacheForTest,
} from '../../src/app/userKeymap';
import {
  parseAccelerator, formatAccelerator, matchesKeyEvent, toAriaShortcut,
} from '../../src/app/commands/keybindings';
import { registerCommands, resetCommandsForTest, resolveKeybinding, type CommandContext } from '../../src/app/commands/registry';
import { projectKeybindings } from '../../src/app/keybindingsPage';

const ev = (key: string, mods: Partial<{ ctrl: boolean; meta: boolean; alt: boolean; shift: boolean }> = {}) => ({
  key, ctrlKey: !!mods.ctrl, metaKey: !!mods.meta, altKey: !!mods.alt, shiftKey: !!mods.shift,
});
const keyEv = (key: string, mods: Partial<{ ctrl: boolean; shift: boolean }> = {}) => ({
  key, ctrlKey: !!mods.ctrl, metaKey: false, altKey: false, shiftKey: !!mods.shift,
});

let saved: unknown;
beforeEach(() => {
  saved = (globalThis as Record<string, unknown>).localStorage;
  const m = new Map<string, string>();
  (globalThis as Record<string, unknown>).localStorage = {
    getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
    setItem: (k: string, v: string) => { m.set(k, String(v)); },
    removeItem: (k: string) => { m.delete(k); },
    _map: m,
  };
  resetUserKeymapCacheForTest();
});
afterEach(() => {
  if (saved === undefined) delete (globalThis as Record<string, unknown>).localStorage;
  else (globalThis as Record<string, unknown>).localStorage = saved;
  resetCommandsForTest();
  resetUserKeymapCacheForTest();
});

describe('R1018 ①：捕获 + / 空格不再产出分隔符空节', () => {
  it('+ 编码为 Plus；空格编码为 Space；纯符号组合可解析', () => {
    expect(acceleratorFromEvent(ev('+', { ctrl: true, shift: true }))).toBe('Mod+Shift+Plus');
    expect(acceleratorFromEvent(ev(' ', { ctrl: true }))).toBe('Mod+Space');
    expect(() => parseAccelerator('Mod+Shift+Plus', 'win32')).not.toThrow();
    expect(() => parseAccelerator('Mod+Space', 'win32')).not.toThrow();
  });
});

describe('R1018 ②：Plus/Space 解析、展示、匹配、ARIA 同一颗', () => {
  it('Plus → 键 +（匹配 e.key '+'）；Space → 键 space（匹配 e.key 空格）', () => {
    const plus = parseAccelerator('Mod+Shift+Plus', 'win32');
    expect(plus.key).toBe('+');
    expect(formatAccelerator({ base: 'Mod+Shift+Plus' }, 'win32')).toBe('Ctrl+Shift+Plus');
    expect(matchesKeyEvent(plus, keyEv('+', { ctrl: true, shift: true }))).toBe(true);

    const space = parseAccelerator('Mod+Space', 'win32');
    expect(space.key).toBe('space');
    expect(formatAccelerator({ base: 'Mod+Space' }, 'win32')).toBe('Ctrl+Space');
    expect(matchesKeyEvent(space, keyEv(' ', { ctrl: true }))).toBe(true);

    expect(toAriaShortcut('Ctrl+Shift+Plus')).toBe('Control+Shift+Plus');
    expect(toAriaShortcut('Ctrl+Space')).toBe('Control+Space');
  });
});

describe('R1018 ③：写路径拒绝非法串；合法 Plus 覆盖可投影', () => {
  it('setKeybindingOverride 对 Mod+Shift++ 回执 false 且不落档；Plus 覆盖投影不炸', () => {
    expect(setKeybindingOverride('x.bad', 'Mod+Shift++')).toBe('invalid');
    expect(readUserKeymap()).toEqual({});

    resetCommandsForTest();
    registerCommands([
      { id: 'x.plus', title: () => '加号', category: () => 'c', run: () => { /* noop */ } },
    ]);
    expect(setKeybindingOverride('x.plus', 'Mod+Shift+Plus')).toBe('ok');
    const rows = projectKeybindings('win32', readUserKeymap());
    expect(rows.find((r) => r.id === 'x.plus')).toMatchObject({ keys: 'Ctrl+Shift+Plus', overridden: true });
  });
});

describe('R1018 ④：运行时真拦 Plus / Space 覆盖', () => {
  it('resolveKeybinding 命中 + 与空格事件（⛔ 只在页上显示、处理器拦不到）', () => {
    resetCommandsForTest();
    registerCommands([
      { id: 'x.plus', title: () => '加号', category: () => 'c', run: () => { /* noop */ } },
      { id: 'x.space', title: () => '空格', category: () => 'c', run: () => { /* noop */ } },
    ]);
    const ctx = {} as CommandContext;
    setKeybindingOverride('x.plus', 'Mod+Shift+Plus');
    setKeybindingOverride('x.space', 'Space');
    expect(resolveKeybinding(keyEv('+', { ctrl: true, shift: true }), ctx, 'win32')?.id).toBe('x.plus');
    expect(resolveKeybinding(keyEv(' ', {}), ctx, 'win32')?.id).toBe('x.space');
  });
});
