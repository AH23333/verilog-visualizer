/** R951：英文键盘快捷键 Category 列里 Project 仍是小写。 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const REPO = join(__dirname, '..', '..');

describe('R951：英文工程分类名首字母大写', () => {
  it('en 词条把「工程」译成 Project（桌面壳与扩展壳同译）', () => {
    const en = readFileSync(join(REPO, 'src/i18n/en.ts'), 'utf8').replace(/\r\n/g, '\n');
    const ext = readFileSync(join(REPO, 'extension/src/i18n.en.ts'), 'utf8').replace(/\r\n/g, '\n');
    expect(en).toContain("'工程': 'Project',");
    expect(en).not.toContain("'工程': 'project',");
    expect(ext).toContain("'工程': 'Project',");
    expect(ext).not.toContain("'工程': 'project',");
  });
});
