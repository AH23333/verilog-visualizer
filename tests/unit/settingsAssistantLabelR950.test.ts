/** R950：英文设置分类里助手是唯一小写项。 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const REPO = join(__dirname, '..', '..');

describe('R950：英文助手标签首字母大写', () => {
  it('en 词条把「助手」译成 Assistant，与其它分类同级', () => {
    const en = readFileSync(join(REPO, 'src/i18n/en.ts'), 'utf8').replace(/\r\n/g, '\n');
    expect(en).toContain("'助手': 'Assistant',");
    expect(en).not.toContain("'助手': 'assistant',");
  });
});
