import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = (file: string): string => readFileSync(resolve(process.cwd(), file), 'utf8').replace(/\r\n/g, '\n');

describe('R731：改名确认与工具卡按钮回到 24px 点击地板', () => {
  it('改名确认底部按钮与关闭✕都不低于 24px', () => {
    const s = src('src/app/RenameReview.tsx');
    expect(s).not.toContain("padding: '2px 8px'");
    expect(s).toContain('minHeight: 24, padding');
    expect(s).toContain('width: 24, height: 24');
  });

  it('工具卡控制钮不再用 1px 竖内边距压成小目标', () => {
    const s = src('src/app/AgentToolCard.tsx');
    expect(s).not.toContain("padding: '1px 7px'");
    expect(s).toContain("padding: '0 7px', minHeight: 24");
  });
});
