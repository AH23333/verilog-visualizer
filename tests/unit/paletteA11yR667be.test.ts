import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');

describe('R667be 快速打开可读可循', () => {
  it('候选清单不再报英文 Suggestions，补键位提示', () => {
    const s = read('src/app/CommandPalette.tsx');
    expect(s).toContain('<Command.List label={t(\'候选结果\')}>');
    expect(s).toContain("t('↑↓ 选择 · Enter 打开 · Esc 关闭')");
    expect(s).toContain('data-workbench-palette-hint');
    const css = read('src/app/ide.css');
    expect(css).toContain('.vv-palette .vv-palette-hint');
  });

  it('英文词条同步', () => {
    const en = read('src/i18n/en.ts');
    expect(en).toContain("'候选结果': 'Suggestions'");
    expect(en).toContain("'↑↓ 选择 · Enter 打开 · Esc 关闭': '↑↓ to select · Enter to open · Esc to close'");
  });
});
