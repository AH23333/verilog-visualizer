import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R807：右键菜单项暴露快捷键语义', () => {
  it('hint 同时进 aria-keyshortcuts', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/components/ContextMenu.tsx'), 'utf8').replace(/\r\n/g, '\n');
    expect(s).toContain('aria-keyshortcuts={toAriaShortcut(item.hint)}');
  });
});
