import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667mu：设置页 Escape 让位输入法', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/app/SettingsWorkbench.tsx'), 'utf8');

  it('设置页含搜索框，Esc 关整页前先判组合态', () => {
    const handler = src.slice(src.indexOf('const onKey = (e: KeyboardEvent): void =>'), src.indexOf("window.addEventListener('keydown', onKey)"));
    expect(handler).toContain('!imeComposing(e)');
    expect(handler.indexOf('imeComposing')).toBeLessThan(handler.indexOf('onCloseRef.current()'));
  });
});
