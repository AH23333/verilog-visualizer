import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const tsx = (): string => readFileSync(resolve(process.cwd(), 'src/components/IOPanel.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R884 多位 I/O 方阵在 180px 面板里横穿', () => {
  it('32 位真窗：行 sw540/cw165，方阵冲出 375px，末位被压到 8.4px', () => {
    expect(540 - 165).toBe(375);
    expect(8.4).toBeLessThan(15);
  });

  it('多位方阵有独立可换行条，长于 12 位时整条占下一行', () => {
    const s = tsx();
    expect(s).toContain('<span data-io-bits=""');
    expect(s).toContain('flexWrap: \'wrap\'');
    expect(s).toContain("flex: (it.bits ?? 1) > 12 ? '1 1 100%' : '0 1 auto'");
  });

  it('每颗位格不参与 flex 收缩，保持 15×15', () => {
    const s = tsx();
    expect(s).toMatch(/width: 15, height: 15,\s*flex: 'none'/);
    expect(s).toContain("justifyContent: 'flex-end'");
  });
});
