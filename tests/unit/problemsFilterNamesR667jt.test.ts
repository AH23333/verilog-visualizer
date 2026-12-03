import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/BottomPanel.tsx'), 'utf8');

describe('R667jt：问题过滤两颗计数钮具名', () => {
  it('错误/警告钮不再只念数字，aria-label 与 title 同句', () => {
    const s = src();
    expect(s).toContain("aria-label={counts.errors === 0 ? t('错误：0') : t('错误：{n}（点击切换显隐）', { n: counts.errors })}");
    expect(s).toContain("aria-label={counts.warnings === 0 ? t('警告：0') : t('警告：{n}（点击切换显隐）', { n: counts.warnings })}");
  });
});
