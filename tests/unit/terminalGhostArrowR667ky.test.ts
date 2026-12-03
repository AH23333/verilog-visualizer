import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667ky：终端方向键不顺手重开墓碑', () => {
  const src = () => readFileSync(resolve(process.cwd(), 'src/app/TerminalPanel.tsx'), 'utf8');

  it('方向键搬焦点后只切活会话，墓碑留给 Enter/点击', () => {
    const s = src();
    expect(s).toContain('if (target && !target.ghost) void switchTo(target.id);');
    expect(s).not.toContain('if (target.ghost) void respawnGhost(target.id);');
  });

  it('Enter/Space 仍可显式重开墓碑', () => {
    expect(src()).toContain("if (m.ghost) void respawnGhost(m.id); else void switchTo(m.id);");
  });
});
