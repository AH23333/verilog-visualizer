import { describe, expect, it } from 'vitest';
import { toAriaShortcut } from '../../src/app/commands/keybindings';

describe('R831：子菜单箭头不冒充快捷键', () => {
  it('▶ 等非键盘单字符返回 undefined，字母/数字/标点仍保留', () => {
    expect(toAriaShortcut('▶')).toBeUndefined();
    expect(toAriaShortcut('→')).toBeUndefined();
    expect(toAriaShortcut('A')).toBe('A');
    expect(toAriaShortcut('0')).toBe('0');
    expect(toAriaShortcut('`')).toBe('`');
  });
});
