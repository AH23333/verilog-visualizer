import { describe, expect, it } from 'vitest';
import { EN } from '../../src/i18n/en';

const KEYS = [
  '完全访问',
  '已带上工作上下文：发话时附当前文件/选区/工程树清单。点我关掉。',
  '不带工作上下文：发话只送你的话。点我打开。',
  '上下文',
  'AI 服务',
  'AI 服务：正在跑一轮，结束后再切换（当前轮照旧跑完）。',
  '错误：0',
  '警告：0',
  '输入关键词后回车，在工程里搜。',
  '窗口打开方式：新窗、本窗、每次问',
  '当前值里没有匹配「{q}」的设置。',
  '当前',
];

describe('R667bp i18n 历史缺译补齐（12 条）', () => {
  it('每条都有英文项', () => {
    const missing = KEYS.filter((k) => !(k in EN));
    expect(missing, `缺英文项：${missing.join('；')}`).toEqual([]);
  });

  it('译文非空且无中文/全角标点', () => {
    for (const k of KEYS) {
      const v = EN[k];
      expect(v.trim().length, `空译文：${k}`).toBeGreaterThan(0);
      expect(v, `译文残留 CJK：${k} → ${v}`).not.toMatch(/[\u3000-\u303f\u3400-\u9fff\uff00-\uffef]/);
    }
  });

  it('占位符原样保留', () => {
    expect(EN['当前值里没有匹配「{q}」的设置。']).toContain('{q}');
  });
});
