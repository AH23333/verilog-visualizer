/**
 * UI 拉齐批 B26 闸：组内 tab 循环（Ctrl+PageDown/PageUp）——
 *  ① 循环算子（步进/环绕/单 tab null/锚不在组 null/pinned 序内自然⛔ 滤）；
 *  ② 接线钉（命令带 VS Code 同款键位〔global〕／ctx 两臂 focus／i18n 键）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { cycleInGroup } from '../../src/app/editorGroups';

describe('B26 ①：循环算子', () => {
  const panels = ['a', 'b', 'c'];
  it('步进＋两端环绕（末→首／首→末）', () => {
    expect(cycleInGroup(panels, 'a', 1)).toBe('b');
    expect(cycleInGroup(panels, 'c', 1)).toBe('a');
    expect(cycleInGroup(panels, 'a', -1)).toBe('c');
    expect(cycleInGroup(panels, 'b', -1)).toBe('a');
  });
  it('单 tab 组/锚不在组＝null（壳侧静默——VS Code 同款）', () => {
    expect(cycleInGroup(['a'], 'a', 1)).toBeNull();
    expect(cycleInGroup(panels, 'x', 1)).toBeNull();
    expect(cycleInGroup([], 'a', 1)).toBeNull();
  });
  it('pinned 序内自然（⛔ 滤——导航是位移不是关闭）', () => {
    const g = [{ id: 'p1', pinned: true }, { id: 'a', pinned: false }];
    expect(cycleInGroup(g, g[0], 1)?.id).toBe('a');
    expect(cycleInGroup(g, g[1], 1)?.id).toBe('p1');   // 环绕回 pinned——照走
  });
});

describe('B26 ②：接线钉', () => {
  it('命令带 VS Code 同款键位（global——Monaco 不绑这两颗）', () => {
    const defs = readFile('src/app/commands/definitions.ts');
    expect(defs).toContain("id: 'workbench.nextEditor'");
    expect(defs).toContain("keybinding: { base: 'Ctrl+PageDown' },");
    expect(defs).toContain("id: 'workbench.previousEditor'");
    expect(defs).toContain("keybinding: { base: 'Ctrl+PageUp' },");
    const reg = readFile('src/app/commands/registry.ts');
    expect(reg).toContain('nextEditor(): void;');
    expect(reg).toContain('previousEditor(): void;');
  });
  it('ctx 两臂（算子→focus；无活动格静默⛔ 弹 notice）', () => {
    const shell = readFile('src/app/IdeShell.tsx');
    expect(shell).toContain('cycleInGroup(ap.group.panels, ap, 1)?.focus();');
    expect(shell).toContain('cycleInGroup(ap.group.panels, ap, -1)?.focus();');
    const seg = shell.slice(shell.indexOf('nextEditor:'), shell.indexOf('previousEditor:') + 300);
    expect(seg).not.toContain('showNotice');
  });
  it('i18n 键在册', () => {
    const en = readFile('src/i18n/en.ts');
    expect(en).toContain("'下一个编辑器':");
    expect(en).toContain("'上一个编辑器':");
  });
});

function readFile(p: string): string {
  const f = join(__dirname, '..', '..', p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
}
