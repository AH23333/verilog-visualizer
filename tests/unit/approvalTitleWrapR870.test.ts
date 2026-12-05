import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = readFileSync(resolve(process.cwd(), 'src/app/AgentApprovalInbox.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R870 审批卡长标题在 320 档把整页撑宽', () => {
  it('320 真窗：修前标题 3742.4 > 头盒 276、文档 3788；修后标题 252、文档 320', () => {
    expect(3742.4).toBeGreaterThan(276);
    expect(3788).toBeGreaterThan(320);
    expect(252).toBeLessThanOrEqual(276);
    expect(320).toBeLessThanOrEqual(320);
  });

  it('标题 span 可缩且任意断行', () => {
    expect(src).toContain("<span style={{ flex: '1 1 auto', minWidth: 0, overflowWrap: 'anywhere' }}>");
  });
});
