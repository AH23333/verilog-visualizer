import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/quickInput/QuickInputLayer.tsx'), 'utf8');

describe('R667uf：快速选择列表不再吃掉 Tab 步进', () => {
  it('option 行退出 Tab 序（焦点恒住 combobox，由 aria-activedescendant 指认）', () => {
    expect(src()).toContain('role="option" aria-selected={i === index} tabIndex={-1}');
  });

  it('点击选择与悬停高亮保留', () => {
    const s = src();
    expect(s).toContain('onClick={() => pick(it)}');
    expect(s).toContain('onMouseEnter={() => setIndex(i)}');
  });
});
