import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R804：上下文开关文字对比度', () => {
  it('开启态文字与边框改用 link 令牌（深色 7.1:1，浅色 6.1:1）', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/app/AIPanel.tsx'), 'utf8').replace(/\r\n/g, '\n');
    expect(s).toContain("color: on ? 'var(--ide-link)' : 'var(--ide-chrome-fg)',");
    expect(s).toContain("border: `1px solid ${on ? 'var(--ide-link)' : 'var(--ide-border-strong)'}`,");
  });
});
