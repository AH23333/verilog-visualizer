import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const source = (): string => readFileSync(resolve(process.cwd(), 'src/app/OutlineView.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R929：大纲长符号名截断后悬停只报行号', () => {
  it('符号名 span 挂自身全文 title', () => {
    const s = source();
    expect(s).toContain('<span className="ide-outline-name" title={r.name}>{r.name}</span>');
  });

  it('行按钮仍报行号，标题与行号两个悬停面各司其职', () => {
    const s = source();
    expect(s).toContain("title={t('第 {line} 行', { line: r.line })}");
  });
});
