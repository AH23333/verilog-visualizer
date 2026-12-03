import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/TerminalPanel.tsx'), 'utf8');
const en = () => readFileSync(resolve(process.cwd(), 'src/i18n/en.ts'), 'utf8');

describe('R667jm：终端会话 tab 可读名', () => {
  it('tab 显式 aria-label 不再把关闭钮文字算进名字；三条 i18n 齐', () => {
    const s = src();
    expect(s).toContain("aria-label={m.ghost ? t('上次的会话 {title}（点击重开新 shell）'");
    expect(s).toContain("t('会话 {title}', { title: face })");
    expect(en()).toContain("'上次的会话 {title}（点击重开新 shell）'");
    expect(en()).toContain("'会话 {title}'");
  });
});
