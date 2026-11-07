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
});

describe('B19 ②：Breadcrumbs 符号段钉', () => {
  it('props 可选＋隐现条件＋快选跳行＋i18n 键', () => {
    const bc = readFile('src/app/Breadcrumbs.tsx');
    expect(bc, 'props 可选（旧消费面零影响）').toContain('symbols?: OutlineRow[];');
    expect(bc, '隐现＝有当前符号才画').toContain('activeSymbol && symbols && symbols.length > 0 && onPickSymbol');
    expect(bc, '段锚').toContain('data-workbench-crumb-symbol');
    expect(bc, '跳行落锤').toContain('onPickSymbol(Number(sel.id));');
    expect(bc, '快选清单带行号').toContain("description: t('第 {line} 行', { line: s.line })");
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
    expect(shell, '光标拍').toContain('ed.onDidChangeCursorPosition(() => { notifyFocus(); bumpCursor(); })');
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
