import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667nt：选择框无标题时的读屏名走中文', () => {
  it('aria-label 兜底不再是硬编码 pick', () => {
    const src = readFileSync(resolve(process.cwd(), 'src/app/quickInput/QuickInputLayer.tsx'), 'utf8');
    expect(src).toContain("aria-label={o.title ?? t('选择')}");
    expect(src).not.toContain("aria-label={o.title ?? 'pick'}");
  });
});
