import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = readFileSync(resolve(process.cwd(), 'src/app/AIPanel.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R715：会话搜索/重命名钮状态变化不夺焦', () => {
  it('搜索钮无会话时改 aria-disabled 并短路', () => {
    expect(src).toContain('aria-disabled={list.threads.length === 0 || undefined}');
    expect(src).toContain('if (list.threads.length > 0) openSearch(event.currentTarget);');
    expect(src).not.toContain('disabled={list.threads.length === 0}');
  });

  it('重命名钮无活动会话时改 aria-disabled 并短路', () => {
    expect(src).toContain('aria-disabled={!activeMeta || undefined}');
    expect(src).toContain('if (activeMeta) openRename(event.currentTarget);');
    expect(src).not.toContain('disabled={!activeMeta}');
  });
});
