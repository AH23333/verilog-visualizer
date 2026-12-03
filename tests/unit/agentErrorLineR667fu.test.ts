import { describe, expect, it } from 'vitest';
import { errorLine } from '../../src/app/agentEventLines';

describe('R667fu：agent 错误行压成一行', () => {
  it('多行错误折成单行，长错误截 240', () => {
    const multi = errorLine({ message: '第一行\n第二行\t第三行' });
    expect(multi).toBe('⚠ 第一行 第二行 第三行');
    const long = errorLine({ message: 'x'.repeat(400) });
    expect(long).toHaveLength(2 + 240);
  });

  it('消息缺席仍是兜底句', () => {
    expect(errorLine({})).toBe('⚠ AI 助手遇到错误，请重试。');
  });
});
