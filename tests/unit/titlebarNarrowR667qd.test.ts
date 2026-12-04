import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667qd：窄宽标题栏不折行不裁窗控', () => {
  it('860px 以下菜单条横滚、菜单题不折行、命令中心收窄、窗控不缩', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/app/ide.css'), 'utf8');
    const at = s.indexOf('@media (max-width: 860px)');
    expect(at).toBeGreaterThan(-1);
    const block = s.slice(at, at + 700);
    expect(block).toContain('.tb-left { flex: 1 1 auto; min-width: 0; overflow-x: auto; overflow-y: hidden;');
    expect(block).toContain('.tb-menu-title { white-space: nowrap; }');
    expect(block).toContain('.tb-command-center { flex: 0 0 auto; width: 28px; min-width: 28px;');
    expect(block).toContain('.tb-right { flex: 0 0 auto; }');
  });
});
