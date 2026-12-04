import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R837：跨文件改名清单的次要文字不再靠透明度压灰', () => {
  const s = (): string => readFileSync(resolve(process.cwd(), 'src/app/RenameReview.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('命中统计、拿不准原因、上下文行、底部说明统一走主题 descriptionForeground', () => {
    const src = s();
    expect(src).not.toContain('opacity: 0.7, fontWeight: 400');
    expect(src).not.toContain('opacity: 0.55, fontSize: 10');
    expect(src).not.toContain("opacity: 0.5");
    expect(src).not.toContain('opacity: 0.65, fontSize: 11');
    expect(src.match(/var\(--vscode-descriptionForeground, #999\)/g)?.length).toBe(5);
  });
});
