import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/AgentApprovalInbox.tsx'), 'utf8');

describe('R667ie：审批发送中声明忙碌', () => {
  it('卡片 aria-busy，发送行是 polite 状态区且转圈隐藏', () => {
    const s = src();
    expect(s).toContain('aria-busy={busy}');
    expect(s).toContain('<div role="status" aria-live="polite"');
    expect(s).toContain('codicon-loading codicon-modifier-spin" aria-hidden="true"');
  });
});
