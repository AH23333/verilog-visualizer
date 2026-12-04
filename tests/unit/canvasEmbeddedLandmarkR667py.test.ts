import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667py：壳内画布不另立主地标且有标题', () => {
  it('embedded 用 region 且名称与壳 tab 区分，根内带视觉隐藏 h1', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/canvas/CanvasApp.tsx'), 'utf8');
    expect(s).toContain("role={embedded ? 'region' : 'main'}");
    expect(s).toContain("aria-label={t(embedded ? '电路画布工作区' : '电路画布')}");
    expect(s).toContain('<h1 className="vv-sr-only">{t(\'电路画布\')}</h1>');
    expect(s.indexOf('<h1 className="vv-sr-only">{t(\'电路画布\')}</h1>')).toBeGreaterThan(
      s.indexOf("role={embedded ? 'region' : 'main'}"),
    );
  });
});
