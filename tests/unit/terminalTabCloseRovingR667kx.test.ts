import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667kx / R667tt：终端关闭钮的位置契约', () => {
  it('关闭当前会话钮在 tablist 外，页签内不再有关闭钮', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/app/TerminalPanel.tsx'), 'utf8');
    const closeAt = s.indexOf('data-workbench-term-close-active');
    expect(closeAt).toBeGreaterThan(0);
    const tablistAt = s.indexOf('className="vv-term-tabs"');
    expect(closeAt).toBeGreaterThan(tablistAt);
    // tablist 的闭合标签必须早于关闭钮（钮是它的兄弟而非子项）
    expect(s.lastIndexOf('</div>', closeAt)).toBeGreaterThan(tablistAt);
    expect(s).toContain('aria-keyshortcuts="Delete"');
  });
});
