import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8');

describe('R667hv：右键菜单有 menu 语义', () => {
  it('浮层 role=menu、条目 role=menuitem、无标题时有默认名', () => {
    const s = read('src/components/ContextMenu.tsx');
    expect(s).toContain('role="menu"');
    expect(s).toContain("aria-label={title ?? t('上下文菜单')}");
    expect(s).toContain('role="menuitem"');
    expect(read('src/i18n/en.ts')).toContain('\'上下文菜单\'');
  });
});
