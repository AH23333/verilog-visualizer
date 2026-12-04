import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { toAriaShortcut } from '../../src/app/commands/keybindings';

describe('R826：展示快捷键转 ARIA 规范串', () => {
  it('Ctrl/Cmd 归一为 Control/Meta，鼠标手势与非键提示不冒充快捷键', () => {
    expect(toAriaShortcut('Ctrl+Shift+P')).toBe('Control+Shift+P');
    expect(toAriaShortcut('Ctrl+Alt+Delete')).toBe('Control+Alt+Delete');
    expect(toAriaShortcut('Shift+F')).toBe('Shift+F');
    expect(toAriaShortcut('Ctrl+0')).toBe('Control+0');
    expect(toAriaShortcut('Esc')).toBe('Escape');
    expect(toAriaShortcut('Ctrl+滚轮')).toBeUndefined();
    expect(toAriaShortcut('⌘')).toBeUndefined();
    expect(toAriaShortcut('⇧⌘P')).toBe('Shift+Meta+P');
    expect(toAriaShortcut('')).toBeUndefined();
  });

  it('三处消费面都走同一颗转换主人', () => {
    const read = (p: string): string => readFileSync(resolve(process.cwd(), p), 'utf8').replace(/\r\n/g, '\n');
    for (const p of ['src/app/TitleBar.tsx', 'src/app/CommandPalette.tsx', 'src/components/ContextMenu.tsx']) {
      expect(read(p)).toContain('toAriaShortcut(');
    }
  });
});
