import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667nu：输入框对话框的读屏名走中文', () => {
  it('无标题无提示时不再用硬编码 input', () => {
    const src = readFileSync(resolve(process.cwd(), 'src/app/quickInput/QuickInputLayer.tsx'), 'utf8');
    expect(src).toContain("aria-label={o.title ?? o.prompt ?? t('输入内容')}");
    expect(src).not.toContain("aria-label={o.title ?? o.prompt ?? 'input'}");
  });
});
