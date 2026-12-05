import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R976：快速选择在 360 高视口给状态栏留净空', () => {
  const source = readFileSync(resolve(process.cwd(), 'src/app/quickInput/QuickInputLayer.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('面板帽按 100vh−12vh−28px 算，不再按 88vh−16px', () => {
    expect(source).toContain("maxHeight: 'calc(100vh - 12vh - 28px)'");
    expect(source).not.toContain("maxHeight: 'calc(88vh - 16px)'");
  });

  it('360 档算例：顶部 43.2＋帽 288.8＝332，低于状态栏上缘 336', () => {
    const viewport = 360;
    const top = viewport * 0.12;
    const cap = viewport - top - 28;
    expect(top).toBeCloseTo(43.2, 5);
    expect(top + cap).toBe(332);
    expect(top + cap).toBeLessThan(336);
  });
});
