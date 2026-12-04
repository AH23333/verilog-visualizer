import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667ub：审批卡出现即播报', () => {
  it('审批卡根组是 polite 活区（插入时读屏能知道有单要批）', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/app/AgentApprovalInbox.tsx'), 'utf8');
    const at = s.indexOf('role="group"');
    const block = s.slice(at, at + 160);
    expect(block).toContain('aria-labelledby={titleId}');
    expect(block).toContain('aria-live="polite"');
  });
});
