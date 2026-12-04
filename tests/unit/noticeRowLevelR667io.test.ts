import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8');

describe('R667io：通知行报级别', () => {
  it('每行有「级别：」前缀，级别图标对屏读隐藏', () => {
    const s = read('src/app/StatusBar.tsx');
    expect(s).toContain('t(\'{level}：\', { level:');
    expect(s).toContain('<span aria-hidden="true" className={\'codicon \'');
    expect(read('src/i18n/en.ts')).toContain('\'{level}：\'');
    expect(read('src/i18n/en.ts'), '删除的死键⛔ 回潮').not.toContain('\'{level}：{text}\'');
  });
});
