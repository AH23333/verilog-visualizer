import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R669：审批提交时按钮不夺焦', () => {
  const source = readFileSync(resolve(process.cwd(), 'src/app/AgentApprovalInbox.tsx'), 'utf8');
  const at = source.indexOf('function ApprovalAction');
  const block = source.slice(at, source.indexOf('function ApprovalDiff', at));

  it('忙碌锁走 aria-disabled，不用原生 disabled 把焦点赶到 body', () => {
    expect(block).toContain('aria-disabled={disabled || undefined}');
    expect(block).not.toContain('disabled={disabled}');
  });

  it('锁定时点击短路，键盘仍停在原按钮', () => {
    expect(block).toContain('onClick={disabled ? undefined : onClick}');
    expect(block).toContain("data-vv-approval-btn-locked={disabled ? '1' : undefined}");
  });
});
