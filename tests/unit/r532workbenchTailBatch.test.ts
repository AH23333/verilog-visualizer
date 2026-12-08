/**
 * R532（16 号档收官批）：工作台尾四刀——U9 空编辑区引导层键帽平台化、U11 new-doc 失效链、
 * U14 空编辑区引导层 hover token（U8 换根布局三臂住 ideLayoutKey.test.ts 扩册，不在此重钉）。
 * 由来（16 号档 P3 台账）：
 *  U9：四颗键帽手写 Ctrl 平台串——mac 上显示 Ctrl＝假脸；用户键位覆盖也不映（palette/菜单早走
 *      formatAccelerator——同一命令两幅面孔）。
 *  U11：new-doc 裸 run（不带 dirs）——newDoc 恒落工程根，树缓存收不到根层失效提示，建档后
 *      资源管理器根层恒旧脸（新档不现身；刷新钮是根层失效同款通道）。
 *  U14：空编辑区引导层 hover 裸 rgba 白值——全文件 30+ 处 hover 全走 --ide-list-hover
 *      （themeTokens 映射两主题），裸值＝浅色主题 hover 不可见。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { commandAcceleratorLabel, ensureCommandsRegistered } from '../../src/app/commands';

const read = (p: string): string => {
  const f = join(__dirname, '..', '..', p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
};

// 批次 A1：名册装载即注册（幂等；vitest 按文件隔离模块态——⛔ 污染别册）。
ensureCommandsRegistered();

describe('R532·U9：空编辑区引导层键帽平台化（手写 Ctrl 串＝mac 假脸；用户覆盖不映＝两幅面孔）', () => {
  it('四颗键帽全走 commandAcceleratorLabel（命令 id 点名——palette/菜单同一把尺）', () => {
    const src = read('src/app/IdeShell.tsx');
    expect(src).toContain("{commandAcceleratorLabel('workbench.paletteFiles') ?? ''}");
    expect(src).toContain("{commandAcceleratorLabel('workbench.paletteCommands') ?? ''}");
    expect(src).toContain("{commandAcceleratorLabel('editor.gotoLine') ?? ''}");
    expect(src).toContain("{commandAcceleratorLabel('workbench.reopenClosedEditor') ?? ''}");
  });
  it('⛔ 手写平台串回潮（键帽芯片内 ⛔ 字面 Ctrl 串）', () => {
    const src = read('src/app/IdeShell.tsx');
    expect(src).not.toContain('>Ctrl+P</span>');
    expect(src).not.toContain('>Ctrl+Shift+P</span>');
    expect(src).not.toContain('>Ctrl+G</span>');
    expect(src).not.toContain('>Ctrl+Shift+T</span>');
  });
  it('commandAcceleratorLabel：默认与用户覆盖同路（palette 同面孔）＋查无＝null＋按平台格式化', () => {
    const idx = read('src/app/commands/index.ts');
    expect(idx).toContain('export function commandAcceleratorLabel(id: string, platform: Platform = currentPlatform()): string | null {');
    expect(idx).toContain('const overrides = readUserKeymap();');
    expect(idx).toContain('overrides[id] !== undefined ? { base: overrides[id] } : (d.keybinding ?? null)');
    expect(idx).toContain('if (!d) return null;');
    expect(idx).toContain('return acc !== null ? formatAccelerator(acc, platform) : null;');
  });
  it('行为：四颗在册命令三平台投影（win/linux＝Ctrl 形、mac＝⌘ 符号形）＋查无命令＝null', () => {
    expect(commandAcceleratorLabel('workbench.paletteFiles', 'win32')).toBe('Ctrl+P');
    expect(commandAcceleratorLabel('workbench.paletteCommands', 'win32')).toBe('Ctrl+Shift+P');
    expect(commandAcceleratorLabel('editor.gotoLine', 'linux')).toBe('Ctrl+G');
    expect(commandAcceleratorLabel('workbench.reopenClosedEditor', 'linux')).toBe('Ctrl+Shift+T');
    expect(commandAcceleratorLabel('workbench.paletteFiles', 'darwin')).toBe('⌘P');
    expect(commandAcceleratorLabel('workbench.paletteCommands', 'darwin')).toBe('⇧⌘P');
    expect(commandAcceleratorLabel('editor.gotoLine', 'darwin')).toBe('⌘G');
    expect(commandAcceleratorLabel('workbench.reopenClosedEditor', 'darwin')).toBe('⇧⌘T');
    expect(commandAcceleratorLabel('workbench.no.such.command')).toBeNull();
  });
});

describe('R532·U11：new-doc 失效链（建档后资源管理器根层恒旧脸）', () => {
  it('R666g（F2）落点随 dir ⇒ 失效链跟着真实落点（[d.dir ?? \'\']——根层兜底照旧）', () => {
    const src = read('src/app/ExplorerOps.tsx');
    expect(src).toContain("run(bridgeNewDoc(rel), focusNewDoc, [d.dir ?? '']);");
    expect(src, 'doc 节根/子目录都按同一落点刷新').toContain('run(bridgeNewDoc(rel), focusNewDoc, dirs);');
    expect(src, '旧「恒落根＋dirs [\'\']」形退役').not.toContain("run(bridgeNewDoc(v), undefined, [''])");
    expect(src, '不带 dirs 的裸 run 永不再回').not.toContain('run(bridgeNewDoc(v));');
  });
});

describe('R532·U14：空编辑区引导层 hover 走 --ide-list-hover（裸 rgba＝浅色主题 hover 不可见）', () => {
  it('hover 背景＝var(--ide-list-hover)（全文件 hover 惯例——themeTokens 映射两主题）', () => {
    const css = read('src/app/ide.css');
    expect(css).toContain('.ide-editor-empty-row:hover { color: var(--ide-chrome-fg, #d8dee9); background: var(--ide-list-hover); }');
    expect(css).not.toContain('background: rgba(255, 255, 255, 0.06);');
  });
});
