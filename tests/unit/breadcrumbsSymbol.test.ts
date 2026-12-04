/**
 * UI 拉齐批 B19 闸：面包屑符号段——
 *  ① 当前符号判据（activeSymbolIndex：光标在首颗前＝-1／落在模块体里＝该颗／文件尾＝末颗）；
 *  ② Breadcrumbs 符号段钉（props 可选／隐现／快选跳行／i18n 键）；
 *  ③ SourcePanel 下行钉（本格现算⛔ 全局台账／bumpCursor 两拍／outline 同源）＋OutlineView 同化钉。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { activeSymbolIndex } from '../../src/app/outline';

describe('B19 ①：当前符号判据', () => {
  const rows = [{ name: 'top', line: 3, kind: 'module' as const }, { name: 'sub', line: 10, kind: 'module' as const }];
  it('光标在首颗声明之前＝-1（还没进任何模块）', () => {
    expect(activeSymbolIndex(rows, 1)).toBe(-1);
    expect(activeSymbolIndex(rows, 2)).toBe(-1);
  });
  it('落在声明行/模块体里＝该颗；过了下一颗声明＝换颗', () => {
    expect(activeSymbolIndex(rows, 3)).toBe(0);
    expect(activeSymbolIndex(rows, 9)).toBe(0);
    expect(activeSymbolIndex(rows, 10)).toBe(1);
    expect(activeSymbolIndex(rows, 999)).toBe(1);   // 文件尾＝末颗
  });
  it('空清单＝-1（⛔ 编一颗）', () => {
    expect(activeSymbolIndex([], 5)).toBe(-1);
  });
  it('hunt-面包屑 B14（KNOWN_ISSUES 三-13 记档的现状钉）：判据没有符号结束行概念——光标出了 function 仍归它', () => {
    // 场景：module A(L1) 内 function f(L2)，endmodule 在 L8，文件尾 L10。
    // 光标 L5＝已出 f（f 在 L3 endfunction）但还在 A 的直接 body——判据「最后一颗 ≤line」归 f
    // （照理该归 A）；光标 L10＝endmodule 之后的文件尾空白区——归最后一颗。
    // 这是**判据的既有粗糙**（OutlineRow 只记声明行、不记 endLine；OutlineView 跟随高亮同调同一颗），
    // 钉住现状防静默漂移；修＝解析器配 end＋层级归属（移交在案，超「小修」尺度）。
    const nested = [
      { name: 'A', line: 1, kind: 'module' as const },
      { name: 'f', line: 2, kind: 'function' as const },
    ];
    expect(activeSymbolIndex(nested, 5), '已出 f 仍归 f（现状——KNOWN_ISSUES 三-13）').toBe(1);
    expect(activeSymbolIndex(nested, 10), '文件尾空白区归最后一颗（现状同尺）').toBe(1);
  });
});

describe('B19 ②：Breadcrumbs 符号段钉', () => {
  it('props 可选＋隐现条件＋快选跳行＋i18n 键', () => {
    const bc = readFile('src/app/Breadcrumbs.tsx');
    expect(bc, 'props 可选（旧消费面零影响）').toContain('symbols?: OutlineRow[];');
    expect(bc, '隐现＝有当前符号才画').toContain('activeSymbol && symbols && symbols.length > 0 && onPickSymbol');
    expect(bc, '段锚').toContain('data-workbench-crumb-symbol');
    expect(bc, '跳行落锤').toContain('onPickSymbol(Number(sel.id));');
    // R667sr：当前符号后来带「（当前）」后缀（读屏/快选都能分辨光标所在），
    // 旧钉只认无后缀一支。两支并钉。
    expect(bc, '快选清单带行号＋当前标记')
      .toContain("s.line === curLine ? t('第 {line} 行（当前）', { line: s.line }) : t('第 {line} 行', { line: s.line })");
    expect(readFile('src/i18n/en.ts'), '当前标记英文键在册').toContain("'第 {line} 行（当前）':");
    const en = readFile('src/i18n/en.ts');
    expect(en).toContain("'选择符号':");
  });
});

describe('B19 ③：SourcePanel 下行与同化钉', () => {
  it('本格现算（⛔ 全局台账错位）＋本格直操跳行', () => {
    const shell = readFile('src/app/IdeShell.tsx');
    expect(shell, '清单本格 model 版本键').toContain("outlineRowsMemo(`sym:${pathRef.current}`, m.getVersionId(), m.getValue())");
    expect(shell, '当前符号本格光标').toContain('activeSymbolIndex(rows, pos.lineNumber)');
    expect(shell, '跳行本格直操').toContain('e.revealLineInCenter(line);');
    expect(shell, '光标拍（随源码现状对齐——scheduleViewStateSave 是他线加的保存调度，钉跟上）').toContain('ed.onDidChangeCursorPosition(() => { notifyFocus(); bumpCursor(); scheduleViewStateSave(); })');
    expect(shell, '内容拍').toContain('onDidChangeModelContent(() => { syncDirtyTitle(); notifyFocus(); bumpCursor(); scheduleJournalSync(); scheduleAutoSave(); })');
  });
  it('OutlineView 同化（判据上提一颗⛔ 两份「最后一颗 ≤ line」）', () => {
    const ov = readFile('src/app/OutlineView.tsx');
    expect(ov).toContain('activeSymbolIndex(rows, cur.line)');
    expect(ov).not.toContain('if (rows[i].line <= cur.line) activeIdx = i;');
  });
});

function readFile(p: string): string {
  const f = join(__dirname, '..', '..', p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
}
