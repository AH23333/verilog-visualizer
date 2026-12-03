import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/components/SandboxSidebar.tsx'), 'utf8');

describe('R667fg：沙盒层次树键盘可达', () => {
  it('电路行可 Tab 聚焦，Enter/空格定位', () => {
    const s = src();
    expect(s).toContain('role="button"');
    expect(s).toContain('tabIndex={0}');
    expect(s).toContain("e.key === 'Enter' || e.key === ' '");
    expect(s).toContain('aria-label={t(\'定位「{name}」\'');
  });

  it('子电路行带 aria-expanded，左右箭头展开/收起', () => {
    const s = src();
    expect(s).toContain('aria-expanded={isSub ? open : undefined}');
    expect(s).toContain("e.key === 'ArrowRight' || e.key === 'ArrowLeft'");
  });

  it('DRC 连线条目也可键盘定位', () => {
    const s = src();
    const drc = s.slice(s.indexOf('{drc.slice(0, 4).map'), s.indexOf('{drc.length > 4'));
    expect(drc).toContain('role="button"');
    expect(drc).toContain('tabIndex={0}');
  });
});
