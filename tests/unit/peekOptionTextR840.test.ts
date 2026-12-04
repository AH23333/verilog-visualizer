import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R840：Peek 选项可访问名不再吞掉命中行原文', () => {
  const read = (p: string): string => readFileSync(resolve(process.cwd(), p), 'utf8').replace(/\r\n/g, '\n');

  it('aria-label 带 text，让读屏听见这一行为什么命中', () => {
    const s = read('src/app/PeekOverlay.tsx');
    expect(s).toContain("t('{path} 第 {line} 行，第 {column} 列：{text}', { path: r.path, line: r.line, column: r.column, text: r.text })");
  });

  it('英文词条同步，模板占位一个不少', () => {
    expect(read('src/i18n/en.ts')).toContain("'{path} 第 {line} 行，第 {column} 列：{text}': '{path}, line {line}, column {column}: {text}'");
  });
});
