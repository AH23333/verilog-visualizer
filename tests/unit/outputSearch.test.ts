/**
 * UI 拉齐批 B23 闸：输出面板查找——
 *  ① 命中扫描（大小写不敏感子串／空串零命中／帽咬 truncated）；
 *  ② 切片（段序保文／命中段带序号／零命中整段）；
 *  ③ 活动序号算子（夹紧／步进环绕／零命中 -1）；
 *  ④ 接线钉（查找件／mark 锚／⛔ innerHTML／i18n 键／样式锚）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  findHits, splitByHits, clampActiveHit, stepActiveHit, OUTPUT_HIT_CAP,
} from '../../src/app/outputSearch';

describe('B23 ①：命中扫描', () => {
  it('大小写不敏感子串＋偏移/长度真值', () => {
    const { hits, truncated } = findHits('Error at L1\nerror again\nERROR thrice', 'error');
    expect(truncated).toBe(false);
    expect(hits).toEqual([
      { index: 0, length: 5 },
      { index: 12, length: 5 },   // 'Error at L1\n'＝12 字符
      { index: 24, length: 5 },   // 'error again\n'＝12 字符
    ]);
  });
  it('空串/空文本＝零命中（⛔「全部」）', () => {
    expect(findHits('abc', '  ').hits).toEqual([]);
    expect(findHits('', 'a').hits).toEqual([]);
  });
  it('帽咬＝truncated（⛔ 静默截断冒充完整）', () => {
    const text = Array.from({ length: OUTPUT_HIT_CAP + 5 }, (_, i) => `err${i} `).join('');
    const { hits, truncated } = findHits(text, 'err');
    expect(hits.length).toBe(OUTPUT_HIT_CAP);
    expect(truncated).toBe(true);
  });
});

describe('B23 ②：切片', () => {
  it('段序保文＋命中段带序号', () => {
    const text = 'ab err cd err ef';
    const { hits } = findHits(text, 'err');
    const segs = splitByHits(text, hits);
    expect(segs.map((s) => s.text)).toEqual(['ab ', 'err', ' cd ', 'err', ' ef']);
    expect(segs.map((s) => s.hit)).toEqual([null, 0, null, 1, null]);
    expect(segs.map((s) => s.text).join('')).toBe(text);   // 拼接还原＝零丢字
  });
  it('零命中＝整段一颗（⛔ 空数组＝日志整个没了）', () => {
    expect(splitByHits('abc', [])).toEqual([{ text: 'abc', hit: null }]);
    expect(splitByHits('', [])).toEqual([]);
  });
});

describe('B23 ③：活动序号算子', () => {
  it('夹紧（hits 变少不许漂出界）', () => {
    expect(clampActiveHit(5, 3)).toBe(2);
    expect(clampActiveHit(-2, 3)).toBe(0);
    expect(clampActiveHit(0, 0)).toBe(-1);
  });
  it('步进环绕（末→首／首→末）；零命中＝-1', () => {
    expect(stepActiveHit(0, 3, 1)).toBe(1);
    expect(stepActiveHit(2, 3, 1)).toBe(0);
    expect(stepActiveHit(0, 3, -1)).toBe(2);
    expect(stepActiveHit(-1, 3, 1)).toBe(0);    // 无活动时 Enter＝首颗
    expect(stepActiveHit(0, 0, 1)).toBe(-1);
  });
});

describe('B23 ④：接线钉', () => {
  it('查找件＋mark 锚＋⛔ innerHTML＋计数说破', () => {
    const bp = readFile('src/app/BottomPanel.tsx');
    expect(bp).toContain('data-workbench-output-filter-input');
    expect(bp).toContain('data-workbench-output-hit-active');
    expect(bp).toContain('findHits(outLogShown, outQuery)');   // B51：显示档（视图级清空后⛔ 还查着被清的文本）
    expect(bp).toContain('splitByHits(outLogShown, outFound.hits)');
    expect(bp).not.toContain('dangerouslySetInnerHTML');   // 日志是外来文本——切片成元素＝注入面零
    expect(bp).toContain("outFound.truncated ? '+' : ''");
    expect(bp).toContain('stepOut(e.shiftKey ? -1 : 1)');
  });
  it('i18n 键＋样式锚', () => {
    const en = readFile('src/i18n/en.ts');
    for (const k of ['在输出中查找', '无结果', '上一处', '下一处']) {
      expect(en.includes(`'${k}':`), `en.ts 键在册：${k}`).toBe(true);
    }
    const css = readFile('src/app/ide.css');
    expect(css).toContain('.vv-bp-log-hit');
    expect(css).toContain('[data-workbench-output-hit-active]');
  });
});

function readFile(p: string): string {
  const f = join(__dirname, '..', '..', p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
}
