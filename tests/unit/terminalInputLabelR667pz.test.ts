import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667pz：终端输入框可访问名随界面语言', () => {
  it('建端后把 xterm 硬编码英文名改成本地化名', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/app/TerminalPanel.tsx'), 'utf8');
    expect(s).toContain("term.textarea?.setAttribute('aria-label', t('终端输入'));");
    expect(s.indexOf("term.textarea?.setAttribute('aria-label'")).toBeGreaterThan(s.indexOf('term.open(el);'));
  });
});
