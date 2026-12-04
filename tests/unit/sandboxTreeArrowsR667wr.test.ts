import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667wr：沙盒文件树方向键走焦点', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/components/SandboxFileTree.tsx'), 'utf8');

  it('根挂 ↓/↑/Home/End，输入域让路，行集合含文件与文件夹主按钮', () => {
    expect(src).toContain("e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Home' && e.key !== 'End'");
    expect(src).toContain("closest?.('input, textarea, [contenteditable=\"true\"]')");
    expect(src).toContain("'button.sb-file-main, button.sb-folder-main'");
    expect(src).toContain("if (e.key === 'Home') { rows[0]?.focus(); return; }");
    expect(src).toContain("if (e.key === 'End') { rows[rows.length - 1]?.focus(); return; }");
    expect(src).toMatch(/e\.preventDefault\(\);\s*\r?\n\s*e\.stopPropagation\(\);\s*\r?\n\s*if \(e\.key === 'Home'\)/);
  });
});
