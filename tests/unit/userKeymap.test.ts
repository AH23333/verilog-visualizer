/**
 * UI 拉齐批 B63 闸：快捷键用户覆盖层——
 *  ① 档读写（往返／坏档空表兜底／clear 回执真假／clearAll 整层摘）；
 *  ② acceleratorFromEvent（Ctrl/Meta 归 Mod／单字母大写／F 键原样／Esc 与纯修饰＝null）；
 *  ③ conflictsWith（同签名撞出名字〔大小写/声明串 Mod⇔Ctrl 同判〕／排除自己／非法串空账）；
 *  ④ 运行时与展示消费钉（resolveKeybinding 覆盖赢默认〔真拦〕／toPaletteItems 生效串〔⛔ 两幅面孔〕）；
 *  ⑤ 页投影钉（覆盖行 keys＝生效串＋三旗标／local 行 rebindable false）。
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  readUserKeymap, setKeybindingOverride, clearKeybindingOverride, clearAllKeybindingOverrides,
  acceleratorFromEvent, bindingSignature, conflictsWith, USER_KEYMAP_KEY, resetUserKeymapCacheForTest,
} from '../../src/app/userKeymap';
import { registerCommands, resetCommandsForTest, resolveKeybinding, type CommandDef, type CommandContext } from '../../src/app/commands/registry';
import { toPaletteItems } from '../../src/app/commands';

const REPO = join(__dirname, '..', '..');
const readFile = (rel: string) => readFileSync(join(REPO, rel), 'utf8');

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
  resetUserKeymapCacheForTest();   // R500：档缓存跨测试会漏读新 storage——每测复位
});
afterEach(() => {
  if (saved === undefined) delete (globalThis as Record<string, unknown>).localStorage;
  else (globalThis as Record<string, unknown>).localStorage = saved;
  resetCommandsForTest();
});

describe('B63 ①：档读写', () => {
  it('往返＋clear 回执＋clearAll 整层摘＋坏档兜底（⛔ 抛出炸壳）', () => {
    expect(readUserKeymap()).toEqual({});
    setKeybindingOverride('a.b', 'Mod+Q');
    setKeybindingOverride('c.d', 'Alt+F2');
    expect(readUserKeymap()).toEqual({ 'a.b': 'Mod+Q', 'c.d': 'Alt+F2' });
    expect(clearKeybindingOverride('a.b')).toBe('ok');
    expect(clearKeybindingOverride('a.b')).toBe('none');   // 没覆盖＝照实回执
    expect(readUserKeymap()).toEqual({ 'c.d': 'Alt+F2' });
    clearAllKeybindingOverrides();
    expect(readUserKeymap()).toEqual({});
    ((globalThis as Record<string, unknown>).localStorage as { _map: Map<string, string> })._map.set(USER_KEYMAP_KEY, '{oops');
    resetUserKeymapCacheForTest();   // R500：直种＝旁路写——复位后才真走「坏档解析」那条路
    expect(readUserKeymap()).toEqual({});   // 坏档＝空表兜底
  });
  it('49-1：写盘失败回执＝unpersisted，缓存/档都不提交（⛔ 本会话与重载两幅面孔）', () => {
    setKeybindingOverride('a.b', 'Mod+Q');
    const ls = (globalThis as Record<string, unknown>).localStorage as { setItem: (k: string, v: string) => void };
    ls.setItem = () => { throw new Error('quota'); };
    expect(setKeybindingOverride('c.d', 'Alt+F2')).toBe('unpersisted');
    expect(clearKeybindingOverride('a.b')).toBe('unpersisted');
    expect(clearAllKeybindingOverrides()).toBe('unpersisted');
    expect(readUserKeymap(), '失败不换缓存').toEqual({ 'a.b': 'Mod+Q' });
  });
});

/* ── R500（wb41§H-2）：档缓存——resolveKeybinding 每键现读＝旧形每键同步
 * localStorage.getItem＋JSON.parse（编辑器打字高频键流全走这颗）。修：模块级缓存，
 * 只在写路径失效（set/clear/clearAll 全走 writeKeymap）。旁路直改不被看见＝单窗前提
 * （wb35§0：桌面壳唯一入口）＋写全走 mutators。 */
describe('R500（H-2）：档缓存——只写路径失效（⛔ 每键同步读 localStorage+JSON.parse）', () => {
  it('① 读一遍后缓存住：旁路直改 localStorage 不再被看见（缓存生效的实证——resolveKeybinding 热读的正是这颗）', () => {
    setKeybindingOverride('x.y', 'Mod+K');
    expect(readUserKeymap()).toEqual({ 'x.y': 'Mod+K' });
    ((globalThis as Record<string, unknown>).localStorage as { _map: Map<string, string> })
      ._map.set(USER_KEYMAP_KEY, JSON.stringify({ 'z.w': 'Mod+J' }));
    expect(readUserKeymap(), '缓存住旧档（只有写路径失效）').toEqual({ 'x.y': 'Mod+K' });
  });
  it('② 写路径失效即时：set/clear/clearAll 后读数同步换（⛔ 等下次解析）', () => {
    setKeybindingOverride('a', 'Mod+1');
    setKeybindingOverride('b', 'Mod+2');
    expect(readUserKeymap()).toEqual({ a: 'Mod+1', b: 'Mod+2' });
    expect(clearKeybindingOverride('a')).toBe('ok');
    expect(readUserKeymap()).toEqual({ b: 'Mod+2' });
    clearAllKeybindingOverrides();
    expect(readUserKeymap()).toEqual({});
  });
  it('③ 热路径锚：registry 每键现读 readUserKeymap（缓存住＝这颗变廉）＋测试面复位钩在册', () => {
    expect(readFile('src/app/commands/registry.ts')).toContain('const overrides = readUserKeymap();');
    expect(readFile('src/app/userKeymap.ts')).toContain('export function resetUserKeymapCacheForTest(): void');
  });
});

describe('B63 ②：acceleratorFromEvent', () => {
  const ev = (key: string, mods: Partial<{ ctrl: boolean; meta: boolean; alt: boolean; shift: boolean }> = {}) => ({
    key, ctrlKey: !!mods.ctrl, metaKey: !!mods.meta, altKey: !!mods.alt, shiftKey: !!mods.shift,
  });
  it('Ctrl/Meta 都归 Mod（与声明串同语义）＋单字母大写＋F 键原样＋符号原样', () => {
    expect(acceleratorFromEvent(ev('p', { ctrl: true, shift: true }))).toBe('Mod+Shift+P');
    expect(acceleratorFromEvent(ev('p', { meta: true, shift: true }))).toBe('Mod+Shift+P');
    expect(acceleratorFromEvent(ev('q', { ctrl: true }))).toBe('Mod+Q');
    expect(acceleratorFromEvent(ev('F2'))).toBe('F2');
    expect(acceleratorFromEvent(ev('`', { ctrl: true }))).toBe('Mod+`');
    expect(acceleratorFromEvent(ev('\\', { ctrl: true, shift: true }))).toBe('Mod+Shift+\\');
  });
  it('Esc＝null（取消）；纯修饰＝null（还没敲完⛔ 把 Control 当键名存）', () => {
    expect(acceleratorFromEvent(ev('Escape'))).toBeNull();
    expect(acceleratorFromEvent(ev('Control', { ctrl: true }))).toBeNull();
    expect(acceleratorFromEvent(ev('Shift', { shift: true }))).toBeNull();
    expect(acceleratorFromEvent(ev('Meta', { meta: true }))).toBeNull();
  });
});

describe('B63 ③：conflictsWith', () => {
  const entries = [
    { id: 'a.one', acc: 'Mod+Shift+P' },
    { id: 'b.two', acc: 'Ctrl+Shift+P' },   // win32 下与 Mod+Shift+P 同签名
    { id: 'c.three', acc: 'F8' },
  ];
  it('撞出名字（声明串 Mod⇔Ctrl 同判〔平台折同一颗〕）；排除自己；非法串空账', () => {
    expect(conflictsWith(entries, 'Mod+Shift+P', 'win32', 'x.new')).toEqual(['a.one', 'b.two']);
    expect(conflictsWith(entries, 'Mod+Shift+P', 'win32', 'a.one')).toEqual(['b.two']);
    expect(conflictsWith(entries, 'F8', 'win32', 'a.one')).toEqual(['c.three']);
    expect(conflictsWith(entries, 'Mod+Alt+Q', 'win32', 'a.one')).toEqual([]);
    expect(conflictsWith(entries, 'Mod+BadMod+X', 'win32', 'a.one')).toEqual([]);
  });
  it('bindingSignature：修饰四件套与键归一（⛔ 两份拼串）', () => {
    expect(bindingSignature('Mod+Shift+P', 'win32')).toBe(bindingSignature('Ctrl+Shift+P', 'win32'));
    expect(bindingSignature('Mod+Shift+P', 'darwin')).not.toBe(bindingSignature('Ctrl+Shift+P', 'darwin'));   // mac Mod=Cmd
    expect(bindingSignature('坏+串', 'win32')).toBeNull();
  });
});

describe('B63 ④：运行时与展示消费', () => {
  const defs: CommandDef[] = [
    { id: 'x.alpha', title: () => '甲', category: () => 'c', keybinding: { base: 'Mod+F1' }, run: () => { /* noop */ } },
    { id: 'x.beta', title: () => '乙', category: () => 'c', keybinding: { base: 'Mod+F2' }, run: () => { /* noop */ } },
  ];
  const ctx = {} as CommandContext;
  const evOf = (key: string) => ({ key, ctrlKey: true, metaKey: false, altKey: false, shiftKey: false });
  beforeEach(() => { resetCommandsForTest(); registerCommands(defs); });
  it('resolveKeybinding：覆盖赢默认（改绑后旧键哑、新键响——真拦同一颗）', () => {
    expect(resolveKeybinding(evOf('F1'), ctx, 'win32')?.id).toBe('x.alpha');
    setKeybindingOverride('x.alpha', 'Mod+F3');
    expect(resolveKeybinding(evOf('F1'), ctx, 'win32')).toBeNull();   // 旧键哑（⛔ 两幅面孔）
    expect(resolveKeybinding(evOf('F3'), ctx, 'win32')?.id).toBe('x.alpha');
    expect(resolveKeybinding(evOf('F2'), ctx, 'win32')?.id).toBe('x.beta');   // 别家默认不动
  });
  it('toPaletteItems：显示＝生效串（覆盖行写新键——页/palette/处理器一幅面孔）', () => {
    setKeybindingOverride('x.beta', 'Mod+F9');
    const items = toPaletteItems(ctx, 'win32');
    expect(items.find((i) => i.id === 'x.beta')?.keybinding).toBe('Ctrl+F9');
    expect(items.find((i) => i.id === 'x.alpha')?.keybinding).toBe('Ctrl+F1');
  });
});

describe('B63 ⑤：页投影钉', () => {
  it('projectKeybindings 吃覆盖（keys＝生效串）＋三旗标', async () => {
    resetCommandsForTest();
    registerCommands([
      { id: 'p.one', title: () => '一', category: () => 'c', keybinding: { base: 'Mod+F1' }, run: () => { /* noop */ } },
      { id: 'p.two', title: () => '二', category: () => 'c', run: () => { /* noop */ } },
      { id: 'p.local', title: () => '三', category: () => 'c', keybinding: { base: 'F8' }, scope: 'local', run: () => { /* noop */ } },
    ]);
    const { projectKeybindings } = await import('../../src/app/keybindingsPage');
    const rows = projectKeybindings('win32', { 'p.one': 'Mod+F5' });
    expect(rows.find((r) => r.id === 'p.one')).toMatchObject({ keys: 'Ctrl+F5', overridden: true, hasDefault: true, rebindable: true });
    expect(rows.find((r) => r.id === 'p.two')).toMatchObject({ keys: '', overridden: false, hasDefault: false, rebindable: true });
    expect(rows.find((r) => r.id === 'p.local')).toMatchObject({ keys: 'F8', overridden: false, hasDefault: true, rebindable: false });
  });
  it('KeybindingsView 编辑流钉（捕获/拒撞报名字/恢复默认/全清/local 锁）', () => {
    const view = readFile('src/app/KeybindingsView.tsx');
    expect(view).toContain('data-workbench-keybindings-edit');
    expect(view).toContain('data-workbench-keybindings-reset');
    expect(view).toContain('data-workbench-keybindings-reset-all');
    expect(view).toContain('data-workbench-keybindings-capture');
    expect(view).toContain('data-workbench-keybindings-lock');
    expect(view).toContain('conflictsWith(effectiveEntries, acc, platform, captureFor)');
    expect(view).toContain('setKeybindingOverride(captureFor, acc);');
    expect(view).toContain("clearAllKeybindingOverrides() === 'unpersisted'");
    expect(view).toContain("window.addEventListener('keydown', onKey, true);");
    const reg = readFile('src/app/commands/registry.ts');
    // R666k（c8）形：覆盖单串赢全场；无覆盖＝主＋次双串全试（override 语义不漂）。
    expect(reg).toContain("const accs = overrides[d.id] !== undefined ? [overrides[d.id]]");
    expect(reg).toContain('effectiveAccelerators(d.keybinding, platform)');
  });
});
