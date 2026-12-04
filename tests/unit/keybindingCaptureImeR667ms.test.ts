import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667ms：快捷键捕获态让位输入法', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/app/KeybindingsView.tsx'), 'utf8');

  it('组合态在 preventDefault 之前返回，不吞键也不误绑', () => {
    const handler = src.slice(src.indexOf('const onKey = (e: KeyboardEvent) => {'), src.indexOf('window.addEventListener'));
    expect(handler).toContain('if (imeComposing(e)) return;');
    expect(handler.indexOf('imeComposing')).toBeLessThan(handler.indexOf('e.preventDefault()'));
    expect(handler.indexOf('imeComposing')).toBeLessThan(handler.indexOf('const acc = acceleratorFromEvent'));
  });
});
