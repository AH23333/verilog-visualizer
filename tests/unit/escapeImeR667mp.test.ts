import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { imeComposing } from '../../src/app/keyboardGuards';

describe('R667mp：共享 Escape 钩子让位输入法组合态', () => {
  it('组合态与 keyCode 229 都判为输入法', () => {
    expect(imeComposing({ isComposing: true })).toBe(true);
    expect(imeComposing({ keyCode: 229 })).toBe(true);
    expect(imeComposing({ isComposing: false, keyCode: 27 })).toBe(false);
  });

  it('钩子在关闭前先判 imeComposing，不是只认 Escape', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/lib/useEscapeClose.ts'), 'utf8');
    const keyHandler = s.slice(s.indexOf('const onKey'), s.indexOf('window.addEventListener'));
    expect(keyHandler).toContain('if (imeComposing(e)) return;');
    expect(keyHandler.indexOf('imeComposing')).toBeLessThan(keyHandler.indexOf('latest.current()'));
  });
});
