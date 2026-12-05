import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const REPO = process.cwd();
const read = (rel: string) => readFileSync(join(REPO, rel), 'utf8').replace(/\r\n/g, '\n');

describe('R952 英文设置出处行用半角冒号', () => {
  it('出处标签整句进词条，英文表给出 ASCII 冒号', () => {
    const panel = read('src/canvas/SettingsPanel.tsx');
    const en = read('src/i18n/en.ts');
    expect(panel).toContain("t('出处：')");
    expect(panel).not.toContain("t('出处')}：");
    expect(en).toContain("'出处：': 'Source: ',");
  });
});
