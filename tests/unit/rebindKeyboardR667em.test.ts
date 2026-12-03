import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/components/RebindDialog.tsx'), 'utf8');

describe('R667em：换绑行从鼠标专用 div 变成键盘可达按钮', () => {
  it('每行有按钮角色、可聚焦、带绑定去向的可读名', () => {
    const s = src();
    expect(s, '按钮角色').toContain('role="button"');
    expect(s, '进 Tab 序').toContain('tabIndex={0}');
    expect(s, '可读名按当前/目标分流').toContain("aria-label={isCur ? t('当前绑定：{name}', { name: p.name }) : t('绑定到 {name}', { name: p.name })}");
  });

  it('Enter 与空格都能换绑，且不让空格滚动页面', () => {
    const s = src();
    expect(s, '两种键都接').toContain("if (e.key === 'Enter' || e.key === ' ')");
    expect(s, '吃掉默认滚动/提交').toContain('e.preventDefault(); onPick(p.name);');
  });
});
