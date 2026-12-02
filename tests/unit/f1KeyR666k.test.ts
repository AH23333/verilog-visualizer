/**
 * R666k（c8）：F1＝命令面板传统键——KeyBindingSpec 一键多形（also 次键）。
 *
 * 定罪（c4 批在册观察）：VS Code 命令面板双键 F1⇔Ctrl+Shift+P，本产品只认后者——
 * 学生群体肌肉记忆来自 F1，键位表全仓⛔ F1＝第一公民键缺席。改造约束＝展示面
 * （palette 右栏/键帽）不动，只让「匹配＋冲突账」吃次键（⛔ 一命令两行＝名册裂变）。
 *
 * 钉面：
 *  ① 型账：also 字段＋effectiveAccelerators 主人（主＋次两串；无 also＝单元素）；
 *  ② 落位：paletteCommands 在册 also:'F1'（次键住声明，⛔ 散在拦截链手写 if）；
 *  ③ 行为：F1 命中命令面板・Ctrl+Shift+P 主键不丢・mac 档同拦；
 *  ④ 冲突账：次键进分组——两颗抢同一 F1＝当场报（⛔ 假无冲突）；
 *  ⑤ 展示面不涨：palette 投影/单命令键帽＝主键一幅面孔（⛔ 次键渗进键帽）；
 *  ⑥ 全名册三平台零冲突（F1 入册后账仍干净）。
 */
import { describe, it, expect, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { effectiveAccelerators, type KeyBindingSpec, type KeyEventLike } from '../../src/app/commands/keybindings';
import { registerCommands, resetCommandsForTest, resolveKeybinding, detectConflicts, menuDefs, type CommandDef, type CommandContext } from '../../src/app/commands/registry';
import { IDE_COMMANDS } from '../../src/app/commands/definitions';
import { commandAcceleratorLabel, toPaletteItems } from '../../src/app/commands';

const ROOT = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');
const ev = (key: string, m: { ctrl?: boolean; meta?: boolean; alt?: boolean; shift?: boolean } = {}): KeyEventLike => ({
  key, ctrlKey: !!m.ctrl, metaKey: !!m.meta, altKey: !!m.alt, shiftKey: !!m.shift,
});
const noCtx = {} as CommandContext;

afterEach(() => resetCommandsForTest());

describe('R666k（c8）：F1 一键多形六钉', () => {
  it('① 型账——also 字段与双串主人', () => {
    expect(read('src/app/commands/keybindings.ts'), '① also 声明入型').toContain('also?: string');
    const spec: KeyBindingSpec = { base: 'Mod+Shift+P', also: 'F1' };
    expect(effectiveAccelerators(spec, 'win32')).toEqual(['Mod+Shift+P', 'F1']);
    expect(effectiveAccelerators({ base: 'Mod+B' }, 'win32'), '无 also＝单元素').toEqual(['Mod+B']);
  });

  it('② 落位——paletteCommands 次键住名册声明', () => {
    expect(read('src/app/commands/definitions.ts'), '② F1 在册').toContain("keybinding: { base: 'Mod+Shift+P', also: 'F1' }");
  });

  it('③ 行为——F1 命中・主键不丢・mac 同拦', () => {
    registerCommands(IDE_COMMANDS);
    expect(resolveKeybinding(ev('F1'), noCtx, 'win32')?.id, '③ win32 F1').toBe('workbench.paletteCommands');
    expect(resolveKeybinding(ev('F1'), noCtx, 'darwin')?.id, '③ mac F1').toBe('workbench.paletteCommands');
    expect(resolveKeybinding(ev('p', { ctrl: true, shift: true }), noCtx, 'win32')?.id, '③ 主键照旧').toBe('workbench.paletteCommands');
    expect(resolveKeybinding(ev('p', { meta: true, shift: true }), noCtx, 'darwin')?.id, '③ mac 主键照旧').toBe('workbench.paletteCommands');
    expect(resolveKeybinding(ev('F1', { ctrl: true }), noCtx, 'win32'), '③ Ctrl+F1 ≠ 这颗（修饰全等纪律不吃扁）').toBeNull();
  });

  it('④ 冲突账——次键进分组（⛔ 假无冲突）', () => {
    const mk = (id: string, kb: KeyBindingSpec): CommandDef => ({
      id, title: () => id, category: () => 'x', keybinding: kb, run: () => undefined,
    } as unknown as CommandDef);
    const clash = detectConflicts([mk('a.pal', { base: 'Mod+Shift+P', also: 'F1' }), mk('b.help', { base: 'F1' })], 'win32');
    expect(clash.length, '④ 抢 also 串＝报冲突').toBeGreaterThan(0);
    expect(clash[0].ids.sort()).toEqual(['a.pal', 'b.help']);
    expect(detectConflicts([mk('a.pal', { base: 'Mod+Shift+P', also: 'F1' }), mk('b.other', { base: 'Mod+K' })], 'win32'), '④ 不相干键不误报').toEqual([]);
  });

  it('⑤ 展示面纪律——palette 行与键帽＝主键一幅面孔（R666o 订正：菜单面 help15 合法现身・次键⛔ 渗）', () => {
    registerCommands(IDE_COMMANDS);
    expect(commandAcceleratorLabel('workbench.paletteCommands', 'win32'), '⑤ 键帽⛔ 渗次键').toBe('Ctrl+Shift+P');
    const item = toPaletteItems(noCtx, 'win32').find((i) => i.id === 'workbench.paletteCommands');
    // hidden 命令不进 palette 投影（338 册既有钉）；换一颗可见双键命令核 display 纪律：
    const dual = IDE_COMMANDS.find((d) => d.keybinding?.also && !d.hidden);
    expect(dual, '⑤ 双键可见命令＝零（只有 palette 一颗且 hidden）').toBeFalsy();
    expect(item, '⑤ hidden 不列 palette（既有纪律）').toBeUndefined();
    // R666o 订正：菜单面≠palette 面——menuDefs 只吃 when，这颗在 help 根投影里合法列行。
    const helpRows = menuDefs('help', noCtx);
    expect(helpRows.some((d) => d.id === 'workbench.paletteCommands'), '⑤′ help 根有「命令面板」行').toBe(true);
    expect(helpRows.map((d) => d.id).indexOf('workbench.paletteCommands'), '⑤′ 落位＝readme 后（11→15）').toBe(2);
  });

  it('⑥ 全名册三平台零冲突（F1 入册后账仍干净）', () => {
    for (const p of ['win32', 'darwin', 'linux'] as const) {
      expect(detectConflicts(IDE_COMMANDS, p), `⑥ 冲突@${p}`).toEqual([]);
    }
  });
});
