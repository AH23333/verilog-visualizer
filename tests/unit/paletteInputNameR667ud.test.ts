import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667ud：命令面板输入框的稳定名字', () => {
  it('不再只靠会消失的 placeholder，补 aria-label', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/app/CommandPalette.tsx'), 'utf8');
    expect(s).toContain("aria-label={t('搜索文件或命令')} autoFocus");
  });

  it('英文词条到位', () => {
    expect(readFileSync(resolve(process.cwd(), 'src/i18n/en.ts'), 'utf8')).toContain("'搜索文件或命令': 'Search files or commands'");
  });
});
