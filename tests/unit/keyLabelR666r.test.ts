/**
 * R666r（c15）：键名展示归一——backquote 丑串全面收口（VS Code 观感）。
 * 定罪（c14 幕验 [1] 实弹露馅）：菜单键位窗「Ctrl+Shift+backquote」原样小写上屏。
 * 纪律：KEY_LABELS 住 displayKey 单颗主人——palette/键帽/菜单键位窗三展示面同吃
 *（⛔ 各面自拼 map，迟早漂）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { formatAccelerator } from '../../src/app/commands/keybindings';

const ROOT = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');

describe('R666r（c15）：displayKey 归一四钉', () => {
  it('① backquote＝`（丑串⛔ 回潮）', () => {
    expect(formatAccelerator({ base: 'Mod+Shift+Backquote' }, 'win32'), '① win32').toBe('Ctrl+Shift+`');
    expect(formatAccelerator({ base: 'Mod+`' }, 'darwin'), '① mac 反解析同路').toBe('⌘`');
  });

  it('② 长名键 VS Code 口径（Esc/Space/方向键…）', () => {
    expect(formatAccelerator({ base: 'Mod+K' }, 'win32')).toBe('Ctrl+K');   // 单字母路不回归
    expect(formatAccelerator({ base: 'Escape' }, 'win32')).toBe('Esc');
    expect(formatAccelerator({ base: 'Mod+PageDown' }, 'win32')).toBe('Ctrl+PageDown');
  });

  it('③ F 键与字母既有形⛔ 回归（f7→F7・单字母大写）', () => {
    expect(formatAccelerator({ base: 'F7' }, 'win32'), '③ F7 形照旧').toBe('F7');
    expect(formatAccelerator({ base: 'Mod+B' }, 'win32')).toBe('Ctrl+B');
  });

  it('④ 单颗主人——map⛔ 第二份（展示层文件无自拼 backquote map）', () => {
    const kb = read('src/app/commands/keybindings.ts');
    expect(kb, '④ map 在册主人处').toContain("backquote: '`'");
    for (const f of ['src/app/TitleBar.tsx', 'src/app/CommandPalette.tsx']) {
      expect(read(f).toLowerCase(), `④ ${f} ⛔ 自拼 map`).not.toContain('backquote');
    }
  });
});
