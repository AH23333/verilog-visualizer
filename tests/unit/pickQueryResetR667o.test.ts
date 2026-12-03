/**
 * R667o（c37）：选择清单过滤串清空后回到当前项。
 *  旧形 onChange 恒 setIndex(0)：打开 JSON 语言档→敲查询→清空，高亮回 Verilog，
 *  直接回车会把当前 JSON 切成 Verilog；VS Code 清空过滤＝回当前项。
 * 尺法：纯函数 pickIndexAfterQuery＋源码钉；桌面幕验见 c37-progress.md。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { pickIndexAfterQuery, initialPickIndex } from '../../src/app/quickInput/quickInputService';

const REPO = join(__dirname, '..', '..');
const read = (p: string): string => {
  const f = join(REPO, p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
};

describe('R667o ①：清空过滤回 activeId 当前项', () => {
  const items = [{ id: 'verilog' }, { id: 'systemverilog' }, { id: 'plaintext' }, { id: 'markdown' }, { id: 'json' }];

  it('空串＝当前项下标；非空＝第一颗命中', () => {
    expect(pickIndexAfterQuery('', items, 'json')).toBe(4);
    expect(pickIndexAfterQuery('', items, 'markdown')).toBe(3);
    expect(pickIndexAfterQuery('js', items, 'json')).toBe(0);
  });

  it('无 activeId／activeId 不在列＝第一项', () => {
    expect(pickIndexAfterQuery('', items)).toBe(0);
    expect(pickIndexAfterQuery('', items, 'nope')).toBe(0);
    expect(pickIndexAfterQuery('', [], 'json')).toBe(0);
  });

  it('与 initialPickIndex 同源（⛔ 第二套下标算法）', () => {
    expect(pickIndexAfterQuery('', items, 'json')).toBe(initialPickIndex(items, 'json'));
  });
});

describe('R667o ②：PickView 的 onChange 走这颗纯函数', () => {
  it('清空过滤不再恒 setIndex(0)', () => {
    const layer = read('src/app/quickInput/QuickInputLayer.tsx');
    expect(layer).toContain("const q = e.target.value; setQuery(q); setIndex(pickIndexAfterQuery(q, o.items, o.activeId));");
    expect(layer, '⛔ 旧形 onChange 恒回第一项').not.toContain('setQuery(e.target.value); setIndex(0);');
  });
});
