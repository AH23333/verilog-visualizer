import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667ob：会话搜索失败告警只包正文，重试钮同级', () => {
  it('alert 落在错误文本 span 上', () => {
    const src = readFileSync(resolve(process.cwd(), 'src/app/AIPanel.tsx'), 'utf8');
    const i = src.indexOf('data-workbench-ai-thread-search-error');
    expect(i).toBeGreaterThan(-1);
    const block = src.slice(i, i + 500);
    expect(block).toContain('<span role="alert"');
    expect(block).not.toContain('<div data-workbench-ai-thread-search-error="" role="alert"');
    expect(block.indexOf('<button')).toBeGreaterThan(block.indexOf('<span role="alert"'));
  });
});
