import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/AIPanel.tsx'), 'utf8');

describe('R667ki：AI 会话搜索空态播报', () => {
  it('无匹配会话为 status', () => {
    expect(src()).toContain('data-workbench-ai-thread-search-empty="" role="status"');
  });
});
