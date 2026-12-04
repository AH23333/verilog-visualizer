import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667lv：快速输入无 prompt 时的可访问名', () => {
  it('输入框在缺 label 文案时用标题/占位/通用名兜底', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/app/quickInput/QuickInputLayer.tsx'), 'utf8');
    expect(s).toContain("aria-label={o.prompt ? undefined : (o.title || o.placeHolder || t('输入'))}");
  });
});
