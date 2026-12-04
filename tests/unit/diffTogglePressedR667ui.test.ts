import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const shell = () => readFileSync(resolve(process.cwd(), 'src/app/IdeShell.tsx'), 'utf8');

describe('R667ui：差异钮不再「返回编辑=按下」', () => {
  it('动作名随状态切换时不再叠 aria-pressed（否则读屏念「返回编辑，已按下」）', () => {
    const s = shell();
    expect(s).toMatch(/aria-label=\{diffOpen \? t\('返回编辑'\) : t\('查看与磁盘差异'\)\}\r?\n\s+onClick=\{toggleDiff\}/);
    expect(s).not.toContain("aria-label={diffOpen ? t('返回编辑') : t('查看与磁盘差异')} aria-pressed={diffOpen}");
  });

  it('开关动作仍走 toggleDiff', () => {
    expect(shell()).toContain('onClick={toggleDiff}');
  });
});
