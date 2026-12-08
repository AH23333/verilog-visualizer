import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R806：命令面板项暴露 aria-keyshortcuts', () => {
  it('keybinding 不只画在右侧，也进可访问名', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/app/CommandPalette.tsx'), 'utf8').replace(/\r\n/g, '\n');
    expect(s).toContain('aria-keyshortcuts={toAriaShortcut(item.keybinding)}');
  });
});
