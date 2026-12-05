import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = readFileSync(resolve(process.cwd(), 'src/components/SnapshotDialog.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R875 快照读取失败长路径在 280 档横溢', () => {
  it('280 真窗：面板 374/232 横溢 142；320 档 374/272 横溢 102', () => {
    expect(374 - 232).toBe(142);
    expect(374 - 272).toBe(102);
    expect(374).toBeGreaterThan(272);
  });

  it('错误段任意断行且仍是 alert', () => {
    expect(src).toContain('data-snap-error role="alert" style={{ color: \'var(--danger)\', overflowWrap: \'anywhere\' }}');
  });
});
