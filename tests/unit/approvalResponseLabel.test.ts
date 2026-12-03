import { describe, expect, it, vi } from 'vitest';

vi.mock('../../src/i18n', () => ({ t: (key: string) => key }));

import { approvalResponseLabel } from '../../src/lib/host/approvalClient';

describe('R667ci 审批结算句：上游原子⛔ 直接端给用户', () => {
  it('七颗已知应答原子都有中文人话', () => {
    expect(approvalResponseLabel('allow')).toBe('允许');
    expect(approvalResponseLabel('once')).toBe('允许');
    expect(approvalResponseLabel('session')).toBe('本会话允许');
    expect(approvalResponseLabel('permanent')).toBe('永久允许');
    expect(approvalResponseLabel('always')).toBe('本会话不再问');
    expect(approvalResponseLabel('deny')).toBe('拒绝');
    expect(approvalResponseLabel('reject')).toBe('拒绝');
  });

  it('未知原子原样返回（⛔ 编词）', () => {
    expect(approvalResponseLabel('future-choice')).toBe('future-choice');
  });
});
