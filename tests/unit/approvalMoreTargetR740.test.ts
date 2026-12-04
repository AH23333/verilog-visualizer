import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R740：审批收件箱「展开查看」按钮回到 24px 点击地板', () => {
  const src = (): string => readFileSync(resolve(process.cwd(), 'src/app/AgentApprovalInbox.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('差异与详情两处共用 moreStyle，都已带 minHeight 24', () => {
    const s = src();
    expect(s).toMatch(/const moreStyle: CSSProperties = \{[\s\S]*?minHeight: 24/);
    expect((s.match(/data-vv-approval-diff-more|data-vv-approval-more/g) ?? []).length).toBe(2);
  });
});
