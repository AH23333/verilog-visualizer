import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667un：终端关闭当前会话不留中文', () => {
  it('en 词表有「关闭当前会话」', () => {
    const en = readFileSync(resolve(process.cwd(), 'src/i18n/en.ts'), 'utf8');
    expect(en).toContain("'关闭当前会话': 'Close current session'");
  });

  it('终端页签外那颗关闭钮的 title 与 aria-label 都吃同一词条', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/app/TerminalPanel.tsx'), 'utf8');
    expect(s).toContain("title={activeTab.ghost ? t('摘掉这条墓碑') : t('关闭当前会话')}");
    expect(s).toContain("aria-label={activeTab.ghost ? t('摘掉这条墓碑') : t('关闭当前会话')}");
  });
});
