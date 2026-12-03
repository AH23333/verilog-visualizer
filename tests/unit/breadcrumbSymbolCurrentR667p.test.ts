/**
 * R667p（c38）：面包屑符号快选预选光标所在符号。
 *  旧形 openSymbols 不传 activeId：光标在 beta 模块，开符号清单高亮第一颗 alpha，
 *  直接回车会跳到 alpha；VS Code 同款应把当前符号置顶高亮。
 * 尺法：纯函数 activeSymbolLine＋源码钉；桌面幕验见 c38-progress.md。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { activeSymbolLine } from '../../src/app/Breadcrumbs';

const REPO = join(__dirname, '..', '..');
const read = (p: string): string => {
  const f = join(REPO, p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
};

describe('R667p ①：activeSymbolLine 命中当前符号', () => {
  const syms = [{ name: 'alpha', line: 1 }, { name: 'beta', line: 5 }, { name: 'gamma', line: 9 }];

  it('命中取行；缺席/空 activeSymbol＝null', () => {
    expect(activeSymbolLine(syms, 'beta')).toBe(5);
    expect(activeSymbolLine(syms, 'gamma')).toBe(9);
    expect(activeSymbolLine(syms, 'nope')).toBeNull();
    expect(activeSymbolLine(syms, null)).toBeNull();
    expect(activeSymbolLine([], 'beta')).toBeNull();
  });

  it('重名取首个（与 items.find 同序）', () => {
    expect(activeSymbolLine([{ name: 'm', line: 3 }, { name: 'm', line: 8 }], 'm')).toBe(3);
  });
});

describe('R667p ②：openSymbols 传 activeId＋当前行标记', () => {
  it('当前符号行进 activeId，描述标「（当前）」', () => {
    const bc = read('src/app/Breadcrumbs.tsx');
    expect(bc).toContain('const curLine = activeSymbolLine(symbols, activeSymbol);');
    expect(bc).toContain('activeId: curLine === null ? undefined : String(curLine),');
    expect(bc).toContain("t('第 {line} 行（当前）', { line: s.line })");
  });
});
