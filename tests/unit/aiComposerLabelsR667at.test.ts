import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { shortForWidth } from '../../src/app/displayFace';

const root = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');

describe('R667at AI 模型按钮短脸', () => {
  it('按显示宽折字', () => {
    expect(shortForWidth('vv-custom/bailu-agent', 12)).toBe('vv-custom/ba…');
    expect(shortForWidth('bailu', 12)).toBe('bailu');
  });

  it('模型按钮只念末段，折字交给 CSS（R667qf）', () => {
    const c = read('src/app/AgentComposerControls.tsx');
    expect(c).toContain("label.slice(label.lastIndexOf('/') + 1)");
    expect(c).toContain('{modelFace(modelLabel)}');
    expect(c).not.toContain('shortForWidth(tail, 12)');
    expect(c).toContain("{t('模型管理')}");
    expect(c).not.toContain("{t('管理')}");
  });

  it('点外/禁用都清掉权限确认态，重开菜单不幽灵弹确认', () => {
    const c = read('src/app/AgentComposerControls.tsx');
    expect(c).toContain('if (!rootRef.current?.contains(e.target as Node)) closeMenu(false);');
    expect(c).toContain('if (disabled) { setOpenMenu(null); setPermissionConfirm(false); }');
  });
});
