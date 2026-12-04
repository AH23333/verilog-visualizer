import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/components/SandboxSidebar.tsx'), 'utf8');

describe('R667fg：沙盒层次树键盘可达', () => {
  it('电路行可 Tab 聚焦，Enter/空格定位（c590 起是原生按钮）', () => {
    const s = src();
    const tree = s.slice(s.indexOf('{hierarchyTree.groups.map'), s.indexOf("{panel === 'modules'"));
    expect(tree).toContain('<button type="button"');
    expect(tree).toContain('aria-label={t(\'定位「{name}」\'');
    expect(tree).not.toContain('role="button"');
  });

  it('子电路折叠钮带 aria-expanded/aria-controls，左右箭头展开/收起', () => {
    const s = src();
    expect(s).toContain('aria-expanded={open}');
    expect(s).toContain('aria-controls={open ? `sbx-sub-${c.id}` : undefined}');
    expect(s).toContain("e.key === 'ArrowRight' || e.key === 'ArrowLeft'");
  });

  it('DRC 连线条目也可键盘定位', () => {
    const s = src();
    const drc = s.slice(s.indexOf('{drc.slice(0, 4).map'), s.indexOf('{drc.length > 4'));
    expect(drc).toContain('role="button"');
    expect(drc).toContain('tabIndex={0}');
  });
});
