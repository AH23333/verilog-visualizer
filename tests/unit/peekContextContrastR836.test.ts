import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R836：Peek 上下文行与页脚不再用低透明度压灰', () => {
  const s = (): string => readFileSync(resolve(process.cwd(), 'src/app/PeekOverlay.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('before/after、命中数、键位页脚统一走主题 descriptionForeground', () => {
    const src = s();
    expect(src).not.toContain("opacity: 0.5");
    expect(src).not.toContain("opacity: 0.6");
    expect(src).not.toContain("opacity: 0.7, fontWeight: 400");
    expect(src.match(/var\(--vscode-descriptionForeground, #999\)/g)?.length).toBe(4);
  });

  it('上下文行仍是独立行，保留前置缩进与换行语义', () => {
    expect(s()).toContain("r.before !== '' && <div style={{ whiteSpace: 'pre', color: 'var(--vscode-descriptionForeground, #999)' }}>");
    expect(s()).toContain("r.after !== '' && <div style={{ whiteSpace: 'pre', color: 'var(--vscode-descriptionForeground, #999)' }}>");
  });
});
