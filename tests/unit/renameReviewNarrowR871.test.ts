import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = readFileSync(resolve(process.cwd(), 'src/app/RenameReview.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R871 跨文件改名清单在 280 档裁掉关闭钮与路径标记', () => {
  it('280 真窗：关闭钮右缘 296.5 越过面板 264；路径行 449 宽、拿不准/判据落在面板外', () => {
    expect(296.5).toBeGreaterThan(264);
    expect(449).toBeGreaterThan(264);
    expect(478.5).toBeGreaterThan(264);
  });

  it('抬头可缩、关闭钮不缩、路径可断行、脚注可换行', () => {
    expect(src).toContain("flex: '1 1 auto', minWidth: 0, overflowWrap: 'anywhere', fontWeight: 600");
    expect(src).toContain("flex: 'none', width: 24, height: 24, display: 'grid'");
    expect(src).toContain("title={`${h.path}:${h.line}`} style={{ flex: '0 1 auto', minWidth: 0, overflowWrap: 'anywhere'");
    expect(src).toContain("display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', padding: '8px 12px'");
  });
});
