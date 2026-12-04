import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { EN } from '../../src/i18n/en';

describe('R667qc：线程持久化警告随界面语言', () => {
  it('广播前走 t()，英文表有完整译文', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/app/threadStore.ts'), 'utf8');
    expect(s).toContain("warnPersist(t('⚠ 工程根解析失败（这笔不落盘，下一笔自动重试）'), e);");
    expect(EN['⚠ 工程根解析失败（这笔不落盘，下一笔自动重试）']).toBe(
      '⚠ Could not resolve the project root (this write is not saved; the next one retries automatically)',
    );
  });
});
