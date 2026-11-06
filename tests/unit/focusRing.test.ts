/**
 * UI 拉齐批 B8a 闸：F6 焦点环——
 *  ① nextRingIndex 环序算子（无段首末、中段步进、环绕、反向）；
 *  ② FOCUS_RING 段表（序即环序＋容器锚全是壳上真锚——⛔ 钉不存在的锚）；
 *  ③ 壳接线源码钉（命令在册 F6/Shift+F6、ctx 两方法、tabIndex=-1 兜底落点）。
 */
import { describe, it, expect } from 'vitest';
import { FOCUS_RING, nextRingIndex } from '../../src/app/focusRing';

describe('B8a ①：环序算子', () => {
  it('无段（cur=-1）：正向去首、反向去末', () => {
    expect(nextRingIndex(5, -1, false)).toBe(0);
    expect(nextRingIndex(5, -1, true)).toBe(4);
  });
  it('中段步进＋两端环绕', () => {
    expect(nextRingIndex(5, 2, false)).toBe(3);
    expect(nextRingIndex(5, 2, true)).toBe(1);
    expect(nextRingIndex(5, 4, false)).toBe(0);   // 末→首
    expect(nextRingIndex(5, 0, true)).toBe(4);    // 首→末
  });
  it('段数 0＝-1（全灭⛔ 炸）', () => {
    expect(nextRingIndex(0, -1, false)).toBe(-1);
  });
});

describe('B8a ②：环段表', () => {
  it('序即环序＋五段在册', () => {
    expect(FOCUS_RING.map((p) => p.id)).toEqual(['activitybar', 'sidebar', 'editor', 'panel', 'statusbar']);
  });
  it('容器锚全是壳上真锚（⛔ 钉不存在的锚）', () => {
    const shell = readFile('src/app/IdeShell.tsx');
    for (const p of FOCUS_RING) {
      const anchor = p.container.replace(/[[\]]/g, '');
      expect(shell.includes(anchor), `容器锚在壳：${anchor}`).toBe(true);
    }
  });
});

describe('B8a ③：壳接线源码钉', () => {
  it('命令在册（F6／Shift+F6）＋ctx 两方法＋tabIndex=-1 兜底落点', () => {
    const defs = readFile('src/app/commands/definitions.ts');
    expect(defs).toContain("id: 'workbench.focusNextPart'");
    expect(defs).toContain("id: 'workbench.focusPreviousPart'");
    expect(defs).toContain("keybinding: { base: 'F6' },");
    expect(defs).toContain("keybinding: { base: 'Shift+F6' },");
    const shell = readFile('src/app/IdeShell.tsx');
    expect(shell, 'ctx 正向').toContain('focusNextPart: () => focusNextPart(false),');
    expect(shell, 'ctx 反向').toContain('focusPreviousPart: () => focusNextPart(true),');
    expect(shell, '编辑区容器兜底可程序聚焦（⛔ 焦点掉进虚空）')
      .toContain('<div className="ide-editor-main" ref={editorHostRef} tabIndex={-1}>');
  });
});

import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
function readFile(p: string): string {
  const f = join(__dirname, '..', '..', p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
}
