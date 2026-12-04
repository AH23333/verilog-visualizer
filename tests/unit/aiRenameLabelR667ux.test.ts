import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const panel = (): string => readFileSync(resolve(process.cwd(), 'src/app/AIPanel.tsx'), 'utf8');

describe('R667ux：会话重命名标签点到输入框', () => {
  it('label 的 htmlFor 与 input 的 id 对上', () => {
    const s = panel();
    expect(s).toContain('<label htmlFor="ai-thread-rename-input"');
    expect(s).toContain('id="ai-thread-rename-input"');
  });

  it('不再留下无归属的可见「名称」标签', () => {
    const s = panel();
    expect(s).not.toContain("<label style={{ color: 'var(--ide-chrome-muted)', fontSize: 11 }}>{t('名称')}</label>");
  });
});
