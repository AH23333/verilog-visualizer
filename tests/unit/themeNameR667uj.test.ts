import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const shell = () => readFileSync(resolve(process.cwd(), 'src/app/IdeShell.tsx'), 'utf8');

describe('R667uj：主题钮说出当前档', () => {
  it('三档（含跟随系统/高对比）都有名字', () => {
    const s = shell();
    expect(s).toContain("theme === 'dark' ? t('深色') : theme === 'light' ? t('浅色') : theme === 'hcDark' ? t('深色高对比') : t('跟随系统')");
    expect(s).toContain("aria-label={t('主题：{name}（点击切换）', { name: themeName })}");
  });

  it('不再用只讲动作的「切换主题」盖掉当前档', () => {
    expect(shell()).not.toContain("data-ide-toggle-theme title={t('切换主题')}");
    const en = readFileSync(resolve(process.cwd(), 'src/i18n/en.ts'), 'utf8');
    expect(en).toContain("'主题：{name}（点击切换）': 'Theme: {name} (click to toggle)'");
  });
});
