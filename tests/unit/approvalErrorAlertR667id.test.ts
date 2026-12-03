import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/AgentApprovalInbox.tsx'), 'utf8');

describe('R667id：审批发送失败对屏读报警', () => {
  it('失败块 role=alert', () => {
    expect(src()).toContain('data-vv-approval-error role="alert"');
  });
});
