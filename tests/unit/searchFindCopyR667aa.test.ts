import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const REPO = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(REPO, p), 'utf8').replace(/\r\n/g, '\n');

/**
 * R667aa（c49）：搜索入口文案与 VS Code 对齐。
 * 旧串「在工程中搜索」既是命令名也是输入框占位/无障碍名；VS Code 同位置叫「在文件中查找」。
 * 搜索框、命令标题、英文词条三处一起换，避免半新半旧。
 */
describe('R667aa 搜索文案对齐 VS Code', () => {
  const search = read('src/app/SearchView.tsx');
  const defs = read('src/app/commands/definitions.ts');
  const en = read('src/i18n/en.ts');

  it('搜索框 aria-label 与 placeholder 都用新串', () => {
    expect(search).not.toContain("t('在工程中搜索')");
    expect(search).toContain("aria-label={t('在文件中查找')}");
    expect(search).toContain("placeholder={t('在文件中查找')}");
  });

  it('命令标题与英文词条同步', () => {
    expect(defs).not.toContain("t('在工程中搜索')");
    expect(defs).toContain("title: () => t('在文件中查找')");
    expect(en).toContain("'在文件中查找': 'Find in Files'");
    expect(en).not.toContain("'在工程中搜索':");
  });
});
