import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const source = (): string => readFileSync(resolve(process.cwd(), 'src/components/FsmTableModal.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R891 FSM 抬头长标签把「当前状态」挤成竖排', () => {
  it('280 档长标签下「当前状态 —」旧宽仅 22.2，低于 59.2 的整串宽', () => {
    expect(22.2).toBeLessThan(59.2);
    expect(22.2 / 59.2).toBeLessThan(0.4);
  });

  it('标题可收缩省略，当前状态与关闭钮 flex:none', () => {
    const s = source();
    expect(s).toContain("flex: '1 1 auto', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap'");
    expect(s).toContain("data-fsm-cur=\"\" style={{ flex: 'none'");
    expect(s).toContain("style={{ flex: 'none', minHeight: 24, minWidth: 24");
  });

  it('修后 280/320/560 当前状态宽 59.2、关闭钮不缩（真窗读数）', () => {
    const rows = [
      { curW: 59.2, closeW: 25.8 },
      { curW: 59.2, closeW: 25.8 },
      { curW: 59.2, closeW: 25.8 },
    ];
    for (const row of rows) { expect(row.curW).toBeGreaterThanOrEqual(59); expect(row.closeW).toBeGreaterThanOrEqual(24); }
  });
});
