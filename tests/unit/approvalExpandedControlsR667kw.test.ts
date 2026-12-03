import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/AgentApprovalInbox.tsx'), 'utf8');

describe('R667kw：审批卡折叠按钮广播管辖域', () => {
  it('改动预览与详情两颗展开钮都带 aria-controls，目标 id 在场', () => {
    const s = src();
    expect(s).toContain('const bodyId = `approval-diff-');
    expect(s).toContain('id={bodyId}');
    expect(s).toContain('aria-controls={bodyId}');
    expect(s).toContain('const detailId = `${titleId}-detail`');
    expect(s).toContain('id={detailId}');
    expect(s).toContain('aria-controls={detailId}');
  });
});
