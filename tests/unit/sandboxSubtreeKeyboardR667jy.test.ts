import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/components/SandboxSidebar.tsx'), 'utf8');

describe('R667jy：沙盒侧栏子电路展开可键盘操作', () => {
  it('展开是原生按钮，Enter/Space 由浏览器直接激活', () => {
    const s = src();
    expect(s).toContain('aria-expanded={open}');
    expect(s).toContain("aria-label={open ? t('收起子电路「{name}」', { name }) : t('展开子电路「{name}」', { name })}");
    expect(s).toContain('aria-controls={open ? `sbx-sub-${c.id}` : undefined}');
    expect(s).toContain('id={`sbx-sub-${c.id}`}');
  });

  it('定位按钮仍保留左右方向键展开/收起快捷键', () => {
    const s = src();
    expect(s).toContain("if (isSub && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {");
  });
});