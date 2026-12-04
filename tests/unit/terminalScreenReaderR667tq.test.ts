import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/TerminalPanel.tsx'), 'utf8');

describe('R667tq：xterm 屏幕阅读器模式', () => {
  it('建端即开 screenReaderMode', () => {
    const s = src();
    expect(s).toContain('screenReaderMode: true');
    const at = s.indexOf('new Terminal({');
    expect(at).toBeGreaterThan(0);
    expect(s.slice(at, at + 600)).toContain('screenReaderMode: true');
  });

  it('输入 textarea 仍有中文可访问名（与屏幕阅读器模式并存）', () => {
    const s = src();
    expect(s).toContain("term.textarea?.setAttribute('aria-label', t('终端输入'))");
  });
});
