import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (file: string) => readFileSync(resolve(process.cwd(), file), 'utf8').replace(/\r\n/g, '\n');

describe('R959：窄档搜索框占位被裁，悬停能读全句', () => {
  it('设置搜索框保留原 aria-label，但 title 补全 placeholder 的模糊匹配提示', () => {
    const s = read('src/canvas/SettingsPanel.tsx');
    expect(s).toContain("t('搜索设置（模糊匹配，@modified＝只看改动）')");
    expect(s).toContain("title={kbMode ? t('按名称或键位搜索快捷键') : t('搜索设置（模糊匹配，@modified＝只看改动）')}");
    expect(s).toContain("aria-label={kbMode ? t('按名称或键位搜索快捷键') : t('搜索设置')}");
  });

  it('快捷键搜索框的 title 与 placeholder/aria-label 同句', () => {
    const s = read('src/app/KeybindingsView.tsx');
    expect(s).toContain("placeholder={t('按名称或键位搜索快捷键')}");
    expect(s).toContain("title={t('按名称或键位搜索快捷键')}");
    expect(s).toContain("aria-label={t('按名称或键位搜索快捷键')}");
  });
});
