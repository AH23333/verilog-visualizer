import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R753：AI 面板状态回执与待审批数进入 live region', () => {
  const src = (): string => readFileSync(resolve(process.cwd(), 'src/app/AIPanel.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('切换后端/模型回执按成功失败分 status/alert；待审批计数随新单播报', () => {
    const s = src();
    expect(s).toContain('data-workbench-ai-approvals role="status"');
    expect(s).toContain("role={note.startsWith('⚠') ? 'alert' : 'status'}");
  });
});
