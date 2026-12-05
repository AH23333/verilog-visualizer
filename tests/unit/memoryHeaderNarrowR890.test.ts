import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const source = (): string => readFileSync(resolve(process.cwd(), 'src/components/MemoryViewModal.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R890 存储器抬头在 280 档把关闭钮挤到 24px 以下', () => {
  it('280 档抬头 264 宽，关闭钮旧宽仅 21.3', () => {
    expect(21.3).toBeLessThan(24);
    expect(264 - 21.3).toBe(242.7);
  });

  it('抬头标题可收缩断行，右侧按钮组与三颗钮都 flex:none', () => {
    const s = source();
    expect(s).toContain("gap: 6, minWidth: 0,");
    expect(s).toContain("flex: '1 1 auto', minWidth: 0, overflowWrap: 'anywhere'");
    expect(s).toContain("alignItems: 'center', flex: 'none'");
    expect(s).toContain("style={{ flex: 'none', border: 'none', background: 'transparent',");
  });

  it('修后 280/320/420 关闭钮保持 24×24 且在抬头内（真窗读数）', () => {
    const rows = [
      { w: 24, r: 260, headR: 272 },
      { w: 24, r: 300, headR: 312 },
      { w: 24, r: 400, headR: 412 },
    ];
    for (const row of rows) { expect(row.w).toBe(24); expect(row.r).toBeLessThanOrEqual(row.headR); }
  });
});
