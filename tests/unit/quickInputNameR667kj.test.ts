import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/quickInput/QuickInputLayer.tsx'), 'utf8');

describe('R667kj：快速选择组合框具名与空态', () => {
  it('combobox 有标题/占位/快速选择兜底名', () => {
    expect(src()).toContain("aria-label={o.title ?? o.placeHolder ?? t('快速选择')}");
  });
  it('无匹配项为 status', () => {
    expect(src()).toContain('<div role="status" className="px-4 py-6');
  });
});
