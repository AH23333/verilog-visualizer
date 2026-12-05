import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

vi.mock('../../src/i18n', () => ({ t: vi.fn((key: string) => key) }));
vi.mock('../../src/lib/host/approvalClient', () => ({
  claimApprovalSurface: vi.fn(),
  onApprovalSettled: () => () => {},
  subscribeInlineApprovals: () => () => {},
  getInlineApprovalSnapshot: () => [],
  subscribeApprovalSurface: () => () => {},
  getApprovalSurfaceSnapshot: () => 'chatpanel',
  approvalResponseLabel: (value: string) => value,
}));

import { messageSpeaker, settleApprovalMessage, type Msg } from '../../src/canvas/ChatPanel';

const src = () => readFileSync(resolve(process.cwd(), 'src/canvas/ChatPanel.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R958：历史行前缀钉在发送时的 AI 服务', () => {
  it('有 speaker 的历史行不再跟当前服务改口，旧行才回落', () => {
    expect(messageSpeaker({ role: 'agent', text: 'old', speaker: 'Canned demo (mock)' }, 'Aider')).toBe('Canned demo (mock)');
    expect(messageSpeaker({ role: 'agent', text: 'legacy' }, 'Aider')).toBe('Aider');
  });

  it('审批结算改写同一行时保留原 speaker', () => {
    const log: Msg[] = [{ role: 'agent', text: 'wait', speaker: 'Canned demo (mock)', approvalId: 'a1', approvalTitle: 'write' }];
    const next = settleApprovalMessage(log, { approvalId: 'a1', response: 'allow' });
    expect(next[0].speaker).toBe('Canned demo (mock)');
  });

  it('发送时捕获 runSpeaker，所有行面消息都带它，渲染走统一 helper', () => {
    const s = src();
    expect(s).toContain('const runSpeaker = speaker;');
    expect((s.match(/speaker: runSpeaker/g) ?? []).length).toBeGreaterThanOrEqual(6);
    expect(s).toContain('messageSpeaker(m, speaker)');
  });
});
