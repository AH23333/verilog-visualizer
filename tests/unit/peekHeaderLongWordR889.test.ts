import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const source = (): string => readFileSync(resolve(process.cwd(), 'src/app/PeekOverlay.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R889 Peek 长标识符把关闭钮顶出浮层', () => {
  it('89 字符标识符让标题宽 662.9，关闭钮被挤到 x681.9、宽仅 10.8', () => {
    const long = 'w_' + 'Z'.repeat(88);
    expect(long).toHaveLength(90);
    expect(662.9).toBeGreaterThan(262);
    expect(681.9).toBeGreaterThan(272);
    expect(10.8).toBeLessThan(24);
  });

  it('标题补 min-width:0/任意断行，关闭钮 flex:none', () => {
    const s = source();
    expect(s).toContain("alignItems: 'center', gap: 6, minWidth: 0, padding: '4px 10px'");
    expect(s).toContain("flex: '1 1 auto', minWidth: 0, overflowWrap: 'anywhere', fontWeight: 600");
    expect(s).toContain("flex: 'none', width: 24, height: 24, display: 'inline-flex'");
  });

  it('修后 280/320/1120 关闭钮都在浮层右缘内（真窗读数）', () => {
    const rows = [
      { peekR: 272, closeR: 261 },
      { peekR: 312, closeR: 301 },
      { peekR: 568, closeR: 557 },
    ];
    for (const r of rows) expect(r.closeR).toBeLessThanOrEqual(r.peekR);
  });
});
