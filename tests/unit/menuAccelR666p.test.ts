/**
 * R666p（c13）：菜单面 accelerator 键位列——VS Code 菜单行右对齐键位窗补齐。
 *
 * 定罪（c12 幕验在册观察转批）：MenuProjection 无键位字段・TitleBar 不渲染——
 * File▸保存 摸不到「Ctrl+S」＝与 VS Code 观感断档，且键位学习面（用户靠菜单记键）为零。
 * 纪律：键位腿⛔ 第二份格式化链——与 palette 键位腿同一颗主人（覆盖单串赢・
 * 主键一幅面孔・also 次键⛔ 渗，r532 账）。
 */
import { describe, it, expect, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { registerCommands, resetCommandsForTest, menuProjections, type CommandContext } from '../../src/app/commands/registry';
import { IDE_COMMANDS } from '../../src/app/commands/definitions';

const ROOT = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');
const noCtx = {} as CommandContext;

afterEach(() => resetCommandsForTest());

describe('R666p（c13）：菜单键位列六钉', () => {
  it('① 型账——MenuProjection 在册 accelerator 字段', () => {
    expect(read('src/app/commands/registry.ts'), '① 型账入册').toContain('accelerator?: string');
  });

  it('② File▸保存＝Ctrl+S（win32 主键形）', () => {
    registerCommands(IDE_COMMANDS);
    const row = menuProjections('file', noCtx, 'win32').find((m) => m.label === '保存当前文件');
    expect(row?.accelerator, '② 键位窗同尺').toBe('Ctrl+S');
  });

  it('③ mac 档＝⌘S 符号形（同一颗格式化主人）', () => {
    registerCommands(IDE_COMMANDS);
    const row = menuProjections('file', noCtx, 'darwin').find((m) => m.label === '保存当前文件');
    expect(row?.accelerator, '③ mac 无“+”符号口径').toBe('⌘S');
  });

  it('④ 命令面板行＝主键一幅面孔（Ctrl+Shift+P・F1 次键⛔ 渗菜单面）', () => {
    registerCommands(IDE_COMMANDS);
    const row = menuProjections('help', noCtx, 'win32').find((m) => m.label === '命令面板');
    expect(row?.accelerator, '④ help 根这颗带主键窗').toBe('Ctrl+Shift+P');
  });

  it('⑤ 无键位命令＝字段缺席（⛔ 空串假列）', () => {
    registerCommands(IDE_COMMANDS);
    const row = menuProjections('help', noCtx, 'win32').find((m) => m.label === '使用指南');
    expect(row, '⑤ 这颗在列').toBeTruthy();
    expect(row?.accelerator, '⑤ ⛔ accelerator 空串占位').toBeUndefined();
  });

  it('⑥ 单颗主人——菜单键位腿与 resolveKeybinding 同吃覆盖・同走 formatAccelerator', () => {
    const reg = read('src/app/commands/registry.ts');
    expect(reg, '⑥ 覆盖单串赢＝同形腿').toContain("overrides[d.id] !== undefined ? { base: overrides[d.id] }");
    expect(reg, '⑥ 格式化＝keybindings 那颗主人（⛔ 手写串接第二链）').toContain('formatAccelerator(spec, platform)');
    expect(read('src/app/TitleBar.tsx'), '⑥ 渲染腿在册').toContain('className="tb-menu-accel"');
  });
});
