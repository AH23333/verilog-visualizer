import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R774：审查卡操作钮 24px 点击地板', () => {
  const read = (): string => readFileSync(resolve(process.cwd(), 'src/app/DiffReviewCard.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('共享按钮样式带 minHeight: 24', () => {
    const s = read();
    const block = s.match(/const hunkBtnStyle: React\.CSSProperties = \{[\s\S]*?\n\};/)?.[0] ?? '';
    expect(block).toContain('minHeight: 24');
  });

  it('逐块丢弃、全部丢弃、展开三钮都吃共享样式', () => {
    const s = read();
    expect(s).toContain('style={{ ...hunkBtnStyle, opacity: busy ? 0.55 : 1');
    expect(s).toContain('style={{ ...hunkBtnStyle, opacity: busy || allDone ? 0.55 : 1');
    expect(s).toContain('style={{ ...hunkBtnStyle, color: \'var(--ide-chrome-fg)\' }}');
  });
});
